/**
 * Tests e2e de la Phase 5 (expérience apprenant) contre PostgreSQL, Redis et Mailpit réels : visibilités
 * RESTRICTED/PRIVATE, inscription, progression, tableau de bord, notes privées et export, favoris et collections,
 * roadmaps sans cycle, recherche plein texte filtrée par permissions. Les cours sont publiés par le vrai
 * workflow (formateur → relecteur → publieur avec MFA), ce qui teste aussi l'indexation de la recherche.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { PrismaService } from '../src/database/prisma.service';
import { Client, RUN, createE2eApp, email, login, registerAndVerify } from './support';

interface Published {
  id: string;
  slug: string;
  lessons: string[];
}

describe('Apprentissage (e2e, Phase 5)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let owner: Client;
  let editor: Client;
  let admin: Client;
  let alice: Client;
  let bob: Client;
  let anon: Client;
  let open: Published;
  let restricted: Published;
  let hidden: Published;
  const word = `zorglub${RUN.replace(/[^a-z]/g, '')}`;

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

  /** Publie un cours complet par le workflow réel et renvoie ses slugs. */
  async function publish(
    name: string,
    visibility: string,
    lessons: { title: string; text: string }[],
  ): Promise<Published> {
    const slug = `${name}-${RUN}`;
    const created = await owner.post('/api/v1/authoring/courses', {
      title: `Cours ${name} ${RUN}`,
      slug,
    });
    expect(created.status).toBe(201);
    const id = String(created.body.id);
    const course = await owner.get(`/api/v1/authoring/courses/${id}`);
    expect(
      (
        await owner.patch(`/api/v1/authoring/courses/${id}`, {
          expectedVersion: Number(course.body.version),
          visibility,
          description: `Description du cours ${name}.`,
        })
      ).status,
    ).toBe(200);
    const mod = await owner.post(`/api/v1/authoring/courses/${id}/modules`, { title: 'Module' });
    const slugs: string[] = [];
    for (const lesson of lessons) {
      const l = await owner.post(`/api/v1/authoring/modules/${String(mod.body.id)}/lessons`, {
        title: lesson.title,
      });
      expect(l.status).toBe(201);
      slugs.push(String(l.body.slug));
      const current = await owner.get(`/api/v1/authoring/lessons/${String(l.body.id)}`);
      const saved = await owner.patch(`/api/v1/authoring/lessons/${String(l.body.id)}`, {
        expectedVersion: Number(current.body.version),
        content: [{ id: 'p1', type: 'paragraph', text: lesson.text }],
      });
      expect(saved.status).toBe(200);
    }
    const go = (c: Client, to: string) =>
      c.post(`/api/v1/authoring/courses/${id}/transitions`, { to });
    expect((await go(owner, 'IN_REVIEW')).status).toBe(201);
    expect((await go(editor, 'APPROVED')).status).toBe(201);
    expect((await go(admin, 'PUBLISHED')).status).toBe(201);
    return { id, slug, lessons: slugs };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    anon = new Client(app);
    [owner, editor, admin, alice, bob] = await Promise.all([
      account('lowner', ['instructor']),
      account('leditor', ['editor']),
      account('ladmin', ['admin']),
      account('alice', []),
      account('bob', []),
    ]);
    open = await publish('ouvert', 'PUBLIC', [
      { title: 'Introduction', text: `Les listes Python et le mot ${word}.` },
      { title: 'Boucles', text: 'Une boucle for parcourt une liste.' },
    ]);
    restricted = await publish('restreint', 'RESTRICTED', [
      { title: 'Secret', text: `Contenu réservé ${word} aux inscrits.` },
    ]);
    hidden = await publish('prive', 'PRIVATE', [{ title: 'Interne', text: 'Contenu privé.' }]);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  it('visibilités : RESTRICTED listé sans contenu, PRIVATE invisible sans inscription', async () => {
    const list = await anon.get(`/api/v1/catalog/courses?q=${RUN}&limit=50`);
    const slugs = (list.body.items as unknown as { slug: string }[]).map((c) => c.slug);
    expect(slugs).toContain(open.slug);
    expect(slugs).toContain(restricted.slug);
    expect(slugs).not.toContain(hidden.slug);

    expect((await anon.get(`/api/v1/catalog/courses/${restricted.slug}`)).status).toBe(200);
    expect((await anon.get(`/api/v1/catalog/courses/${hidden.slug}`)).status).toBe(404);
    expect((await alice.get(`/api/v1/catalog/courses/${hidden.slug}`)).status).toBe(404);

    const blocked = await alice.get(
      `/api/v1/catalog/courses/${restricted.slug}/lessons/${String(restricted.lessons[0])}`,
    );
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('enrollment_required');
    const self = await alice.post('/api/v1/learning/enrollments', { courseSlug: restricted.slug });
    expect(self.status).toBe(403);
    expect(self.body.code).toBe('enrollment_closed');
  });

  it('accès accordé : seulement par l’équipe du cours, tracé, révocable', async () => {
    const aliceEmail = email('alice');
    expect(
      (await bob.post(`/api/v1/authoring/courses/${hidden.id}/enrollments`, { email: aliceEmail }))
        .status,
    ).toBe(404);
    const granted = await owner.post(`/api/v1/authoring/courses/${hidden.id}/enrollments`, {
      email: aliceEmail,
    });
    expect(granted.status).toBe(201);
    const audit = await prisma.client.auditLog.findFirst({
      where: { action: 'enrollment.granted', targetId: String(granted.body.id) },
    });
    expect(audit).not.toBeNull();

    expect((await alice.get(`/api/v1/catalog/courses/${hidden.slug}`)).status).toBe(200);
    expect(
      (
        await alice.get(
          `/api/v1/catalog/courses/${hidden.slug}/lessons/${String(hidden.lessons[0])}`,
        )
      ).status,
    ).toBe(200);
    expect((await bob.get(`/api/v1/catalog/courses/${hidden.slug}`)).status).toBe(404);

    const list = await owner.get(`/api/v1/authoring/courses/${hidden.id}/enrollments`);
    expect((list.body.items as unknown as { email: string }[]).map((i) => i.email)).toContain(
      aliceEmail,
    );
    expect(
      (
        await owner.send(
          'delete',
          `/api/v1/authoring/courses/${hidden.id}/enrollments/${String(granted.body.id)}`,
        )
      ).status,
    ).toBe(204);
    expect((await alice.get(`/api/v1/catalog/courses/${hidden.slug}`)).status).toBe(404);
  });

  it('inscription, progression, achèvement et tableau de bord « Reprendre »', async () => {
    const [first, second] = open.lessons as [string, string];
    const before = await alice.put(
      `/api/v1/learning/courses/${open.slug}/lessons/${first}/progress`,
      {
        readPercent: 50,
      },
    );
    expect(before.status).toBe(409);
    expect(before.body.code).toBe('not_enrolled');

    const enrolled = await alice.post('/api/v1/learning/enrollments', { courseSlug: open.slug });
    expect(enrolled.status).toBe(201);
    expect(enrolled.body).toMatchObject({ enrolled: true, status: 'ACTIVE', percent: 0 });

    const p1 = await alice.put(`/api/v1/learning/courses/${open.slug}/lessons/${first}/progress`, {
      readPercent: 60,
      videoSeconds: 42,
    });
    expect(p1.status).toBe(200);
    // La part lue ne recule jamais ; la position vidéo suit la dernière valeur.
    const p2 = await alice.put(`/api/v1/learning/courses/${open.slug}/lessons/${first}/progress`, {
      readPercent: 20,
      completed: true,
    });
    expect(p2.body).toMatchObject({ percent: 50, resume: { slug: second } });
    expect((p2.body.lessons as Record<string, unknown>)[first]).toMatchObject({
      status: 'COMPLETED',
      readPercent: 60,
      videoSeconds: 42,
    });
    expect(
      (await alice.put(`/api/v1/learning/courses/${open.slug}/lessons/inconnue/progress`, {}))
        .status,
    ).toBe(404);

    const done = await alice.put(
      `/api/v1/learning/courses/${open.slug}/lessons/${second}/progress`,
      {
        completed: true,
      },
    );
    expect(done.body).toMatchObject({ status: 'COMPLETED', percent: 100, resume: null });

    const dashboard = await alice.get('/api/v1/learning/dashboard');
    const item = (
      dashboard.body.items as unknown as { course: { slug: string }; percent: number }[]
    ).find((i) => i.course.slug === open.slug);
    expect(item?.percent).toBe(100);
    expect((await bob.get('/api/v1/learning/dashboard')).body.items).toEqual([]);

    // Remettre une leçon « en cours » rouvre le cours.
    const reopened = await alice.put(
      `/api/v1/learning/courses/${open.slug}/lessons/${second}/progress`,
      { completed: false },
    );
    expect(reopened.body).toMatchObject({ status: 'ACTIVE', percent: 50 });
    expect((await alice.send('delete', `/api/v1/learning/enrollments/${open.slug}`)).status).toBe(
      204,
    );
    expect((await alice.get(`/api/v1/learning/courses/${open.slug}/progress`)).body.enrolled).toBe(
      false,
    );
    // Réinscription : la progression est retrouvée.
    const again = await alice.post('/api/v1/learning/enrollments', { courseSlug: open.slug });
    expect(again.body.percent).toBe(50);
  });

  it('notes privées : ancrage validé, isolement entre utilisateurs, recherche et export', async () => {
    const first = String(open.lessons[0]);
    const note = await alice.post('/api/v1/learning/notes', {
      courseSlug: open.slug,
      lessonSlug: first,
      blockId: 'p1',
      videoSeconds: 65,
      body: 'Revoir les **listes** demain',
    });
    expect(note.status).toBe(201);
    const id = String(note.body.id);
    for (const bad of [
      { courseSlug: open.slug, lessonSlug: first, blockId: 'inconnu', body: 'x' },
      { courseSlug: open.slug, videoSeconds: 3, body: 'x' },
    ]) {
      const res = await alice.post('/api/v1/learning/notes', bad);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('invalid_anchor');
    }
    expect(
      (await alice.post('/api/v1/learning/notes', { courseSlug: restricted.slug, body: 'x' }))
        .status,
    ).toBe(403);

    // Un autre utilisateur ne voit ni ne modifie la note (404, pas 403).
    expect((await bob.get('/api/v1/learning/notes')).body.items).toEqual([]);
    expect((await bob.patch(`/api/v1/learning/notes/${id}`, { body: 'piraté' })).status).toBe(404);
    expect((await bob.send('delete', `/api/v1/learning/notes/${id}`)).status).toBe(404);

    const found = await alice.get('/api/v1/learning/notes?q=LISTES');
    expect(found.body.items).toHaveLength(1);
    expect((found.body.items as unknown as { lesson: { slug: string } }[])[0]?.lesson.slug).toBe(
      first,
    );
    expect((await alice.patch(`/api/v1/learning/notes/${id}`, { body: 'Relu' })).status).toBe(200);

    const md = await alice.get(`/api/v1/learning/notes/export?format=markdown&course=${open.slug}`);
    expect(md.status).toBe(200);
    expect(md.headers['content-type']).toContain('text/markdown');
    expect(md.text).toContain(`## Cours ouvert ${RUN}`);
    expect(md.text).toContain('- [1:05] Relu');
    expect((await alice.send('delete', `/api/v1/learning/notes/${id}`)).status).toBe(204);
  });

  it('favoris et collections : idempotents, rangés, isolés', async () => {
    const collection = await alice.post('/api/v1/learning/collections', { name: 'À revoir' });
    expect(collection.status).toBe(201);
    expect((await alice.post('/api/v1/learning/collections', { name: 'À revoir' })).body.code).toBe(
      'name_taken',
    );
    const colId = String(collection.body.id);
    const b1 = await alice.post('/api/v1/learning/bookmarks', { courseSlug: open.slug });
    const b2 = await alice.post('/api/v1/learning/bookmarks', {
      courseSlug: open.slug,
      collectionId: colId,
    });
    expect(b2.body.id).toBe(b1.body.id);
    const lessonMark = await alice.post('/api/v1/learning/bookmarks', {
      courseSlug: open.slug,
      lessonSlug: open.lessons[1],
    });
    expect(lessonMark.body.id).not.toBe(b1.body.id);

    // Collection d'autrui : refusée ; favori d'autrui : introuvable.
    const bobCol = await bob.post('/api/v1/learning/collections', { name: 'Bob' });
    expect(
      (
        await alice.patch(`/api/v1/learning/bookmarks/${String(b1.body.id)}`, {
          collectionId: bobCol.body.id,
        })
      ).status,
    ).toBe(404);
    expect(
      (await bob.send('delete', `/api/v1/learning/bookmarks/${String(b1.body.id)}`)).status,
    ).toBe(404);
    expect((await bob.post('/api/v1/learning/bookmarks', { courseSlug: hidden.slug })).status).toBe(
      404,
    );

    const list = await alice.get('/api/v1/learning/bookmarks');
    expect(list.body.collections).toEqual([{ id: colId, name: 'À revoir', count: 1 }]);
    expect(list.body.items).toHaveLength(2);
    expect((await alice.send('delete', `/api/v1/learning/collections/${colId}`)).status).toBe(204);
    const after = await alice.get('/api/v1/learning/bookmarks');
    expect(after.body.items).toHaveLength(2);
  });

  it('recherche : plein texte, fautes de frappe, filtrée par permissions, sans HTML', async () => {
    const anonHits = await anon.get(`/api/v1/search?q=${word}`);
    expect(anonHits.status).toBe(200);
    const anonItems = anonHits.body.items as unknown as {
      kind: string;
      course: { slug: string };
      lesson: { slug: string } | null;
      snippet: string | null;
    }[];
    // Leçon du cours public trouvée, sans extrait pour un visiteur anonyme ; contenu restreint absent.
    expect(anonItems.some((i) => i.kind === 'LESSON' && i.course.slug === open.slug)).toBe(true);
    expect(anonItems.every((i) => i.snippet === null)).toBe(true);
    expect(anonItems.some((i) => i.course.slug === restricted.slug && i.kind === 'LESSON')).toBe(
      false,
    );

    const mine = await bob.get(`/api/v1/search?q=${word}`);
    const lesson = (mine.body.items as unknown as { kind: string; snippet: string | null }[]).find(
      (i) => i.kind === 'LESSON',
    );
    expect(lesson?.snippet).toContain(`\u0001${word}\u0002`);
    expect(lesson?.snippet).not.toMatch(/<[a-z]/i);

    // Faute de frappe sur un titre (similarité trigramme).
    const typo = await anon.get(`/api/v1/search?q=${encodeURIComponent(`Cours ouvrt ${RUN}`)}`);
    expect(
      (typo.body.items as unknown as { course: { slug: string } }[]).map((i) => i.course.slug),
    ).toContain(open.slug);
    expect((await anon.get('/api/v1/search?q=a')).status).toBe(400);
  });

  it('roadmap : dépendances entre cours du parcours, cycles refusés, ordre topologique', async () => {
    const path = await admin.post('/api/v1/admin/paths', {
      title: `Parcours ${RUN}`,
      slug: `parcours-${RUN}`,
      isPublished: true,
    });
    expect(path.status).toBe(201);
    const pathId = String(path.body.id);
    expect(
      (
        await admin.put(`/api/v1/admin/paths/${pathId}/courses`, {
          courseIds: [open.id, restricted.id],
        })
      ).status,
    ).toBe(200);
    const cycle = await admin.put(`/api/v1/admin/paths/${pathId}/roadmap`, {
      nodes: [],
      edges: [
        { from: open.id, to: restricted.id },
        { from: restricted.id, to: open.id },
      ],
    });
    expect(cycle.status).toBe(400);
    expect(cycle.body.code).toBe('roadmap_cycle');
    const outside = await admin.put(`/api/v1/admin/paths/${pathId}/roadmap`, {
      nodes: [],
      edges: [{ from: open.id, to: hidden.id }],
    });
    expect(outside.body.code).toBe('invalid_roadmap');
    expect(
      (
        await admin.put(`/api/v1/admin/paths/${pathId}/roadmap`, {
          nodes: [{ courseId: open.id, x: 300, y: 0 }],
          edges: [{ from: restricted.id, to: open.id }],
        })
      ).status,
    ).toBe(200);
    expect(
      (await alice.put(`/api/v1/admin/paths/${pathId}/roadmap`, { nodes: [], edges: [] })).status,
    ).toBe(403);
    // Le changement de liste de cours conserve les dépendances des cours restants.
    expect(
      (
        await admin.put(`/api/v1/admin/paths/${pathId}/courses`, {
          courseIds: [open.id, restricted.id],
        })
      ).status,
    ).toBe(200);

    const view = await alice.get(`/api/v1/catalog/paths/parcours-${RUN}`);
    expect(view.status).toBe(200);
    const courses = view.body.courses as {
      slug: string;
      prerequisites: string[];
      position: unknown;
      progress: { percent: number } | null;
    }[];
    expect(courses.map((c) => c.slug)).toEqual([restricted.slug, open.slug]);
    expect(courses[1]).toMatchObject({
      prerequisites: [restricted.slug],
      position: { x: 300, y: 0 },
      progress: { percent: 50 },
    });
    expect(view.body.edges).toEqual([{ from: restricted.slug, to: open.slug }]);
  });
});
