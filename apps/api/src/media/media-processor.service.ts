import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { fileTypeFromFile } from 'file-type';
import type { MediaAsset, MediaStatus } from '@itcamp/database';
import { AuditService } from '../audit/audit.service';
import { SecurityEventsService } from '../audit/security-events.service';
import type { RequestContext } from '../common/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { scanStream } from './clamav';
import { probe, run } from './ffmpeg';
import { MediaQueueService } from './media-queue.service';
import {
  ALLOWED_TYPES,
  EXTENSIONS,
  MAX_IMAGE_PIXELS,
  mediaPrefix,
  renditionsFor,
} from './media-policy';
import { StorageService } from './storage.service';

const SYSTEM_CTX: RequestContext = { ip: null, userAgent: null, requestId: null };
const FFMPEG_TIMEOUT_MS = 6 * 60 * 60 * 1000;

/** Erreur métier définitive : le média est refusé sans nouvelle tentative. */
export class MediaRejected extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

/**
 * Traitements asynchrones des médias (worker). Toutes les étapes sont idempotentes : un job rejoué sur un média
 * qui n'est plus dans l'état attendu ne fait rien.
 */
@Injectable()
export class MediaProcessorService {
  private readonly logger = new Logger(MediaProcessorService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: MediaQueueService,
    private readonly audit: AuditService,
    private readonly securityEvents: SecurityEventsService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  private async setStatus(id: string, status: MediaStatus, data: Partial<MediaAsset> = {}) {
    await this.db.mediaAsset.update({ where: { id }, data: { ...data, status } });
  }

  /** Télécharge l'objet en quarantaine dans un fichier temporaire, en calculant taille et SHA-256. */
  private async download(
    asset: MediaAsset,
    dir: string,
  ): Promise<{ file: string; sha256: string; size: number }> {
    const file = path.join(dir, 'source');
    const hash = createHash('sha256');
    let size = 0;
    const limit = Number(asset.sizeBytes);
    const meter = new Transform({
      transform(chunk: Buffer, _enc, done) {
        size += chunk.length;
        if (size > limit) return done(new MediaRejected('size_mismatch'));
        hash.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(
      await this.storage.readQuarantine(asset.quarantineKey),
      meter,
      createWriteStream(file),
    );
    if (size !== limit) throw new MediaRejected('size_mismatch');
    return { file, sha256: hash.digest('hex'), size };
  }

  private async withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(path.join(tmpdir(), 'itcamp-media-'));
    try {
      return await fn(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private async trackJob<T>(jobKey: string, fn: () => Promise<T>): Promise<T> {
    await this.db.processingJob.updateMany({
      where: { jobKey },
      data: { status: 'RUNNING', startedAt: new Date(), attempts: { increment: 1 } },
    });
    try {
      const result = await fn();
      await this.db.processingJob.updateMany({
        where: { jobKey },
        data: { status: 'SUCCEEDED', finishedAt: new Date(), error: null },
      });
      return result;
    } catch (error) {
      await this.db.processingJob.updateMany({
        where: { jobKey },
        data: { error: (error instanceof Error ? error.message : String(error)).slice(0, 500) },
      });
      throw error;
    }
  }

  /** Échec définitif (rejet métier ou dernière tentative épuisée). */
  async markFailed(assetId: string, jobKey: string, reason: string): Promise<void> {
    await this.db.mediaAsset.updateMany({
      where: { id: assetId, status: { in: ['ANALYZING', 'PROCESSING'] } },
      data: { status: 'FAILED', failureReason: reason.slice(0, 200) },
    });
    await this.db.processingJob.updateMany({
      where: { jobKey },
      data: { status: 'FAILED', finishedAt: new Date() },
    });
  }

  // --- Étape 1 : analyse ------------------------------------------------------------------------------

  async scan(assetId: string): Promise<void> {
    const asset = await this.db.mediaAsset.findUnique({ where: { id: assetId } });
    if (asset?.status !== 'ANALYZING') return;
    const jobKey = `scan-${assetId}`;
    try {
      await this.trackJob(jobKey, () => this.withTempDir((dir) => this.scanIn(asset, dir)));
    } catch (error) {
      if (error instanceof MediaRejected) {
        await this.reject(asset, jobKey, error.reason);
        return;
      }
      throw error;
    }
  }

  private async reject(asset: MediaAsset, jobKey: string, reason: string) {
    await this.markFailed(asset.id, jobKey, reason);
    await this.storage.deleteQuarantine(asset.quarantineKey);
    this.logger.warn({ assetId: asset.id, reason }, 'Média refusé');
  }

  private async scanIn(asset: MediaAsset, dir: string): Promise<void> {
    const { file, sha256 } = await this.download(asset, dir);
    // Antivirus d'abord : un fichier malveillant est signalé quel que soit le format déclaré.
    const verdict = await scanStream(createReadStream(file), {
      host: this.config.CLAMAV_HOST,
      port: this.config.CLAMAV_PORT,
      timeoutMs: this.config.CLAMAV_TIMEOUT_MS,
    });
    if (!verdict.clean) {
      // Le fichier reste dans le bucket de quarantaine (privé) pour analyse ; le média n'est jamais servi.
      await this.setStatus(asset.id, 'QUARANTINED', {
        failureReason: 'malware',
        sha256,
      });
      await this.securityEvents.record('MALWARE_DETECTED', asset.ownerId, SYSTEM_CTX, {
        mediaId: asset.id,
        signature: verdict.signature,
        sha256,
      });
      await this.audit.record(
        {
          actorId: null,
          action: 'media.quarantined',
          targetType: 'media',
          targetId: asset.id,
          metadata: { signature: verdict.signature, sha256 },
        },
        SYSTEM_CTX,
      );
      await this.db.processingJob.updateMany({
        where: { jobKey: `scan-${asset.id}` },
        data: { status: 'SUCCEEDED', finishedAt: new Date() },
      });
      return;
    }
    // Puis type réel par les magic bytes : le type déclaré et l'extension ne sont jamais crus.
    const detected = (await fileTypeFromFile(file))?.mime;
    if (!detected || !ALLOWED_TYPES[asset.kind].includes(detected)) {
      throw new MediaRejected('type_mismatch');
    }
    await this.db.mediaAsset.update({
      where: { id: asset.id },
      data: { sha256, detectedType: detected },
    });

    if (asset.kind === 'VIDEO') {
      await this.setStatus(asset.id, 'PROCESSING');
      await this.queue.enqueue('transcode', asset.id);
      return;
    }
    if (asset.kind === 'IMAGE') await this.publishImage(asset, file, detected, dir);
    else await this.publishDocument(asset, file, detected);
    await this.storage.deleteQuarantine(asset.quarantineKey);
  }

  private async publishDocument(asset: MediaAsset, file: string, type: string) {
    const key = `${mediaPrefix(asset.id)}/file.${EXTENSIONS[type] ?? 'bin'}`;
    const { size } = await stat(file);
    await this.storage.putMedia(key, createReadStream(file), type, size);
    await this.setStatus(asset.id, 'AVAILABLE', { objectKey: key, failureReason: null });
  }

  /** Images ré-encodées : supprime les métadonnées (EXIF, GPS) et tout contenu caché après l'image. */
  private async publishImage(asset: MediaAsset, file: string, type: string, dir: string) {
    const info = await probe(this.config.FFPROBE_PATH, file).catch(() => {
      throw new MediaRejected('unreadable_image');
    });
    if (info.width * info.height > MAX_IMAGE_PIXELS) throw new MediaRejected('image_too_large');
    const ext = EXTENSIONS[type] ?? 'png';
    const out = path.join(dir, `image.${ext}`);
    const quality = ext === 'jpg' ? ['-q:v', '2'] : ext === 'webp' ? ['-quality', '90'] : [];
    await run(
      this.config.FFMPEG_PATH,
      [
        '-v',
        'error',
        '-i',
        file,
        '-map',
        '0:v:0',
        '-frames:v',
        '1',
        '-map_metadata',
        '-1',
        ...quality,
        '-y',
        out,
      ],
      120_000,
    ).catch(() => {
      throw new MediaRejected('unreadable_image');
    });
    const key = `${mediaPrefix(asset.id)}/image.${ext}`;
    const body = await readFile(out);
    await this.storage.putMedia(key, body, type, body.length);
    await this.setStatus(asset.id, 'AVAILABLE', {
      objectKey: key,
      width: info.width,
      height: info.height,
      failureReason: null,
    });
  }

  // --- Étape 2 : transcodage HLS --------------------------------------------------------------------

  async transcode(assetId: string): Promise<void> {
    const asset = await this.db.mediaAsset.findUnique({ where: { id: assetId } });
    if (asset?.status !== 'PROCESSING') return;
    const jobKey = `transcode-${assetId}`;
    try {
      await this.trackJob(jobKey, () => this.withTempDir((dir) => this.transcodeIn(asset, dir)));
    } catch (error) {
      if (error instanceof MediaRejected) {
        await this.reject(asset, jobKey, error.reason);
        return;
      }
      throw error;
    }
  }

  private async transcodeIn(asset: MediaAsset, dir: string): Promise<void> {
    const { file, sha256 } = await this.download(asset, dir);
    if (asset.sha256 && sha256 !== asset.sha256) throw new MediaRejected('content_changed');
    const info = await probe(this.config.FFPROBE_PATH, file).catch(() => {
      throw new MediaRejected('unreadable_video');
    });
    if (info.durationSeconds <= 0 || info.durationSeconds > this.config.MEDIA_MAX_VIDEO_SECONDS) {
      throw new MediaRejected('invalid_duration');
    }
    const hlsDir = path.join(dir, 'hls');
    await mkdir(hlsDir);
    const renditions = [];
    for (const r of renditionsFor(info.height)) {
      const width = Math.max(2, Math.round((info.width * r.height) / info.height / 2) * 2);
      await run(
        this.config.FFMPEG_PATH,
        [
          '-v',
          'error',
          '-i',
          file,
          '-map',
          '0:v:0',
          ...(info.hasAudio ? ['-map', '0:a:0'] : []),
          '-map_metadata',
          '-1',
          '-vf',
          `scale=${width}:${r.height}`,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-profile:v',
          'high',
          '-pix_fmt',
          'yuv420p',
          '-b:v',
          `${r.videoKbps}k`,
          '-maxrate',
          `${Math.round(r.videoKbps * 1.07)}k`,
          '-bufsize',
          `${r.videoKbps * 2}k`,
          '-g',
          '48',
          '-keyint_min',
          '48',
          '-sc_threshold',
          '0',
          ...(info.hasAudio ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : []),
          '-f',
          'hls',
          '-hls_time',
          '6',
          '-hls_playlist_type',
          'vod',
          '-hls_segment_filename',
          path.join(hlsDir, `${r.height}_%05d.ts`),
          '-y',
          path.join(hlsDir, `${r.height}.m3u8`),
        ],
        FFMPEG_TIMEOUT_MS,
      );
      renditions.push({ height: r.height, width, bitrateKbps: r.videoKbps });
    }
    const thumb = path.join(dir, 'poster.jpg');
    await run(
      this.config.FFMPEG_PATH,
      [
        '-v',
        'error',
        '-ss',
        String(Math.min(5, info.durationSeconds / 2)),
        '-i',
        file,
        '-frames:v',
        '1',
        '-vf',
        'scale=1280:-2',
        '-map_metadata',
        '-1',
        '-q:v',
        '3',
        '-y',
        thumb,
      ],
      120_000,
    );

    const prefix = `${mediaPrefix(asset.id)}/hls`;
    for (const name of await readdir(hlsDir)) {
      const body = await readFile(path.join(hlsDir, name));
      const type = name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t';
      await this.storage.putMedia(`${prefix}/${name}`, body, type, body.length);
    }
    const posterKey = `${mediaPrefix(asset.id)}/poster.jpg`;
    const poster = await readFile(thumb);
    await this.storage.putMedia(posterKey, poster, 'image/jpeg', poster.length);

    await this.db.$transaction([
      this.db.videoRendition.deleteMany({ where: { assetId: asset.id } }),
      this.db.videoRendition.createMany({
        data: renditions.map((r) => ({
          ...r,
          assetId: asset.id,
          playlistKey: `${prefix}/${r.height}.m3u8`,
        })),
      }),
      this.db.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: 'AVAILABLE',
          objectKey: prefix,
          thumbnailKey: posterKey,
          durationSeconds: info.durationSeconds,
          width: info.width,
          height: info.height,
          failureReason: null,
        },
      }),
    ]);
    await this.storage.deleteQuarantine(asset.quarantineKey);
  }

  // --- Maintenance ----------------------------------------------------------------------------------

  /** Téléversements jamais terminés : enregistrement marqué en échec et objet éventuel supprimé. */
  async cleanupExpiredUploads(): Promise<number> {
    const expired = await this.db.mediaAsset.findMany({
      where: { status: 'PENDING', uploadExpiresAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
      select: { id: true, quarantineKey: true },
      take: 500,
    });
    for (const asset of expired) {
      await this.storage.deleteQuarantine(asset.quarantineKey);
      await this.db.mediaAsset.updateMany({
        where: { id: asset.id, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: 'upload_expired' },
      });
    }
    return expired.length;
  }
}
