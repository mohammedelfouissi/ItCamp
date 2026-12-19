import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/database/prisma.service';
import { type Client, createE2eApp, email, login, registerAndVerify, RUN } from './support';

/** Administration : rôles sensibles, réauthentification, journal d'audit, catalogue. */
describe('administration (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let root: { id: string; client: Client };
  let admin: { id: string; client: Client };
  let target: { id: string; client: Client };

  async function account(name: string, role?: 'admin' | 'super_admin') {
    const address = email(name);
    await registerAndVerify(app, address);
    const { id } = await prisma.client.user.findUniqueOrThrow({ where: { email: address } });
    if (role) {
      const { id: roleId } = await prisma.client.role.findUniqueOrThrow({ where: { key: role } });
      await prisma.client.userRole.create({ data: { userId: id, roleId } });
    }
    const client = await login(app, address);
    if (role) {
      const setup = await client.post('/api/v1/auth/mfa/setup');
      const code = await generate({ secret: String(setup.body.secret) });
      expect((await client.post('/api/v1/auth/mfa/enable', { code })).status).toBe(200);
    }
    return { id, client };
  }

  const rolesOf = async (userId: string) =>
    (await prisma.client.userRole.findMany({ where: { userId }, select: { role: true } })).map(
      (r) => r.role.key,
    );

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    [root, admin, target] = await Promise.all([
      account('root-adm', 'super_admin'),
      account('simple-adm', 'admin'),
      account('cible-adm'),
    ]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('seul un super administrateur récemment authentifié nomme et retire un administrateur', async () => {
    const roles = `/api/v1/admin/users/${target.id}/roles`;
    expect((await target.client.post(roles, { role: 'admin' })).status).toBe(403);
    expect((await admin.client.post(roles, { role: 'admin' })).status).toBe(403);
    expect((await admin.client.delete(`${roles}/admin`)).status).toBe(403);
    expect((await root.client.post(roles, { role: 'admin' })).status).toBe(204);
    expect(await rolesOf(target.id)).toContain('admin');

    // Authentification trop ancienne : mot de passe redemandé, rien n'est modifié.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 15 * 60_000);
    const stale = await root.client.delete(`${roles}/admin`);
    clock.mockRestore();
    expect(stale.status).toBe(403);
    expect(stale.body.code).toBe('reauthentication_required');
    expect(await rolesOf(target.id)).toContain('admin');

    expect((await root.client.delete(`${roles}/admin`)).status).toBe(204);
    expect(await rolesOf(target.id)).not.toContain('admin');
    expect((await root.client.delete(`${roles}/admin`)).status).toBe(404);
  });

  it('refuse un rôle inconnu, un compte inexistant et la modification de ses propres rôles', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    expect(
      (await root.client.post(`/api/v1/admin/users/${target.id}/roles`, { role: 'dieu' })).status,
    ).toBe(400);
    expect(
      (await root.client.post(`/api/v1/admin/users/${unknown}/roles`, { role: 'editor' })).status,
    ).toBe(404);
    const self = await root.client.delete(`/api/v1/admin/users/${root.id}/roles/super_admin`);
    expect(self.status).toBe(403);
    expect(self.body.code).toBe('self_role_change');
  });

  it("le journal d'audit se lit par pages, sans doublon, et nomme l'auteur de chaque action", async () => {
    const first = await root.client.get('/api/v1/admin/audit-logs?limit=3');
    expect(first.status).toBe(200);
    const second = await root.client.get(
      `/api/v1/admin/audit-logs?limit=3&cursor=${String(first.body.nextCursor)}`,
    );
    const ids = [...(first.body.items ?? []), ...(second.body.items ?? [])].map((i) => i.id);
    expect(new Set(ids).size).toBe(6);
    const granted = await prisma.client.auditLog.findFirst({
      where: { action: 'role.assigned', targetId: target.id },
    });
    expect(granted?.actorId).toBe(root.id);
    expect((await target.client.get('/api/v1/admin/audit-logs')).status).toBe(403);
  });

  it('catalogue : création, renommage, doublon refusé, cycle refusé, suppression', async () => {
    const c = admin.client;
    const slug = (name: string) => `${name}-${RUN}`;
    for (const kind of ['domains', 'categories', 'tags']) {
      const url = `/api/v1/admin/${kind}`;
      const item = { name: `Essai ${kind}`, slug: slug(kind) };
      expect((await target.client.post(url, item)).status).toBe(403);
      const created = await c.post(url, item);
      expect(created.status).toBe(201);
      expect((await c.post(url, item)).status).toBe(409);
      const id = String(created.body.id);
      expect((await c.patch(`${url}/${id}`, { name: 'Renommé' })).status).toBeLessThan(300);

      if (kind === 'domains') {
        const child = await c.post(url, { name: 'Enfant', slug: slug('enfant'), parentId: id });
        const childId = String(child.body.id);
        expect((await c.patch(`${url}/${id}`, { parentId: childId })).status).toBe(400);
        expect((await c.delete(`${url}/${childId}`)).status).toBeLessThan(300);
      }
      expect((await c.delete(`${url}/${id}`)).status).toBeLessThan(300);
      expect((await c.delete(`${url}/${id}`)).status).toBe(404);
    }
  });
});
