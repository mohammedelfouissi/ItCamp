import { afterAll, beforeAll, describe, expect, it } from 'vitest';
/**
 * Tests e2e de l'API contre les vrais services (PostgreSQL et Redis du docker-compose, ou services CI).
 * Ils valident la configuration HTTP réellement déployée (setup.ts).
 */
import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/setup';

loadEnv({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.LOG_PRETTY = 'false';
process.env.HTTP_BODY_LIMIT = '10kb';

describe('API ItCamp (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/health/live renvoie 200', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /api/v1/health/ready vérifie PostgreSQL et Redis', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.body).toEqual({ status: 'ok', checks: { database: 'up', redis: 'up' } });
  });

  it('applique les en-têtes de sécurité HTTP', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('propage un X-Request-Id UUID valide et remplace une valeur forgée', async () => {
    const id = '0b6d7f3e-5a1c-4e2b-9f8d-1c2b3a4d5e6f';
    const ok = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', id);
    expect(ok.headers['x-request-id']).toBe(id);
    const forged = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'forged-value');
    expect(forged.headers['x-request-id']).not.toBe('forged-value');
  });

  it('renvoie un 404 au format problem+json sans détails internes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ type: 'about:blank', title: 'Not Found', status: 404 });
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });

  it('refuse un corps JSON trop volumineux (413)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/health/live')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(20 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('autorise CORS uniquement pour les origines configurées', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const denied = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('expose le contrat OpenAPI hors production', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(200);
    const spec = res.body as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toMatch(/^3\./);
    expect(Object.keys(spec.paths)).toContain('/api/v1/health/ready');
  });

  it('protège le journal d audit en ajout seul (trigger PostgreSQL)', async () => {
    // Chaque scénario s'exécute dans une transaction annulée : aucune ligne de test ne subsiste.
    const prisma = app.get(PrismaService).client;
    const hash = Buffer.alloc(32, 1);
    await expect(
      prisma.$transaction(async (tx) => {
        const entry = await tx.auditLog.create({ data: { action: 'test.e2e', hash } });
        await tx.auditLog.update({ where: { id: entry.id }, data: { action: 'tampered' } });
      }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.$transaction(async (tx) => {
        const entry = await tx.auditLog.create({ data: { action: 'test.e2e', hash } });
        await tx.auditLog.delete({ where: { id: entry.id } });
      }),
    ).rejects.toThrow(/append-only/);
  });
});
