/**
 * Tests e2e de la Phase 4 (médias) contre PostgreSQL, Redis, SeaweedFS (S3) et ClamAV réels :
 * téléversement présigné, analyse antivirus, vérification du type réel, quarantaine, contrôles d'accès,
 * lecture HLS signée et intégration à l'atelier. Le transcodage et le ré-encodage d'images exigent FFmpeg :
 * en CI (REQUIRE_FFMPEG=1), son absence fait échouer la suite au lieu de l'ignorer.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { AuditService } from '../src/audit/audit.service';
import { SecurityEventsService } from '../src/audit/security-events.service';
import { APP_CONFIG } from '../src/config/config.module';
import type { AppConfig } from '../src/config/env.schema';
import { PrismaService } from '../src/database/prisma.service';
import { MediaProcessorService } from '../src/media/media-processor.service';
import { MediaQueueService } from '../src/media/media-queue.service';
import { StorageService } from '../src/media/storage.service';
import type { Client } from './support';
import { RUN, createE2eApp, email, login, registerAndVerify, type Response } from './support';

const HAS_FFMPEG = spawnSync(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-version']).status === 0;
if (process.env.REQUIRE_FFMPEG === '1' && !HAS_FFMPEG)
  throw new Error('FFmpeg requis (REQUIRE_FFMPEG=1)');

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);
// Fichier de test antivirus EICAR, reconstruit en mémoire (jamais présent tel quel dans le dépôt).
const EICAR = Buffer.from(
  Buffer.from(
    'KkgrSCQhRUxJRi1UU0VULVNVUklWSVROQS1EUkFETkFUUy1SQUNJRSR9NylDQzcpXlAoNDVYWlBcNFtQQUAlUCFPNVg=',
    'base64',
  )
    .toString('latin1')
    .split('')
    .reverse()
    .join(''),
  'latin1',
);

interface Upload {
  media: { id: string; status: string };
  upload: { url: string; headers: Record<string, string> };
}

describe('Médias (e2e, Phase 4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let processor: MediaProcessorService;
  let owner: Client;
  let other: Client;
  let editor: Client;
  let admin: Client;
  let learner: Client;

  async function account(name: string, roles: string[]): Promise<Client> {
    const address = email(name);
    await registerAndVerify(app, address);
    const user = await prisma.client.user.findUniqueOrThrow({ where: { email: address } });
    for (const key of roles) {
      const role = await prisma.client.role.findUniqueOrThrow({ where: { key } });
      await prisma.client.userRole.create({ data: { userId: user.id, roleId: role.id } });
    }
    const c = await login(app, address);
    if (roles.includes('admin')) {
      const setup = await c.post('/api/v1/auth/mfa/setup');
      const code = await generate({ secret: String(setup.body.secret) });
      expect((await c.post('/api/v1/auth/mfa/enable', { code })).status).toBe(200);
    }
    return c;
  }

  async function upload(
    c: Client,
    kind: string,
    body: Buffer,
    contentType: string,
    title = 'Support',
  ): Promise<string> {
    const res = await c.post('/api/v1/media/uploads', {
      kind,
      title,
      fileName: `fichier ${RUN}`,
      contentType,
      size: body.length,
    });
    expect(res.status).toBe(201);
    const u = res.body as unknown as Upload;
    const put = await fetch(u.upload.url, { method: 'PUT', body, headers: u.upload.headers });
    expect(put.status).toBe(200);
    expect((await c.post(`/api/v1/media/${u.media.id}/complete`)).body.status).toBe('ANALYZING');
    return u.media.id;
  }

  const status = async (id: string) =>
    (await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } })).status;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    storage = app.get(StorageService);
    processor = new MediaProcessorService(
      app.get<AppConfig>(APP_CONFIG),
      prisma,
      storage,
      app.get(MediaQueueService),
      app.get(AuditService),
      app.get(SecurityEventsService),
    );
    [owner, other, editor, admin, learner] = await Promise.all([
      account('mowner', ['instructor']),
      account('mother', ['instructor']),
      account('meditor', ['editor']),
      account('madmin', ['admin']),
      account('mlearner', []),
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse les formats hors liste blanche, les fichiers trop gros et les comptes sans droit', async () => {
    const base = { kind: 'IMAGE', title: 'x', fileName: 'x.svg', size: 10 };
    expect(
      (await owner.post('/api/v1/media/uploads', { ...base, contentType: 'image/svg+xml' })).body
        .code,
    ).toBe('unsupported_type');
    expect(
      (
        await owner.post('/api/v1/media/uploads', {
          ...base,
          contentType: 'image/png',
          size: 1024 * 1024 * 1024,
        })
      ).body.code,
    ).toBe('file_too_large');
    expect(
      (await learner.post('/api/v1/media/uploads', { ...base, contentType: 'image/png' })).status,
    ).toBe(403);
  });

  it('l’URL présignée est liée à la clé et à la taille, et le stockage refuse l’accès anonyme', async () => {
    const res = await owner.post('/api/v1/media/uploads', {
      kind: 'DOCUMENT',
      title: 'Lié',
      fileName: 'a.pdf',
      contentType: 'application/pdf',
      size: PDF.length,
    });
    const u = res.body as unknown as Upload;
    const bigger = Buffer.concat([PDF, Buffer.from('xx')]);
    expect(
      (await fetch(u.upload.url, { method: 'PUT', body: bigger, headers: u.upload.headers }))
        .status,
    ).toBe(403);
    const otherKey = u.upload.url.replace(u.media.id, crypto.randomUUID());
    expect(
      (await fetch(otherKey, { method: 'PUT', body: PDF, headers: u.upload.headers })).status,
    ).toBe(403);
    // Fin d'envoi sans fichier reçu.
    expect((await owner.post(`/api/v1/media/${u.media.id}/complete`)).body.code).toBe(
      'upload_missing',
    );
    const anonymous = new URL(u.upload.url);
    expect((await fetch(`${anonymous.origin}${anonymous.pathname}`)).status).toBe(403);
  });

  it('PDF sain : analysé puis disponible, servi par URL signée à son propriétaire seulement', async () => {
    const id = await upload(owner, 'DOCUMENT', PDF, 'application/pdf', 'Fiche PDF');
    // IDOR : un autre formateur ne voit ni ne termine ce média.
    expect((await other.get(`/api/v1/media/${id}`)).status).toBe(404);
    expect((await other.post(`/api/v1/media/${id}/complete`)).status).toBe(404);
    await processor.scan(id);
    expect(await status(id)).toBe('AVAILABLE');
    const asset = await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } });
    expect(asset.detectedType).toBe('application/pdf');
    expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await storage.headQuarantine(asset.quarantineKey)).toBeNull();
    const access = await owner.get(`/api/v1/media/${id}/access`);
    expect(access.status).toBe(200);
    const file = await fetch(String(access.body.url));
    expect(file.status).toBe(200);
    expect(file.headers.get('content-disposition')).toMatch(/^attachment/);
    expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true);
    // Non publié : un apprenant ne peut pas l'obtenir ; un relecteur oui.
    expect((await learner.get(`/api/v1/media/${id}/access`)).status).toBe(404);
    expect((await editor.get(`/api/v1/media/${id}/access`)).status).toBe(200);
    // Rejouer l'analyse ne change rien (idempotence).
    await processor.scan(id);
    expect(await status(id)).toBe('AVAILABLE');
  });

  it('fichier malveillant : mis en quarantaine, signalé, jamais servi ni supprimable par l’auteur', async () => {
    const id = await upload(owner, 'DOCUMENT', EICAR, 'application/pdf', 'Piège');
    await processor.scan(id);
    expect(await status(id)).toBe('QUARANTINED');
    const asset = await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } });
    expect(asset.objectKey).toBeNull();
    expect(await storage.headQuarantine(asset.quarantineKey)).not.toBeNull();
    const event = await prisma.client.securityEvent.findFirst({
      where: { type: 'MALWARE_DETECTED', userId: asset.ownerId },
    });
    expect(event?.metadata).toMatchObject({ mediaId: id });
    expect((await owner.get(`/api/v1/media/${id}/access`)).body.code).toBe('media_not_ready');
    expect((await owner.delete(`/api/v1/media/${id}`)).body.code).toBe('media_quarantined');
  });

  it('type réel différent du type déclaré : refusé et supprimé du stockage', async () => {
    const id = await upload(owner, 'IMAGE', PDF, 'image/png', 'Faux PNG');
    await processor.scan(id);
    const asset = await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } });
    expect(asset.status).toBe('FAILED');
    expect(asset.failureReason).toBe('type_mismatch');
    expect(await storage.headQuarantine(asset.quarantineKey)).toBeNull();
  });

  it('atelier : médias d’autrui refusés, relecture bloquée tant qu’un média n’est pas prêt', async () => {
    const course = await owner.post('/api/v1/authoring/courses', { title: `Médias ${RUN}` });
    const courseId = String(course.body.id);
    expect(
      (
        await owner.patch(`/api/v1/authoring/courses/${courseId}`, {
          visibility: 'PUBLIC',
          expectedVersion: 1,
        })
      ).status,
    ).toBe(200);
    const mod = await owner.post(`/api/v1/authoring/courses/${courseId}/modules`, { title: 'M' });
    const lesson = await owner.post(`/api/v1/authoring/modules/${String(mod.body.id)}/lessons`, {
      title: 'Leçon médias',
    });
    const lessonId = String(lesson.body.id);
    const save = (c: Client, content: object[], expectedVersion: number): Promise<Response> =>
      c.patch(`/api/v1/authoring/lessons/${lessonId}`, { content, expectedVersion });

    const foreign = await upload(other, 'DOCUMENT', PDF, 'application/pdf', 'À autrui');
    expect(
      (await save(owner, [{ id: 'f', type: 'file', mediaId: foreign, label: 'PDF' }], 1)).body.code,
    ).toBe('invalid_media');

    const pending = await upload(owner, 'DOCUMENT', PDF, 'application/pdf', 'En cours');
    const saved = await save(
      owner,
      [
        { id: 'f', type: 'file', mediaId: pending, label: 'PDF' },
        { id: 'e', type: 'embed', provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'Démo' },
      ],
      1,
    );
    expect(saved.status).toBe(200);
    const submit = () =>
      owner.post(`/api/v1/authoring/courses/${courseId}/transitions`, { to: 'IN_REVIEW' });
    expect((await submit()).body.code).toBe('media_not_ready');
    await processor.scan(pending);
    expect((await submit()).status).toBe(201);
    // Référencé : suppression refusée.
    expect((await owner.delete(`/api/v1/media/${pending}`)).body.code).toBe('in_use');

    // Publication : le média devient lisible par un apprenant, via la publication en ligne uniquement.
    expect((await learner.get(`/api/v1/media/${pending}/access`)).status).toBe(404);
    expect(
      (await editor.post(`/api/v1/authoring/courses/${courseId}/transitions`, { to: 'APPROVED' }))
        .status,
    ).toBe(201);
    expect(
      (await admin.post(`/api/v1/authoring/courses/${courseId}/transitions`, { to: 'PUBLISHED' }))
        .status,
    ).toBe(201);
    expect((await learner.get(`/api/v1/media/${pending}/access`)).status).toBe(200);
    await processor.scan(foreign);
    expect((await other.get(`/api/v1/media/${foreign}/access`)).status).toBe(200);
    expect((await learner.get(`/api/v1/media/${foreign}/access`)).status).toBe(404);
  });

  it('sous-titres WebVTT validés et chapitres bornés', async () => {
    const id = await upload(owner, 'VIDEO', PDF, 'video/mp4', 'Vidéo');
    expect(
      (await owner.put(`/api/v1/media/${id}/subtitles/fr`, { label: 'Français', vtt: '<script>' }))
        .body.code,
    ).toBe('invalid_subtitles');
    expect(
      (
        await owner.put(`/api/v1/media/${id}/subtitles/fr`, {
          label: 'Français',
          vtt: 'WEBVTT\n\n00:00.000 --> 00:01.000\nBonjour\n',
        })
      ).status,
    ).toBe(200);
    expect(
      (await other.put(`/api/v1/media/${id}/subtitles/fr`, { label: 'x', vtt: 'WEBVTT\n' })).status,
    ).toBe(404);
    expect(
      (
        await owner.put(`/api/v1/media/${id}/chapters`, {
          chapters: [
            { startSeconds: 0, title: 'A' },
            { startSeconds: 0, title: 'B' },
          ],
        })
      ).body.code,
    ).toBe('invalid_chapters');
  });

  describe.runIf(HAS_FFMPEG)('avec FFmpeg', () => {
    let dir: string;
    beforeAll(() => {
      dir = mkdtempSync(path.join(tmpdir(), 'itcamp-e2e-'));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    const ffmpeg = (args: string[]) => {
      const r = spawnSync(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-v', 'error', ...args, '-y']);
      expect(r.status, r.stderr.toString()).toBe(0);
    };

    it('image : ré-encodée sans métadonnées, dimensions enregistrées', async () => {
      const file = path.join(dir, 'in.jpg');
      ffmpeg([
        '-f',
        'lavfi',
        '-i',
        'testsrc=size=320x240',
        '-frames:v',
        '1',
        '-metadata',
        'comment=GPS secret',
        file,
      ]);
      const id = await upload(owner, 'IMAGE', readFileSync(file), 'image/jpeg', 'Image');
      await processor.scan(id);
      const asset = await prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } });
      expect(asset.status).toBe('AVAILABLE');
      expect([asset.width, asset.height]).toEqual([320, 240]);
      const access = await owner.get(`/api/v1/media/${id}/access`);
      const bytes = Buffer.from(await (await fetch(String(access.body.url))).arrayBuffer());
      expect(bytes.includes(Buffer.from('GPS secret'))).toBe(false);
    });

    it('vidéo : transcodée en HLS, playlists signées, chapitres et sous-titres servis', async () => {
      const file = path.join(dir, 'in.mp4');
      ffmpeg([
        '-f',
        'lavfi',
        '-i',
        'testsrc=size=640x360:rate=24',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440',
        '-t',
        '8',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        file,
      ]);
      const id = await upload(owner, 'VIDEO', readFileSync(file), 'video/mp4', 'Cours vidéo');
      await processor.scan(id);
      expect(await status(id)).toBe('PROCESSING');
      await processor.transcode(id);
      expect(await status(id)).toBe('AVAILABLE');
      await owner.put(`/api/v1/media/${id}/chapters`, {
        chapters: [
          { startSeconds: 0, title: 'Intro' },
          { startSeconds: 4, title: 'Suite' },
        ],
      });
      const playback = await owner.get(`/api/v1/media/${id}/playback`);
      expect(playback.body).toMatchObject({ durationSeconds: 8, height: 360 });
      expect(playback.body.chapters).toHaveLength(2);
      const master = await owner.get(`/api/v1/media/${id}/hls/master.m3u8`);
      expect(master.headers['content-type']).toMatch(/mpegurl/);
      expect(master.text).toContain('360.m3u8');
      const variant = await owner.get(`/api/v1/media/${id}/hls/360.m3u8`);
      const segment = variant.text.split('\n').find((l) => l.startsWith('http'));
      expect(segment).toContain('X-Amz-Signature');
      expect((await fetch(String(segment))).status).toBe(200);
      expect((await learner.get(`/api/v1/media/${id}/hls/master.m3u8`)).status).toBe(404);
    });
  });
});
