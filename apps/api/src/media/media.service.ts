import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MediaAsset, Prisma } from '@itcamp/database';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import type { ChaptersDto, CreateUploadDto, MediaListQueryDto, SubtitleDto } from './dto';
import { SUBTITLE_LANG } from './dto';
import { MediaQueueService } from './media-queue.service';
import { ALLOWED_TYPES, maxBytes, mediaPrefix, quarantineKey } from './media-policy';
import { StorageService } from './storage.service';

const MAX_PENDING_UPLOADS = 10;

/** Retire les caractères de contrôle d'un nom affiché (journaux, en-têtes). */
function stripControlChars(value: string): string {
  return [...value].filter((c) => c.charCodeAt(0) > 0x1f && c.charCodeAt(0) !== 0x7f).join('');
}

export const mediaNotFound = () =>
  new NotFoundException({ message: 'Média introuvable.', code: 'not_found' });

const hasPerm = (auth: AuthContext, perm: string) => auth.permissions.has(perm);

/** Gestion : propriétaire ou administrateur des médias. */
export function canManageMedia(auth: AuthContext, asset: Pick<MediaAsset, 'ownerId'>): boolean {
  return asset.ownerId === auth.userId || hasPerm(auth, 'media:manage');
}

type PublicMedia = ReturnType<typeof publicMedia>;

export function publicMedia(asset: MediaAsset) {
  return {
    id: asset.id,
    kind: asset.kind,
    status: asset.status,
    title: asset.title,
    originalName: asset.originalName,
    contentType: asset.detectedType ?? asset.declaredType,
    sizeBytes: Number(asset.sizeBytes),
    durationSeconds: asset.durationSeconds,
    width: asset.width,
    height: asset.height,
    failureReason: asset.failureReason,
    ownerId: asset.ownerId,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
  };
}

