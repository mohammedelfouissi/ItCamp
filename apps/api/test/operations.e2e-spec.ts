/**
 * Phase 8 : deux instances de l'API partagent sessions et limites (NFR-11), métriques sans donnée personnelle,
 * droits du compte PostgreSQL de l'application.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { registry, startMetricsServer } from '../src/observability/metrics';
import { createPrismaClient } from '@itcamp/database';
import { Client, createE2eApp, email, login, registerAndVerify } from './support';

const APP_PASSWORD = process.env.APP_DATABASE_PASSWORD;

describe('Exploitation (e2e, Phase 8)', () => {
  let a: NestExpressApplication;
  let b: NestExpressApplication;

  beforeAll(async () => {
    a = await createE2eApp();
    b = await createE2eApp();
  });

  afterAll(async () => {
    await a?.close();
    await b?.close();
  });

  it('une session ouverte sur une instance vaut sur l’autre, et sa fermeture aussi', async () => {
    const address = email('multi');
    await registerAndVerify(a, address);
    const onA = await login(a, address);
    const onB = onA.on(b);
    expect((await onB.get('/api/v1/auth/me')).status).toBe(200);
    expect((await onB.post('/api/v1/auth/logout')).status).toBeLessThan(300);
    expect((await onA.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('la limite de connexion par compte est commune aux instances', async () => {
    const address = email('limite');
    await registerAndVerify(a, address);
    const attempt = (app: NestExpressApplication) =>
      new Client(app).post('/api/v1/auth/login', { email: address, password: 'mauvais-mot-2026' });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await attempt(i % 2 ? a : b)).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it('métriques : routes déclarées seulement, aucune URL réelle ni identifiant', async () => {
    await new Client(a).get('/api/v1/catalog/courses/cours-secret-zanzibar');
    await new Client(a).get('/chemin-inconnu-zanzibar');
    const text = await registry.metrics();
    expect(text).toMatch(/itcamp_http_request_duration_seconds_count\{[^}]*route="[^"]*:slug"/);
    expect(text).toContain('route="unmatched"');
    expect(text).not.toContain('zanzibar');
    // Jamais servies par l'API publique.
    expect((await new Client(a).get('/metrics')).status).toBe(404);
  });

  it('le serveur de métriques ne répond que sur /metrics, et n’existe pas sans port', async () => {
    expect(startMetricsServer(undefined)).toBeUndefined();
    const server = startMetricsServer(0);
    if (!server) throw new Error('serveur attendu');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    expect((await fetch(`${base}/metrics`)).status).toBe(200);
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/metrics`, { method: 'POST' })).status).toBe(404);
    server.close();
  });

  it.skipIf(!APP_PASSWORD)(
    'le compte SQL de l’application ne peut ni changer le schéma ni toucher à l’audit',
    async () => {
      const db = createPrismaClient({ connectionString: process.env.DATABASE_URL ?? '' });
      const denied = (sql: string) =>
        expect(db.$executeRawUnsafe(sql), sql).rejects.toThrow(/42501|permission|must be owner/i);
      try {
        await db.$queryRaw`SELECT count(*) FROM audit_logs`;
        await denied('CREATE TABLE intrus (id int)');
        await denied('ALTER TABLE users ADD COLUMN intrus int');
        await denied('DROP TABLE users');
        await denied('TRUNCATE users');
        await denied("UPDATE audit_logs SET action = 'x' WHERE false");
        await denied('DELETE FROM audit_logs WHERE false');
        await denied('ALTER TABLE audit_logs DISABLE TRIGGER ALL');
        await denied('SELECT * FROM _prisma_migrations');
        await denied('CREATE ROLE intrus');
      } finally {
        await db.$disconnect();
      }
    },
  );
});
