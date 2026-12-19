/**
 * Tests e2e de la Phase 3 (catalogue, édition, relecture, publication) contre PostgreSQL, Redis et
 * Mailpit réels. Couvre les contrôles d'accès horizontaux (IDOR) et verticaux, la validation des blocs,
 * la détection de conflits et l'isolement entre copie de travail et version publiée.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { PrismaService } from '../src/database/prisma.service';
import { Client, RUN, createE2eApp, email, login, registerAndVerify } from './support';

describe('Catalogue et contenus (e2e, Phase 3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let owner: Client;
  let otherInstructor: Client;
  let editor: Client;
  let admin: Client;
  let learner: Client;
  let courseId = '';
  let lessonId = '';
  let moduleId = '';
  const slug = `python-${RUN}`;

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
      // Rôle privilégié : MFA obligatoire avant toute action.
      const setup = await c.post('/api/v1/auth/mfa/setup');
      const code = await generate({ secret: String(setup.body.secret) });
      expect((await c.post('/api/v1/auth/mfa/enable', { code })).status).toBe(200);
    }
    return c;
  }

  const lessonVersion = async (c: Client) =>
    Number((await c.get(`/api/v1/authoring/lessons/${lessonId}`)).body.version);
  const courseVersion = async (c: Client) =>
    Number((await c.get(`/api/v1/authoring/courses/${courseId}`)).body.version);
  const transition = (c: Client, to: string, extra: object = {}) =>
    c.post(`/api/v1/authoring/courses/${courseId}/transitions`, { to, ...extra });

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    [owner, otherInstructor, editor, admin, learner] = await Promise.all([
      account('owner', ['instructor']),
      account('instructor2', ['instructor']),
      account('editor', ['editor']),
      account('cadmin', ['admin']),
      account('reader', []),
    ]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('refuse la création de cours sans permission et sans session', async () => {
    expect((await learner.post('/api/v1/authoring/courses', { title: 'Interdit' })).status).toBe(
      403,
    );
    expect((await new Client(app).get('/api/v1/authoring/courses')).status).toBe(401);
  });

  it('un formateur crée un cours, un module et une leçon', async () => {
    const created = await owner.post('/api/v1/authoring/courses', { title: 'Python', slug });
    expect(created.status).toBe(201);
    courseId = String(created.body.id);
    const dup = await otherInstructor.post('/api/v1/authoring/courses', { title: 'Copie', slug });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('slug_taken');

    const mod = await owner.post(`/api/v1/authoring/courses/${courseId}/modules`, {
      title: 'Bases',
    });
    expect(mod.status).toBe(201);
    moduleId = String(mod.body.id);
    const lesson = await owner.post(`/api/v1/authoring/modules/${moduleId}/lessons`, {
      title: 'Variables et types',
    });
    expect(lesson.status).toBe(201);
    expect(lesson.body.slug).toBe('variables-et-types');
    lessonId = String(lesson.body.id);
  });

  it('valide les blocs : HTML, type inconnu et lien javascript: refusés', async () => {
    const version = await lessonVersion(owner);
    for (const content of [
      [{ id: 'a', type: 'rawHtml', html: '<script>alert(1)</script>' }],
      [{ id: 'a', type: 'paragraph', text: 'x', html: '<b>x</b>' }],
      [{ id: 'a', type: 'linkCard', url: 'javascript:alert(1)', title: 'x' }],
    ]) {
      const res = await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
        expectedVersion: version,
        content,
      });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('invalid_content');
    }
  });

  it('enregistre avec verrou optimiste et refuse une version périmée (409)', async () => {
    const version = await lessonVersion(owner);
    const content = [
      { id: 'h', type: 'heading', level: 2, text: 'Les variables' },
      { id: 'p', type: 'paragraph', text: 'Une variable **nomme** une valeur.' },
      { id: 'c', type: 'code', language: 'python', code: 'age = 20' },
    ];
    const saved = await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: version,
      content,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.version).toBe(version + 1);

    const stale = await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: version,
      content: [],
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('version_conflict');
  });

  it('un autre formateur ne voit ni ne modifie le cours (IDOR : 404)', async () => {
    expect((await otherInstructor.get(`/api/v1/authoring/courses/${courseId}`)).status).toBe(404);
    expect((await otherInstructor.get(`/api/v1/authoring/lessons/${lessonId}`)).status).toBe(404);
    const write = await otherInstructor.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: 1,
      content: [],
    });
    expect(write.status).toBe(404);
    expect((await transition(otherInstructor, 'IN_REVIEW')).status).toBe(404);
    const list = await otherInstructor.get('/api/v1/authoring/courses?scope=all');
    expect((list.body.items as { id: string }[]).some((c) => c.id === courseId)).toBe(false);
  });

  it('réordonne la structure seulement si elle correspond exactement au cours', async () => {
    const version = await courseVersion(owner);
    const bad = await owner.put(`/api/v1/authoring/courses/${courseId}/structure`, {
      expectedVersion: version,
      modules: [{ id: moduleId, lessonIds: [] }],
    });
    expect(bad.status).toBe(400);
    const second = await owner.post(`/api/v1/authoring/courses/${courseId}/modules`, {
      title: 'Avancé',
    });
    const ok = await owner.put(`/api/v1/authoring/courses/${courseId}/structure`, {
      expectedVersion: await courseVersion(owner),
      modules: [
        { id: String(second.body.id), lessonIds: [lessonId] },
        { id: moduleId, lessonIds: [] },
      ],
    });
    expect(ok.status).toBe(200);
    const detail = await owner.get(`/api/v1/authoring/courses/${courseId}`);
    const modules = detail.body.modules as { id: string; lessons: { id: string }[] }[];
    expect(modules[0]?.lessons[0]?.id).toBe(lessonId);
  });

  it('relecture à quatre yeux : soumission, verrouillage, approbation par un tiers, publication', async () => {
    expect((await transition(owner, 'PUBLISHED')).status).toBe(403);
    expect((await transition(owner, 'IN_REVIEW')).status).toBe(201);

    const locked = await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: await lessonVersion(owner),
      title: 'Modifié pendant la relecture',
    });
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe('course_locked');

    expect((await transition(owner, 'APPROVED')).status).toBe(403);
    expect((await transition(editor, 'APPROVED', { comment: 'Clair.' })).status).toBe(201);
    expect((await transition(editor, 'PUBLISHED')).status).toBe(403);

    // Visibilité publique (métadonnée) : modifiable seulement en brouillon, donc avant publication ici
    // par le publieur via un retour en brouillon contrôlé.
    expect((await transition(admin, 'DRAFT')).status).toBe(201);
    const vis = await owner.patch(`/api/v1/authoring/courses/${courseId}`, {
      expectedVersion: await courseVersion(owner),
      visibility: 'PUBLIC',
      description: 'Apprendre Python pas à pas.',
    });
    expect(vis.status).toBe(200);
    expect((await transition(owner, 'IN_REVIEW')).status).toBe(201);
    expect((await transition(editor, 'APPROVED')).status).toBe(201);
    const published = await transition(admin, 'PUBLISHED');
    expect(published.status).toBe(201);
    expect(published.body.publication).toBe(1);
  });

  it('catalogue : sommaire public, contenu réservé aux comptes connectés', async () => {
    const anon = new Client(app);
    const list = await anon.get(
      `/api/v1/catalog/courses?q=${encodeURIComponent('python')}&limit=50`,
    );
    expect((list.body.items as unknown as { slug: string }[]).some((c) => c.slug === slug)).toBe(
      true,
    );

    const outline = await anon.get(`/api/v1/catalog/courses/${slug}`);
    expect(outline.status).toBe(200);
    expect(JSON.stringify(outline.body)).not.toContain('age = 20');

    expect(
      (await anon.get(`/api/v1/catalog/courses/${slug}/lessons/variables-et-types`)).status,
    ).toBe(401);
    const lesson = await learner.get(`/api/v1/catalog/courses/${slug}/lessons/variables-et-types`);
    expect(lesson.status).toBe(200);
    expect(JSON.stringify(lesson.body.content)).toContain('age = 20');
  });

  it('modifier un cours publié ne change pas la version en ligne avant republication', async () => {
    const res = await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: await lessonVersion(owner),
      content: [{ id: 'p', type: 'paragraph', text: 'Brouillon non relu' }],
    });
    expect(res.status).toBe(200);
    const detail = await owner.get(`/api/v1/authoring/courses/${courseId}`);
    expect(detail.body.status).toBe('DRAFT');
    const lesson = await learner.get(`/api/v1/catalog/courses/${slug}/lessons/variables-et-types`);
    expect(JSON.stringify(lesson.body.content)).not.toContain('Brouillon non relu');

    const slugChange = await owner.patch(`/api/v1/authoring/courses/${courseId}`, {
      expectedVersion: await courseVersion(owner),
      slug: `autre-${RUN}`,
    });
    expect(slugChange.status).toBe(409);
    expect(slugChange.body.code).toBe('slug_locked');
  });

  it('historique : liste des versions et restauration sans réécrire le passé', async () => {
    const versions = await owner.get(`/api/v1/authoring/lessons/${lessonId}/versions`);
    const items = versions.body.items as unknown as { version: number }[];
    expect(items.length).toBeGreaterThanOrEqual(2);
    const target = items[items.length - 1]!.version;
    const restored = await owner.post(
      `/api/v1/authoring/lessons/${lessonId}/versions/${target}/restore`,
      { expectedVersion: await lessonVersion(owner) },
    );
    expect(restored.status).toBe(201);
    const after = await owner.get(`/api/v1/authoring/lessons/${lessonId}/versions`);
    expect((after.body.items as unknown[]).length).toBe(items.length + 1);

    // Ajout seul, garanti par la base elle-même.
    await expect(
      prisma.client.contentVersion.updateMany({ where: { lessonId }, data: { title: 'falsifié' } }),
    ).rejects.toThrow();
  });

  it('programmation : un instantané futur n’est pas visible ; l’archivage retire le cours', async () => {
    expect((await transition(owner, 'IN_REVIEW')).status).toBe(201);
    expect((await transition(editor, 'APPROVED')).status).toBe(201);
    const past = await transition(admin, 'SCHEDULED', {
      publishAt: new Date(Date.now() - 1000).toISOString(),
    });
    expect(past.status).toBe(400);
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect((await transition(admin, 'SCHEDULED', { publishAt: future })).status).toBe(201);
    const lesson = await learner.get(`/api/v1/catalog/courses/${slug}/lessons/variables-et-types`);
    expect(JSON.stringify(lesson.body.content)).toContain('age = 20');

    expect((await transition(admin, 'APPROVED')).status).toBe(201);
    expect((await transition(admin, 'PUBLISHED')).status).toBe(201);
    expect((await transition(admin, 'ARCHIVED')).status).toBe(201);
    expect((await new Client(app).get(`/api/v1/catalog/courses/${slug}`)).status).toBe(404);
  });

  it.each([
    ['en avance', 5_000],
    ['en retard', -5_000],
  ])(
    'horloge de l’API %s sur celle de la base : un cours publié est visible aussitôt',
    async (_, gap) => {
      const name = `horloge-${gap < 0 ? 'retard' : 'avance'}-${RUN}`;
      const created = await owner.post('/api/v1/authoring/courses', { title: name, slug: name });
      const id = String(created.body.id);
      await owner.patch(`/api/v1/authoring/courses/${id}`, {
        visibility: 'PUBLIC',
        expectedVersion: 1,
      });
      const mod = await owner.post(`/api/v1/authoring/courses/${id}/modules`, { title: 'M' });
      await owner.post(`/api/v1/authoring/modules/${String(mod.body.id)}/lessons`, { title: 'L' });
      const go = (c: Client, to: string) =>
        c.post(`/api/v1/authoring/courses/${id}/transitions`, { to });
      expect((await go(owner, 'IN_REVIEW')).status).toBe(201);
      expect((await go(editor, 'APPROVED')).status).toBe(201);
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + gap });
      try {
        expect((await go(admin, 'PUBLISHED')).status).toBe(201);
        const visitor = new Client(app);
        expect((await visitor.get(`/api/v1/catalog/courses/${name}`)).status).toBe(200);
        const found = await visitor.get(`/api/v1/search?q=${name}`);
        expect(JSON.stringify(found.body.items)).toContain(name);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('taxonomie administrable : réservée à category:manage, slugs uniques, auditée', async () => {
    const category = { name: `Programmation ${RUN}`, slug: `programmation-${RUN}` };
    expect((await owner.post('/api/v1/admin/categories', category)).status).toBe(403);
    const created = await admin.post('/api/v1/admin/categories', category);
    expect(created.status).toBe(201);
    expect((await admin.post('/api/v1/admin/categories', category)).status).toBe(409);
    const taxonomy = await new Client(app).get('/api/v1/catalog/taxonomy');
    expect(
      (taxonomy.body.categories as { slug: string }[]).some((c) => c.slug === category.slug),
    ).toBe(true);
    const audit = await prisma.client.auditLog.findFirst({
      where: { action: 'category.created', targetId: String(created.body.id) },
    });
    expect(audit).not.toBeNull();

    const parent = await admin.post('/api/v1/admin/domains', { name: 'Dev', slug: `dev-${RUN}` });
    const child = await admin.post('/api/v1/admin/domains', {
      name: 'Web',
      slug: `web-${RUN}`,
      parentId: parent.body.id,
    });
    const cycle = await admin.patch(`/api/v1/admin/domains/${String(parent.body.id)}`, {
      parentId: child.body.id,
    });
    expect(cycle.status).toBe(400);
  });
});