@Injectable()
export class MediaService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: MediaQueueService,
    private readonly audit: AuditService,
  ) {}

  private async load(id: string): Promise<MediaAsset> {
    const asset = await this.prisma.client.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw mediaNotFound();
    return asset;
  }

  /** Média géré par l'utilisateur ; sinon 404 (on ne révèle pas l'existence des médias des autres). */
  async loadManaged(auth: AuthContext, id: string): Promise<MediaAsset> {
    const asset = await this.load(id);
    if (!canManageMedia(auth, asset)) throw mediaNotFound();
    return asset;
  }

  /**
   * Lecture : gestionnaire, relecteur (contenus en relecture), ou tout utilisateur pouvant lire les cours si le
   * média figure dans la publication en ligne d'un cours non archivé qui lui est ouvert : PUBLIC ou UNLISTED, ou
   * tout cours (RESTRICTED, PRIVATE) auquel il est inscrit (Phase 5).
   */
  async loadViewable(auth: AuthContext, id: string): Promise<MediaAsset> {
    const asset = await this.load(id);
    if (canManageMedia(auth, asset) || hasPerm(auth, 'course:review')) return asset;
    if (hasPerm(auth, 'course:read') && (await this.isInLivePublication(id, auth.userId)))
      return asset;
    throw mediaNotFound();
  }

  private async isInLivePublication(mediaId: string, userId: string): Promise<boolean> {
    const rows = await this.prisma.client.$queryRaw<{ found: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM courses c
        JOIN LATERAL (
          SELECT p.snapshot FROM course_publications p
          WHERE p.course_id = c.id AND p.live_from <= now()
          ORDER BY p.number DESC LIMIT 1
        ) live ON true
        WHERE c.withdrawn_at IS NULL
          AND (
            c.visibility IN ('PUBLIC', 'UNLISTED')
            OR EXISTS (
              SELECT 1 FROM enrollments e
              WHERE e.course_id = c.id AND e.user_id = ${userId}::uuid AND e.status <> 'WITHDRAWN'
            )
          )
          AND jsonb_path_exists(live.snapshot, '$.** ? (@.mediaId == $id)', jsonb_build_object('id', ${mediaId}::text))
      ) AS found`;
    return rows[0]?.found === true;
  }

  /** Références dans des leçons (copies de travail) ou dans n'importe quelle publication. */
  private async isReferenced(mediaId: string): Promise<boolean> {
    const rows = await this.prisma.client.$queryRaw<{ found: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM lessons
        WHERE jsonb_path_exists(content, '$[*] ? (@.mediaId == $id)', jsonb_build_object('id', ${mediaId}::text))
        UNION ALL
        SELECT 1 FROM course_publications
        WHERE jsonb_path_exists(snapshot, '$.** ? (@.mediaId == $id)', jsonb_build_object('id', ${mediaId}::text))
        UNION ALL
        SELECT 1 FROM submissions WHERE media_id = ${mediaId}::uuid
      ) AS found`;
    return rows[0]?.found === true;
  }

  async createUpload(auth: AuthContext, dto: CreateUploadDto, ctx: RequestContext) {
    const kind = dto.kind;
    if (!ALLOWED_TYPES[kind].includes(dto.contentType)) {
      throw new BadRequestException({
        message: 'Format de fichier non accepté.',
        code: 'unsupported_type',
      });
    }
    if (dto.size > maxBytes(kind, this.config)) {
      throw new BadRequestException({
        message: 'Fichier trop volumineux.',
        code: 'file_too_large',
      });
    }
    const pending = await this.prisma.client.mediaAsset.count({
      where: { ownerId: auth.userId, status: 'PENDING', uploadExpiresAt: { gt: new Date() } },
    });
    if (pending >= MAX_PENDING_UPLOADS) {
      throw new ConflictException({
        message: 'Trop de téléversements en cours.',
        code: 'limit_reached',
      });
    }
    const id = crypto.randomUUID();
    const key = quarantineKey(id);
    const expiresAt = new Date(Date.now() + this.storage.presignSeconds * 1000);
    const url = await this.storage.presignUpload(key, dto.contentType, dto.size);
    const asset = await this.prisma.client.mediaAsset.create({
      data: {
        id,
        ownerId: auth.userId,
        kind,
        title: dto.title.trim(),
        originalName: stripControlChars(dto.fileName).slice(0, 255),
        declaredType: dto.contentType,
        sizeBytes: BigInt(dto.size),
        quarantineKey: key,
        uploadExpiresAt: expiresAt,
      },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'media.upload_created',
        targetType: 'media',
        targetId: id,
        metadata: { kind, size: dto.size, type: dto.contentType },
      },
      ctx,
    );
    return {
      media: publicMedia(asset),
      upload: {
        url,
        method: 'PUT' as const,
        headers: { 'Content-Type': dto.contentType },
        expiresAt,
      },
    };
  }

  /** Fin du téléversement : la taille réelle doit correspondre, puis l'analyse est mise en file. */
  async complete(auth: AuthContext, id: string) {
    const asset = await this.loadManaged(auth, id);
    if (asset.status !== 'PENDING') return publicMedia(asset);
    if (asset.uploadExpiresAt < new Date()) {
      throw new ConflictException({ message: 'Téléversement expiré.', code: 'upload_expired' });
    }
    const head = await this.storage.headQuarantine(asset.quarantineKey);
    if (!head) {
      throw new ConflictException({ message: 'Fichier non reçu.', code: 'upload_missing' });
    }
    if (head.size !== Number(asset.sizeBytes)) {
      throw new ConflictException({
        message: 'Taille du fichier inattendue.',
        code: 'upload_mismatch',
      });
    }
    const updated = await this.prisma.client.mediaAsset.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'ANALYZING' },
    });
    if (updated.count === 1) await this.queue.enqueue('scan', id);
    return publicMedia(await this.load(id));
  }

  async list(auth: AuthContext, query: MediaListQueryDto) {
    const all = query.scope === 'all' && hasPerm(auth, 'media:manage');
    const where: Prisma.MediaAssetWhereInput = {
      ...(all ? {} : { ownerId: auth.userId }),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const items = await this.prisma.client.mediaAsset.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return { items: items.map(publicMedia) };
  }

  async detail(auth: AuthContext, id: string) {
    const asset = await this.loadViewableForAuthoring(auth, id);
    const [chapters, subtitles] = await Promise.all([
      this.prisma.client.videoChapter.findMany({
        where: { assetId: id },
        orderBy: { position: 'asc' },
        select: { startSeconds: true, title: true },
      }),
      this.prisma.client.videoSubtitle.findMany({
        where: { assetId: id },
        orderBy: { lang: 'asc' },
        select: { lang: true, label: true },
      }),
    ]);
    return { ...publicMedia(asset), chapters, subtitles, canManage: canManageMedia(auth, asset) };
  }

  /** Détail complet : gestionnaire ou relecteur. */
  private async loadViewableForAuthoring(auth: AuthContext, id: string) {
    const asset = await this.load(id);
    if (canManageMedia(auth, asset) || hasPerm(auth, 'course:review')) return asset;
    throw mediaNotFound();
  }

  async rename(auth: AuthContext, id: string, title: string) {
    await this.loadManaged(auth, id);
    const asset = await this.prisma.client.mediaAsset.update({
      where: { id },
      data: { title: title.trim() },
    });
    return publicMedia(asset);
  }

  async remove(auth: AuthContext, id: string, ctx: RequestContext): Promise<void> {
    const asset = await this.loadManaged(auth, id);
    if (asset.status === 'ANALYZING' || asset.status === 'PROCESSING') {
      throw new ConflictException({ message: 'Traitement en cours.', code: 'media_busy' });
    }
    // Un fichier infecté reste en quarantaine pour analyse par un administrateur de la sécurité.
    if (asset.status === 'QUARANTINED' && !hasPerm(auth, 'media:manage')) {
      throw new ConflictException({
        message: 'Un fichier en quarantaine est conservé pour analyse.',
        code: 'media_quarantined',
      });
    }
    if (await this.isReferenced(id)) {
      throw new ConflictException({
        message: 'Média utilisé dans une leçon ou une publication.',
        code: 'in_use',
      });
    }
    await this.storage.deleteQuarantine(asset.quarantineKey);
    await this.storage.deleteMediaPrefix(mediaPrefix(id));
    await this.prisma.client.mediaAsset.delete({ where: { id } });
    await this.audit.record(
      { actorId: auth.userId, action: 'media.deleted', targetType: 'media', targetId: id },
      ctx,
    );
  }

  async setChapters(auth: AuthContext, id: string, dto: ChaptersDto) {
    const asset = await this.loadManaged(auth, id);
    if (asset.kind !== 'VIDEO')
      throw new BadRequestException({ code: 'not_a_video', message: 'Pas une vidéo.' });
    const chapters = [...dto.chapters].sort((a, b) => a.startSeconds - b.startSeconds);
    const starts = new Set(chapters.map((c) => c.startSeconds));
    if (starts.size !== chapters.length) {
      throw new BadRequestException({
        message: 'Deux chapitres au même instant.',
        code: 'invalid_chapters',
      });
    }
    if (
      asset.durationSeconds !== null &&
      chapters.some((c) => c.startSeconds >= asset.durationSeconds!)
    ) {
      throw new BadRequestException({
        message: 'Chapitre après la fin de la vidéo.',
        code: 'invalid_chapters',
      });
    }
    await this.prisma.client.$transaction([
      this.prisma.client.videoChapter.deleteMany({ where: { assetId: id } }),
      this.prisma.client.videoChapter.createMany({
        data: chapters.map((c, position) => ({
          assetId: id,
          position,
          startSeconds: c.startSeconds,
          title: c.title.trim(),
        })),
      }),
    ]);
    return {
      chapters: chapters.map(({ startSeconds, title }) => ({ startSeconds, title: title.trim() })),
    };
  }

  async putSubtitle(auth: AuthContext, id: string, lang: string, dto: SubtitleDto) {
    const asset = await this.loadManaged(auth, id);
    if (asset.kind !== 'VIDEO')
      throw new BadRequestException({ code: 'not_a_video', message: 'Pas une vidéo.' });
    if (!SUBTITLE_LANG.test(lang)) {
      throw new BadRequestException({ message: 'Code de langue invalide.', code: 'invalid_lang' });
    }
    const vtt = dto.vtt.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    // WebVTT est affiché par le moteur de sous-titres du navigateur (texte), jamais interprété comme du HTML.
    if (!/^WEBVTT(?:[ \t][^\n]*)?\n/.test(vtt) || vtt.includes('\0')) {
      throw new BadRequestException({
        message: 'Fichier WebVTT invalide.',
        code: 'invalid_subtitles',
      });
    }
    const objectKey = `${mediaPrefix(id)}/subtitles/${lang}.vtt`;
    await this.storage.putMedia(objectKey, Buffer.from(vtt, 'utf8'), 'text/vtt; charset=utf-8');
    await this.prisma.client.videoSubtitle.upsert({
      where: { assetId_lang: { assetId: id, lang } },
      create: { assetId: id, lang, label: dto.label.trim(), objectKey },
      update: { label: dto.label.trim(), objectKey },
    });
    return { lang, label: dto.label.trim() };
  }

  async deleteSubtitle(auth: AuthContext, id: string, lang: string): Promise<void> {
    await this.loadManaged(auth, id);
    await this.prisma.client.videoSubtitle.deleteMany({ where: { assetId: id, lang } });
  }

  // --- Lecture -------------------------------------------------------------------------------------------

  private assertAvailable(asset: MediaAsset): void {
    if (asset.status !== 'AVAILABLE' || !asset.objectKey) {
      throw new ConflictException({
        message: 'Média pas encore disponible.',
        code: 'media_not_ready',
      });
    }
  }

  async playback(auth: AuthContext, id: string) {
    const asset = await this.loadViewable(auth, id);
    this.assertAvailable(asset);
    const base = `/api/v1/media/${id}`;
    const [chapters, subtitles] = await Promise.all([
      this.prisma.client.videoChapter.findMany({
        where: { assetId: id },
        orderBy: { position: 'asc' },
        select: { startSeconds: true, title: true },
      }),
      this.prisma.client.videoSubtitle.findMany({
        where: { assetId: id },
        orderBy: { lang: 'asc' },
        select: { lang: true, label: true },
      }),
    ]);
    return {
      id,
      kind: asset.kind,
      title: asset.title,
      durationSeconds: asset.durationSeconds,
      width: asset.width,
      height: asset.height,
      ...(asset.kind === 'VIDEO'
        ? {
            hls: `${base}/hls/master.m3u8`,
            poster: asset.thumbnailKey
              ? await this.storage.presignDownload(asset.thumbnailKey)
              : null,
            chapters,
            subtitles: subtitles.map((s) => ({ ...s, src: `${base}/subtitles/${s.lang}.vtt` })),
          }
        : {}),
    };
  }

  /**
   * URL présignée courte d'un fichier, SANS contrôle d'accès : réservée aux services qui ont déjà autorisé
   * l'appelant (ex. soumission d'exercice vue par son auteur ou l'équipe du cours).
   */
  async signedFileUrl(id: string) {
    const asset = await this.load(id);
    this.assertAvailable(asset);
    if (asset.kind === 'VIDEO') throw mediaNotFound();
    const url = await this.storage.presignDownload(asset.objectKey!, {
      contentType: asset.detectedType ?? undefined,
      filename: asset.originalName,
    });
    return { url, expiresAt: new Date(Date.now() + this.storage.presignSeconds * 1000) };
  }

  /** URL présignée de courte durée pour une image ou un document. */
  async access(auth: AuthContext, id: string) {
    const asset = await this.loadViewable(auth, id);
    this.assertAvailable(asset);
    if (asset.kind === 'VIDEO')
      throw new BadRequestException({ code: 'not_a_file', message: 'Utiliser la lecture HLS.' });
    const url = await this.storage.presignDownload(asset.objectKey!, {
      contentType: asset.detectedType ?? undefined,
      ...(asset.kind === 'DOCUMENT' ? { filename: asset.originalName } : {}),
    });
    return {
      url,
      expiresAt: new Date(Date.now() + this.storage.presignSeconds * 1000),
      contentType: asset.detectedType,
      width: asset.width,
      height: asset.height,
    };
  }

  async masterPlaylist(auth: AuthContext, id: string): Promise<string> {
    const asset = await this.loadViewable(auth, id);
    this.assertAvailable(asset);
    const renditions = await this.prisma.client.videoRendition.findMany({
      where: { assetId: id },
      orderBy: { height: 'asc' },
    });
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
    for (const r of renditions) {
      lines.push(
        `#EXT-X-STREAM-INF:BANDWIDTH=${(r.bitrateKbps + 128) * 1000},RESOLUTION=${r.width}x${r.height},CODECS="avc1.64001f,mp4a.40.2"`,
        `${r.height}.m3u8`,
      );
    }
    return `${lines.join('\n')}\n`;
  }

  /**
   * Playlist d'un rendu : chaque segment est remplacé par une URL présignée (≤ 15 min, SR-FILE). Le lecteur
   * recharge la playlist si une signature expire pendant une longue lecture.
   */
  async renditionPlaylist(auth: AuthContext, id: string, height: number): Promise<string> {
    const asset = await this.loadViewable(auth, id);
    this.assertAvailable(asset);
    const rendition = await this.prisma.client.videoRendition.findUnique({
      where: { assetId_height: { assetId: id, height } },
    });
    if (!rendition) throw mediaNotFound();
    const playlist = await this.storage.readMediaText(rendition.playlistKey, 1024 * 1024);
    const dir = rendition.playlistKey.slice(0, rendition.playlistKey.lastIndexOf('/'));
    const out: string[] = [];
    for (const line of playlist.split('\n')) {
      if (line === '' || line.startsWith('#')) out.push(line);
      else if (/^[A-Za-z0-9_-]+\.ts$/.test(line))
        out.push(await this.storage.presignDownload(`${dir}/${line}`));
      else throw new Error('playlist HLS inattendue');
    }
    return out.join('\n');
  }

  async subtitle(auth: AuthContext, id: string, lang: string): Promise<string> {
    await this.loadViewable(auth, id);
    const sub = await this.prisma.client.videoSubtitle.findUnique({
      where: { assetId_lang: { assetId: id, lang } },
    });
    if (!sub) throw mediaNotFound();
    return this.storage.readMediaText(sub.objectKey, 512 * 1024);
  }

  // --- Contrôles utilisés par l'atelier ------------------------------------------------------------------

  /** Un auteur ne peut ajouter à une leçon que des médias qu'il gère (sinon il exposerait ceux d'autrui). */
  async assertCanReference(auth: AuthContext, mediaIds: string[]): Promise<void> {
    if (mediaIds.length === 0) return;
    const assets = await this.prisma.client.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { id: true, ownerId: true },
    });
    const ok = assets.length === mediaIds.length && assets.every((a) => canManageMedia(auth, a));
    if (!ok) {
      throw new BadRequestException({
        message: 'Média inconnu ou non autorisé.',
        code: 'invalid_media',
      });
    }
  }

  /** Tous les médias référencés doivent être disponibles avant relecture et publication. */
  async assertAllAvailable(mediaIds: string[], tx?: Prisma.TransactionClient): Promise<void> {
    if (mediaIds.length === 0) return;
    const client = tx ?? this.prisma.client;
    const ready = await client.mediaAsset.count({
      where: { id: { in: mediaIds }, status: 'AVAILABLE' },
    });
    if (ready !== mediaIds.length) {
      throw new ConflictException({
        message: 'Des médias du cours ne sont pas encore disponibles.',
        code: 'media_not_ready',
      });
    }
  }
}

export type { PublicMedia };
