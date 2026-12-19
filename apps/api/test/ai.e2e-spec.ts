/**
 * Tests e2e de la Phase 7 (assistant IA) contre PostgreSQL/pgvector et Redis réels, avec une doublure du service IA :
 * interrupteur, indexation, droits appliqués avant l'appel au modèle, conversations et brouillons privés, quotas
 * atomiques, budget, panne du fournisseur (503) et rien d'ajouté à un cours sans décision humaine.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { PrismaService } from '../src/database/prisma.service';
import { Client, RUN, createE2eApp, email, login, registerAndVerify } from './support';

/** Secret partagé avec la doublure, propre à chaque exécution. */
const TOKEN = randomBytes(24).toString('hex');
/** Mots uniques à cette exécution : les autres cours de la base ne peuvent pas répondre. */
const WORD = `zorglub${RUN}`;
const SECRET = `confidentiel${RUN}`;

interface Call {
  path: string;
  body: { passages?: { title: string; text: string }[]; question?: string; history?: unknown[] };
}
interface Message {
  role: string;
  content: string;
  sufficient: boolean;
  sources: { ref: number; courseSlug: string; lessonSlug: string }[];
}

describe('Assistant IA (e2e, Phase 7)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let stub: ChildProcess;
  let stubUrl: string;
  let owner: Client;
  let stranger: Client;
  let editor: Client;
  let admin: Client;
  let alice: Client;
  let bob: Client;
  let flagBefore = false;
  let open: { id: string; slug: string; lessonId: string; lessonSlug: string };
  let closed: typeof open;

  const userId = async (name: string) =>
    (await prisma.client.user.findUniqueOrThrow({ where: { email: email(name) } })).id;

  async function account(name: string, roles: string[]): Promise<Client> {
    await registerAndVerify(app, email(name));
    for (const key of roles) {
      const role = await prisma.client.role.findUniqueOrThrow({ where: { key } });
      await prisma.client.userRole.create({
        data: { userId: await userId(name), roleId: role.id },
      });
    }
    const c = await login(app, email(name));
    if (roles.includes('admin')) {
      const setup = await c.post('/api/v1/auth/mfa/setup');
      const code = await generate({ secret: String(setup.body.secret) });
      expect((await c.post('/api/v1/auth/mfa/enable', { code })).status).toBe(200);
    }
    return c;
  }

  async function editLesson(lessonId: string, text: string) {
    const current = await owner.get(`/api/v1/authoring/lessons/${lessonId}`);
    const res = await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: Number(current.body.version),
      content: [
        { id: 'h1', type: 'heading', level: 2, text: 'Principe' },
        { id: 'p1', type: 'paragraph', text },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async function publish(courseId: string) {
    for (const [c, to] of [
      [owner, 'IN_REVIEW'],
      [editor, 'APPROVED'],
      [admin, 'PUBLISHED'],
    ] as const) {
      const res = await c.post(`/api/v1/authoring/courses/${courseId}/transitions`, { to });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    }
  }

  async function course(name: string, visibility: string, text: string) {
    const slug = `${name}-${RUN}`;
    const created = await owner.post('/api/v1/authoring/courses', {
      title: `${name} ${RUN}`,
      slug,
    });
    const id = String(created.body.id);
    const current = await owner.get(`/api/v1/authoring/courses/${id}`);
    await owner.patch(`/api/v1/authoring/courses/${id}`, {
      expectedVersion: Number(current.body.version),
      visibility,
      description: 'Cours de test.',
    });
    const mod = await owner.post(`/api/v1/authoring/courses/${id}/modules`, { title: 'Module' });
    const lesson = await owner.post(`/api/v1/authoring/modules/${String(mod.body.id)}/lessons`, {
      title: 'Leçon',
    });
    const lessonId = String(lesson.body.id);
    await editLesson(lessonId, text);
    await publish(id);
    return { id, slug, lessonId, lessonSlug: String(lesson.body.slug) };
  }

  const ask = (c: Client, body: object) =>
    c.post('/api/v1/ai/ask', { mode: 'ASK', language: 'fr', level: 'beginner', ...body });
  const last = (body: Record<string, unknown>) => (body.messages as Message[]).at(-1)!;
  const calls = async () => (await (await fetch(`${stubUrl}/__calls`)).json()) as Call[];
  const mode = (value: string) =>
    fetch(`${stubUrl}/__mode`, { method: 'POST', body: JSON.stringify({ mode: value }) });

  beforeAll(async () => {
    stub = spawn(process.execPath, [path.resolve(__dirname, '../../../scripts/ai-stub.mjs')], {
      env: { ...process.env, NODE_ENV: 'test', AI_INTERNAL_TOKEN: TOKEN },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const port = await new Promise<string>((resolve, reject) => {
      stub.once('error', reject);
      stub.stdout?.once('data', (d: Buffer) => resolve(String(d).trim().split(' ')[1] ?? ''));
    });
    stubUrl = `http://127.0.0.1:${port}`;
    process.env.AI_SERVICE_URL = stubUrl;
    process.env.AI_INTERNAL_TOKEN = TOKEN;
    // Vecteurs de la doublure (sac de mots) : distances plus grandes que celles d'un vrai modèle.
    process.env.AI_MAX_DISTANCE = '0.6';
    process.env.RATE_LIMIT_AI_PER_MINUTE = '1000';
    process.env.AI_DAILY_REQUESTS_PER_USER = '30';
    process.env.AI_MONTHLY_TOKEN_BUDGET = '1000000000';
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const flag = await prisma.client.featureFlag.findUnique({ where: { key: 'ai_assistant' } });
    flagBefore = flag?.enabled ?? false;
    await prisma.client.featureFlag.upsert({
      where: { key: 'ai_assistant' },
      update: { enabled: false },
      create: { key: 'ai_assistant', enabled: false },
    });
    [owner, stranger, editor, admin, alice, bob] = await Promise.all([
      account('iowner', ['instructor']),
      account('istranger', ['instructor']),
      account('ieditor', ['editor']),
      account('iadmin', ['admin']),
      account('ialice', []),
      account('ibob', []),
    ]);
    open = await course('ouvert', 'PUBLIC', `Le ${WORD} est une structure ordonnée.`);
    closed = await course('ferme', 'RESTRICTED', `Le ${SECRET} reste réservé aux inscrits.`);
  });

  afterAll(async () => {
    await prisma.client.featureFlag.update({
      where: { key: 'ai_assistant' },
      data: { enabled: flagBefore },
    });
    // Les passages vectorisés par la doublure seront recalculés par le vrai modèle.
    await prisma.client.$executeRaw`
      UPDATE ai_chunks SET embedding = NULL, embedding_model = NULL WHERE embedding_model = 'stub-embed'`;
    await app.close();
    stub.kill();
  });

  it('désactivé par défaut : 503 explicite, réservé à l’administration pour l’activer', async () => {
    const refused = await ask(alice, { question: 'Bonjour ?' });
    expect([refused.status, refused.body.code]).toEqual([503, 'ai_disabled']);
    expect((await alice.get('/api/v1/ai/status')).body.enabled).toBe(false);
    expect((await owner.get('/api/v1/admin/ai')).status).toBe(403);
    expect((await owner.put('/api/v1/admin/ai/settings', { enabled: true })).status).toBe(403);
    expect((await new Client(app).get('/api/v1/ai/status')).status).toBe(401);

    const on = await admin.put('/api/v1/admin/ai/settings', { enabled: true });
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ configured: true, enabled: true });
    expect((await alice.get('/api/v1/ai/status')).body).toMatchObject({
      enabled: true,
      available: true,
      external: false,
    });
  });

  it('indexe les publications en ligne', async () => {
    for (let i = 0; i < 50; i++) {
      const res = await admin.post('/api/v1/admin/ai/index');
      expect(res.status).toBe(200);
      if (!res.body.remaining) break;
    }
    const pending = await prisma.client.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM ai_chunks WHERE embedding IS NULL`;
    expect(Number(pending[0]?.n)).toBe(0);
  });

  it('répond avec une source vérifiable et retire les liens générés', async () => {
    await mode('ok');
    const res = await ask(alice, { question: `Le ${WORD} ?` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const answer = last(res.body);
    expect(answer.sources).toEqual([
      expect.objectContaining({ ref: 1, courseSlug: open.slug, lessonSlug: open.lessonSlug }),
    ]);
    expect(answer.content).toContain('[1]');
    expect(answer.content).not.toContain('evil.test');
    // Aucune donnée personnelle transmise au fournisseur.
    const sent = JSON.stringify(await calls());
    expect(sent).not.toContain(email('ialice'));
    expect(sent).not.toContain(await userId('ialice'));
  });

  it('un cours restreint n’est jamais transmis au modèle sans inscription active', async () => {
    await mode('ok');
    const refused = await ask(alice, { question: `Le ${SECRET} ?` });
    expect(refused.status).toBe(200);
    expect(last(refused.body)).toMatchObject({ sufficient: false, sources: [] });
    const answered = (await calls()).filter((c) => c.path === '/v1/answer');
    expect(JSON.stringify(answered.map((c) => c.body.passages))).not.toContain('réservé aux');
    for (const body of [
      { question: 'Explique la leçon', courseSlug: closed.slug },
      { mode: 'SUMMARY', courseSlug: closed.slug, lessonSlug: closed.lessonSlug },
    ]) {
      expect([403, 404]).toContain((await ask(alice, body)).status);
    }

    const enrollment = await prisma.client.enrollment.create({
      data: { courseId: closed.id, userId: await userId('ialice'), status: 'ACTIVE' },
    });
    const allowed = await ask(alice, { question: `Le ${SECRET} ?` });
    expect(last(allowed.body).sources[0]?.courseSlug).toBe(closed.slug);
    // Accès retiré : la même conversation ne donne plus rien du cours.
    await prisma.client.enrollment.update({
      where: { id: enrollment.id },
      data: { status: 'WITHDRAWN' },
    });
    const after = await ask(alice, {
      question: `Le ${SECRET} ?`,
      conversationId: allowed.body.id,
    });
    expect(last(after.body).sources).toEqual([]);
  });

  it('résume une leçon et suit la version en ligne du contenu', async () => {
    await mode('ok');
    const summary = await ask(alice, {
      mode: 'SUMMARY',
      courseSlug: open.slug,
      lessonSlug: open.lessonSlug,
    });
    expect(summary.status, JSON.stringify(summary.body)).toBe(200);
    expect((await calls()).map((c) => c.path)).toEqual(['/v1/answer']);

    await editLesson(open.lessonId, `Le ${WORD} est désormais une structure triée.`);
    await publish(open.id);
    // `live_from` vient de l'horloge de l'API, `now()` de celle de PostgreSQL : un léger décalage est toléré.
    await expect
      .poll(
        async () => {
          await admin.post('/api/v1/admin/ai/index');
          const chunks = await prisma.client.aiChunk.findMany({ where: { courseId: open.id } });
          return chunks.map((c) => c.text);
        },
        { timeout: 10_000, interval: 500 },
      )
      .toEqual([expect.stringContaining('triée')]);
  });

  it('propose un plan de révision à partir des erreurs réelles', async () => {
    const body = { mode: 'REVISION_PLAN', courseSlug: open.slug };
    const none = await ask(alice, body);
    expect([none.status, none.body.code]).toEqual([409, 'ai_nothing_to_review']);

    const question = await owner.post(`/api/v1/authoring/courses/${open.id}/questions`, {
      type: 'TRUE_FALSE',
      prompt: 'Vrai ?',
      lessonId: open.lessonId,
      spec: { correct: true },
    });
    const quiz = await owner.post(`/api/v1/authoring/courses/${open.id}/quizzes`, { title: 'Q' });
    const quizUrl = `/api/v1/authoring/quizzes/${String(quiz.body.id)}`;
    await owner.put(`${quizUrl}/questions`, { questionIds: [question.body.id] });
    await owner.patch(quizUrl, { isPublished: true });
    await prisma.client.enrollment.create({
      data: { courseId: open.id, userId: await userId('ialice'), status: 'ACTIVE' },
    });
    const attempt = await alice.post(`/api/v1/learning/quizzes/${String(quiz.body.id)}/attempts`);
    expect(attempt.status, JSON.stringify(attempt.body)).toBe(201);
    await alice.post(`/api/v1/learning/attempts/${String(attempt.body.id)}/submit`);

    const plan = await ask(alice, body);
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    expect(last(plan.body).sources[0]?.lessonSlug).toBe(open.lessonSlug);
  });

  it('conversations privées : lecture, suite et suppression refusées à autrui', async () => {
    const mine = await ask(alice, { question: `Le ${WORD} ?` });
    const url = `/api/v1/ai/conversations/${String(mine.body.id)}`;
    expect((await bob.get(url)).status).toBe(404);
    expect((await bob.delete(url)).status).toBe(404);
    expect((await admin.get(url)).status).toBe(404);
    expect((await ask(bob, { question: 'Suite ?', conversationId: mine.body.id })).status).toBe(
      404,
    );
    const followUp = await ask(alice, {
      question: `Et ${WORD} ensuite ?`,
      conversationId: mine.body.id,
    });
    expect(followUp.body.messages).toHaveLength(4);
    expect((await alice.delete(url)).status).toBe(204);
    expect((await alice.get(url)).status).toBe(404);
  });

  it('questions générées : brouillon privé, ajouté seulement après une décision humaine', async () => {
    await mode('ok');
    const url = `/api/v1/ai/courses/${open.id}/questions`;
    const body = { lessonId: open.lessonId, count: 2, language: 'fr' };
    expect((await stranger.post(url, body)).status).toBe(404);
    expect((await alice.post(url, body)).status).toBe(404);
    const bank = () => prisma.client.question.count({ where: { courseId: open.id } });
    const before = await bank();
    const generated = await owner.post(url, body);
    expect(generated.status, JSON.stringify(generated.body)).toBe(201);
    expect(generated.body.created).toBe(2);
    expect(await bank()).toBe(before);

    const drafts = (await owner.get(`/api/v1/ai/drafts?kind=QUESTION&courseId=${open.id}`)).body
      .items!;
    expect(drafts).toHaveLength(2);
    const [first, second] = drafts;
    expect((await stranger.post(`/api/v1/ai/drafts/${first!.id}/accept`, {})).status).toBe(404);
    // Double clic : une seule question créée.
    const double = await Promise.all([
      owner.post(`/api/v1/ai/drafts/${first!.id}/accept`, {}),
      owner.post(`/api/v1/ai/drafts/${first!.id}/accept`, {}),
    ]);
    expect(double.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await owner.post(`/api/v1/ai/drafts/${second!.id}/reject`)).status).toBe(204);
    expect(await bank()).toBe(before + 1);
  });

  it('flashcards générées : deck de l’utilisateur seulement', async () => {
    const made = await alice.post('/api/v1/ai/flashcards', {
      courseSlug: open.slug,
      lessonSlug: open.lessonSlug,
      count: 1,
      language: 'fr',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const draft = (await alice.get('/api/v1/ai/drafts?kind=FLASHCARD')).body.items![0]!;
    const bobDeck = await bob.post('/api/v1/learning/decks', { name: 'Deck de Bob' });
    const accept = `/api/v1/ai/drafts/${draft.id}/accept`;
    expect((await alice.post(accept, {})).body.code).toBe('ai_deck_required');
    expect((await alice.post(accept, { deckId: bobDeck.body.id })).status).toBe(404);
    const deck = await alice.post('/api/v1/learning/decks', { name: 'Mon deck' });
    const ok = await alice.post(accept, { deckId: deck.body.id, front: 'Recto relu' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const card = await prisma.client.flashcard.findUniqueOrThrow({
      where: { id: String(ok.body.id) },
    });
    expect(card.front).toBe('Recto relu');
  });

  it('panne ou réponse invalide du fournisseur : 503, aucun quota consommé, le reste fonctionne', async () => {
    const used = async () =>
      ((await alice.get('/api/v1/ai/status')).body.quota as { requests: { used: number } }).requests
        .used;
    const before = await used();
    for (const value of ['garbage', 'down']) {
      await mode(value);
      const res = await ask(alice, { question: `Le ${WORD} ?` });
      expect([res.status, res.body.code]).toEqual([503, 'ai_unavailable']);
    }
    await mode('ok');
    expect(await used()).toBe(before);
    expect((await alice.get(`/api/v1/catalog/courses/${open.slug}`)).status).toBe(200);
  });

  it('quota quotidien atomique : des requêtes simultanées ne le dépassent pas', async () => {
    const id = await userId('ibob');
    await prisma.client.aiUsageRecord.createMany({
      data: Array.from({ length: 29 }, () => ({
        userId: id,
        operation: 'CHAT' as const,
        status: 'DONE' as const,
        provider: 'stub',
        model: 'stub-chat',
        tokens: 1,
      })),
    });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => ask(bob, { question: `Le ${WORD} ?` })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 429, 429, 429, 429]);
    expect(results.find((r) => r.status === 429)?.body.code).toBe('ai_quota_exceeded');
  });

  it('vue d’administration : totaux seulement, interrupteur immédiat et audité', async () => {
    const overview = await admin.get('/api/v1/admin/ai');
    expect(overview.status).toBe(200);
    expect(JSON.stringify(overview.body)).not.toContain(WORD);
    await admin.put('/api/v1/admin/ai/settings', { enabled: false });
    expect((await ask(alice, { question: `Le ${WORD} ?` })).body.code).toBe('ai_disabled');
    const audit = await prisma.client.auditLog.count({
      where: { actorId: await userId('iadmin'), action: { in: ['ai.enabled', 'ai.disabled'] } },
    });
    expect(audit).toBe(2);
  });
});
