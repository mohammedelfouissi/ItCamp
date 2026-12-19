import { afterAll, beforeAll, describe, expect, it } from 'vitest';
/**
 * Tests e2e de sécurité de la Phase 2 (identité, sessions, RBAC, MFA), contre PostgreSQL, Redis
 * et Mailpit réels. Les emails sont lus via l'API de Mailpit (aucun envoi externe).
 */
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { Client, PASSWORD, email, latestMail, tokenIn, type Response } from './support';
import { configureApp } from '../src/setup';

describe('Identité et sécurité (e2e, Phase 2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const client = () => new Client(app);

  async function registerAndVerify(address: string): Promise<void> {
    const c = client();
    await c
      .post('/api/v1/auth/register', {
        email: address,
        password: PASSWORD,
        displayName: 'Test E2E',
      })
      .then((r) => expect(r.status).toBe(202));
    const token = tokenIn(await latestMail(address));
    await c.post('/api/v1/auth/verify-email', { token }).then((r) => expect(r.status).toBe(200));
  }

  async function login(address: string, password = PASSWORD): Promise<Client> {
    const c = client();
    const res = await c.post('/api/v1/auth/login', { email: address, password });
    expect(res.status).toBe(200);
    return c;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('refuse un accès non authentifié (deny by default) avec un problem+json', async () => {
    const res = await client().get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('inscription : réponse identique pour une adresse libre ou déjà utilisée (anti-énumération)', async () => {
    const address = email('enum');
    const first = await client().post('/api/v1/auth/register', {
      email: address,
      password: PASSWORD,
      displayName: 'Enum',
    });
    const second = await client().post('/api/v1/auth/register', {
      email: address,
      password: PASSWORD,
      displayName: 'Enum',
    });
    expect(first.status).toBe(202);
    expect(second.status).toBe(202);
    expect(second.body).toEqual(first.body);
    // Le titulaire réel est prévenu par email au lieu d'une erreur visible.
    const text = await latestMail(address, 2);
    expect(text).not.toMatch(/token=/);
  });

  it('refuse un mot de passe faible et toute propriété non prévue (mass assignment)', async () => {
    const weak = await client().post('/api/v1/auth/register', {
      email: email('weak'),
      password: 'court',
      displayName: 'Weak',
    });
    expect(weak.status).toBe(400);

    const massAssign = await client().post('/api/v1/auth/register', {
      email: email('mass'),
      password: PASSWORD,
      displayName: 'Mass',
      roles: ['super_admin'],
    });
    expect(massAssign.status).toBe(400);
  });

  it('exige la vérification de l email et des jetons à usage unique', async () => {
    const address = email('verify');
    const c = client();
    await c.post('/api/v1/auth/register', {
      email: address,
      password: PASSWORD,
      displayName: 'Verify',
    });
    const token = tokenIn(await latestMail(address));

    const early = await c.post('/api/v1/auth/login', { email: address, password: PASSWORD });
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('email_not_verified');

    expect((await c.post('/api/v1/auth/verify-email', { token })).status).toBe(200);
    const reused = await c.post('/api/v1/auth/verify-email', { token });
    expect(reused.status).toBe(400);
    expect(reused.body.code).toBe('invalid_token');
  });

  it('connexion : message identique pour compte inconnu et mauvais mot de passe', async () => {
    const address = email('creds');
    await registerAndVerify(address);
    const wrong = await client().post('/api/v1/auth/login', {
      email: address,
      password: `${PASSWORD}-faux`,
    });
    const unknown = await client().post('/api/v1/auth/login', {
      email: email('nobody'),
      password: PASSWORD,
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.detail).toBe(unknown.body.detail);
  });

  it('session : cookies HttpOnly/SameSite, rôle learner, refus de l espace admin', async () => {
    const address = email('learner');
    await registerAndVerify(address);
    const c = client();
    const res = await c.post('/api/v1/auth/login', { email: address, password: PASSWORD });
    const setCookie = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(setCookie).toMatch(/itc_sid=[^;]+;.*HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);

    const me = await c.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.roles).toEqual(['learner']);
    expect(me.body).not.toHaveProperty('passwordHash');

    expect((await c.get('/api/v1/admin/users')).status).toBe(403);
    expect((await c.get('/api/v1/admin/audit-logs')).status).toBe(403);
  });

  it('CSRF : jeton absent, jeton faux ou origine étrangère sont refusés', async () => {
    const address = email('csrf');
    await registerAndVerify(address);
    const c = await login(address);

    const missing = await c.post('/api/v1/auth/logout', undefined, { csrf: null });
    expect(missing.status).toBe(403);
    expect(missing.body.code).toBe('csrf_token');

    const forged = await c.post('/api/v1/auth/logout', undefined, { csrf: 'a'.repeat(43) });
    expect(forged.status).toBe(403);

    const foreign = await c.post('/api/v1/auth/logout', undefined, {
      origin: 'https://evil.example',
    });
    expect(foreign.status).toBe(403);
    expect(foreign.body.code).toBe('csrf_origin');

    // Toujours connecté : aucune des tentatives n'a abouti.
    expect((await c.get('/api/v1/auth/me')).status).toBe(200);
    expect((await c.post('/api/v1/auth/logout')).status).toBe(204);
    expect((await c.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('IDOR : impossible de révoquer la session d un autre utilisateur', async () => {
    const alice = email('alice');
    const bob = email('bob');
    await registerAndVerify(alice);
    await registerAndVerify(bob);
    const a = await login(alice);
    const b = await login(bob);

    const sessions = await a.get('/api/v1/auth/sessions');
    const current = (sessions.body.items ?? []).find((s) => s.current);
    expect(current).toBeDefined();

    const attempt = await b.delete(`/api/v1/auth/sessions/${current?.id}`);
    expect(attempt.status).toBe(404);
    expect((await a.get('/api/v1/auth/me')).status).toBe(200);

    // Révocation de toutes les sessions par le titulaire, session courante incluse.
    const revokeAll = await a.post('/api/v1/auth/sessions/revoke-all', { includeCurrent: true });
    expect(revokeAll.status).toBe(200);
    expect((await a.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('limite les tentatives de connexion par compte (429 + Retry-After)', async () => {
    const target = email('bruteforce');
    const statuses: number[] = [];
    let last: Response | undefined;
    for (let i = 0; i < 6; i++) {
      last = await client().post('/api/v1/auth/login', {
        email: target,
        password: `Essai-numero-${i}-xyz`,
      });
      statuses.push(last.status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    expect(Number(last?.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('réinitialisation du mot de passe : jeton unique, sessions révoquées', async () => {
    const address = email('reset');
    await registerAndVerify(address);
    const session = await login(address);

    const forgot = await client().post('/api/v1/auth/password/forgot', { email: address });
    expect(forgot.status).toBe(202);
    const unknown = await client().post('/api/v1/auth/password/forgot', { email: email('ghost') });
    expect(unknown.body).toEqual(forgot.body);

    const text = await latestMail(address, 2);
    const token = tokenIn(text);
    const newPassword = 'Nouveau-mot-de-passe-2026!';
    expect(
      (await client().post('/api/v1/auth/password/reset', { token, newPassword })).status,
    ).toBe(204);
    expect(
      (await client().post('/api/v1/auth/password/reset', { token, newPassword })).status,
    ).toBe(400);

    expect((await session.get('/api/v1/auth/me')).status).toBe(401);
    expect(
      (await client().post('/api/v1/auth/login', { email: address, password: PASSWORD })).status,
    ).toBe(401);
    await login(address, newPassword);
  });

  it('MFA TOTP : activation, rejeu refusé, codes de récupération à usage unique', async () => {
    const address = email('mfa');
    await registerAndVerify(address);
    const c = await login(address);

    const setup = await c.post('/api/v1/auth/mfa/setup');
    expect(setup.status).toBe(200);
    const secret = setup.body.secret ?? '';
    const code = await generate({ secret });

    expect((await c.post('/api/v1/auth/mfa/enable', { code: '000000' })).status).toBe(400);
    const enabled = await c.post('/api/v1/auth/mfa/enable', { code });
    expect(enabled.status).toBe(200);
    const recoveryCodes = enabled.body.recoveryCodes ?? [];
    expect(recoveryCodes).toHaveLength(10);
    expect((await c.get('/api/v1/auth/me')).body.mfaEnabled).toBe(true);

    // Nouvelle connexion : second facteur requis avant tout accès.
    const d = client();
    const res = await d.post('/api/v1/auth/login', { email: address, password: PASSWORD });
    expect(res.body).toEqual({ mfaRequired: true });
    const pending = await d.get('/api/v1/auth/me');
    expect(pending.status).toBe(401);
    expect(pending.body.code).toBe('mfa_required');

    // Le code déjà utilisé pour l'activation ne peut pas être rejoué.
    expect((await d.post('/api/v1/auth/mfa/verify', { code })).status).toBe(401);

    const before = d.sessionCookie;
    const recovery = recoveryCodes[0] ?? '';
    expect((await d.post('/api/v1/auth/mfa/verify', { recoveryCode: recovery })).status).toBe(200);
    expect(d.sessionCookie).not.toBe(before); // rotation de session après élévation
    expect((await d.get('/api/v1/auth/me')).status).toBe(200);

    const e = client();
    await e.post('/api/v1/auth/login', { email: address, password: PASSWORD });
    expect((await e.post('/api/v1/auth/mfa/verify', { recoveryCode: recovery })).status).toBe(401);
  });

  it('administration : MFA exigée pour les rôles privilégiés, escalade de rôle refusée', async () => {
    const adminEmail = email('admin');
    const learnerEmail = email('promoted');
    await registerAndVerify(adminEmail);
    await registerAndVerify(learnerEmail);
    // Attribution initiale directe en base, comme le fera le script d'amorçage (aucun compte par défaut).
    const [adminUser, learnerUser, adminRole] = await Promise.all([
      prisma.client.user.findUniqueOrThrow({ where: { email: adminEmail } }),
      prisma.client.user.findUniqueOrThrow({ where: { email: learnerEmail } }),
      prisma.client.role.findUniqueOrThrow({ where: { key: 'admin' } }),
    ]);
    await prisma.client.userRole.create({ data: { userId: adminUser.id, roleId: adminRole.id } });

    const c = await login(adminEmail);
    const blocked = await c.get('/api/v1/admin/users');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('mfa_enrollment_required');

    const setup = await c.post('/api/v1/auth/mfa/setup');
    const code = await generate({ secret: setup.body.secret ?? '' });
    expect((await c.post('/api/v1/auth/mfa/enable', { code })).status).toBe(200);

    const users = await c.get('/api/v1/admin/users?limit=5');
    expect(users.status).toBe(200);
    expect(users.body.items?.[0]).not.toHaveProperty('passwordHash');

    // Un admin peut attribuer un rôle de base, mais pas un rôle administratif ni se modifier lui-même.
    const grant = await c.post(`/api/v1/admin/users/${learnerUser.id}/roles`, {
      role: 'instructor',
    });
    expect(grant.status).toBe(204);
    const escalate = await c.post(`/api/v1/admin/users/${learnerUser.id}/roles`, {
      role: 'super_admin',
    });
    expect(escalate.status).toBe(403);
    const self = await c.post(`/api/v1/admin/users/${adminUser.id}/roles`, { role: 'editor' });
    expect(self.status).toBe(403);

    const promoted = await login(learnerEmail);
    expect((await promoted.get('/api/v1/auth/me')).body.roles).toEqual(['instructor', 'learner']);

    // Suspension : sessions fermées aussitôt, connexion refusée, puis retour à la normale.
    const victimEmail = email('suspendu');
    await registerAndVerify(victimEmail);
    const victim = await login(victimEmail);
    const target = await prisma.client.user.findUniqueOrThrow({ where: { email: victimEmail } });
    const setStatus = (id: string, status: string) =>
      c.post(`/api/v1/admin/users/${id}/status`, { status });
    expect((await setStatus(adminUser.id, 'SUSPENDED')).status).toBe(403);
    expect(
      (await victim.post(`/api/v1/admin/users/${target.id}/status`, { status: 'ACTIVE' })).status,
    ).toBe(403);
    expect((await setStatus(target.id, 'ACTIVE')).body.code).toBe('invalid_status_change');
    expect((await setStatus(target.id, 'SUSPENDED')).status).toBe(204);
    expect((await victim.get('/api/v1/auth/me')).status).toBe(401);
    const refused = await client().post('/api/v1/auth/login', {
      email: victimEmail,
      password: PASSWORD,
    });
    expect(refused.status).toBe(401);
    expect((await setStatus(target.id, 'ACTIVE')).status).toBe(204);
    await login(victimEmail);
    // Un autre administrateur ne peut être suspendu que par un super administrateur.
    await prisma.client.userRole.create({ data: { userId: target.id, roleId: adminRole.id } });
    expect((await setStatus(target.id, 'SUSPENDED')).status).toBe(403);

    const chain = await c.get('/api/v1/admin/audit-logs/verify');
    expect(chain.status).toBe(200);
    expect(chain.body.valid).toBe(true);
  });
});
