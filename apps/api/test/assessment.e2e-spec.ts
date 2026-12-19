/**
 * Tests e2e de la Phase 6 (évaluation et mémorisation) contre PostgreSQL, Redis, SeaweedFS et ClamAV réels :
 * banque de questions validée, aucune bonne réponse avant la soumission, score calculé par le serveur, tentatives
 * limitées et unique tentative en cours, temps limite, correction manuelle, devoirs (lien GitHub, PDF analysé,
 * grille, historique), flashcards FSRS, certificats (conditions, PDF, vérification publique, révocation),
 * statistiques réservées à l'équipe du cours, et accès d'autrui refusés (404).
 */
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
import { Client, RUN, createE2eApp, email, login, registerAndVerify } from './support';

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

interface Item {
  key: string;
  type: string;
  view: Record<string, unknown>;
  status?: string;
  points?: number | null;
  correct?: unknown;
  explanation?: string;
}

describe('Évaluation et mémorisation (e2e, Phase 6)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let processor: MediaProcessorService;
  let owner: Client;
  let stranger: Client;
  let editor: Client;
  let admin: Client;
  let alice: Client;
  let bob: Client;
  let anon: Client;
  let courseId: string;
  let slug: string;
  let lessonSlug: string;
  let lessonId: string;
  const q: Record<string, string> = {};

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

  const question = async (body: object) => {
    const res = await owner.post(`/api/v1/authoring/courses/${courseId}/questions`, body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return String(res.body.id);
  };

  const makeQuiz = async (settings: object, questionIds: string[]) => {
    const created = await owner.post(`/api/v1/authoring/courses/${courseId}/quizzes`, {
      title: `Quiz ${RUN} ${Math.random()}`,
      ...settings,
    });
    expect(created.status).toBe(201);
    const id = String(created.body.id);
    expect(
      (await owner.put(`/api/v1/authoring/quizzes/${id}/questions`, { questionIds })).status,
    ).toBe(200);
    expect(
      (await owner.patch(`/api/v1/authoring/quizzes/${id}`, { isPublished: true })).status,
    ).toBe(200);
    return id;
  };

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    anon = new Client(app);
    processor = new MediaProcessorService(
      app.get<AppConfig>(APP_CONFIG),
      prisma,
      app.get(StorageService),
      app.get(MediaQueueService),
      app.get(AuditService),
      app.get(SecurityEventsService),
    );
    [owner, stranger, editor, admin, alice, bob] = await Promise.all([
      account('aowner', ['instructor']),
      account('astranger', ['instructor']),
      account('aeditor', ['editor']),
      account('aadmin', ['admin']),
      account('aalice', []),
      account('abob', []),
    ]);

    // Cours publié par le vrai workflow (formateur → relecteur → publieur avec MFA).
    slug = `evaluation-${RUN}`;
    const created = await owner.post('/api/v1/authoring/courses', {
      title: `Évaluation ${RUN}`,
      slug,
    });
    courseId = String(created.body.id);
    const course = await owner.get(`/api/v1/authoring/courses/${courseId}`);
    await owner.patch(`/api/v1/authoring/courses/${courseId}`, {
      expectedVersion: Number(course.body.version),
      visibility: 'PUBLIC',
      description: 'Cours pour les évaluations.',
    });
    const mod = await owner.post(`/api/v1/authoring/courses/${courseId}/modules`, {
      title: 'Module',
    });
    const lesson = await owner.post(`/api/v1/authoring/modules/${String(mod.body.id)}/lessons`, {
      title: 'Les listes',
    });
    lessonId = String(lesson.body.id);
    lessonSlug = String(lesson.body.slug);
    const current = await owner.get(`/api/v1/authoring/lessons/${lessonId}`);
    await owner.patch(`/api/v1/authoring/lessons/${lessonId}`, {
      expectedVersion: Number(current.body.version),
      content: [{ id: 'p1', type: 'paragraph', text: 'Une liste est ordonnée.' }],
    });
    const go = (c: Client, to: string) =>
      c.post(`/api/v1/authoring/courses/${courseId}/transitions`, { to });
    expect((await go(owner, 'IN_REVIEW')).status).toBe(201);
    expect((await go(editor, 'APPROVED')).status).toBe(201);
    expect((await go(admin, 'PUBLISHED')).status).toBe(201);

    q.single = await question({
      type: 'SINGLE_CHOICE',
      prompt: 'Quelle structure est ordonnée ?',
      explanation: 'La liste conserve l’ordre.',
      lessonId,
      spec: {
        options: [
          { id: 'a', text: 'Liste' },
          { id: 'b', text: 'Ensemble' },
        ],
        correct: 'a',
      },
    });
    q.multiple = await question({
      type: 'MULTIPLE_CHOICE',
      prompt: 'Lesquels sont mutables ?',
      points: 2,
      spec: {
        options: [
          { id: 'a', text: 'list' },
          { id: 'b', text: 'dict' },
          { id: 'c', text: 'tuple' },
        ],
        correct: ['a', 'b'],
        partialCredit: true,
      },
    });
    q.numeric = await question({
      type: 'NUMERIC',
      prompt: 'len([1, 2, 3]) ?',
      spec: { value: 3, tolerance: 0 },
    });
    q.open = await question({
      type: 'OPEN',
      prompt: 'Expliquez la différence entre liste et tuple.',
      points: 4,
      spec: { maxLength: 2000 },
    });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  it('banque de questions : spécification validée, accès réservé à l’équipe du cours', async () => {
    const bad = await owner.post(`/api/v1/authoring/courses/${courseId}/questions`, {
      type: 'SINGLE_CHOICE',
      prompt: 'Sans bonne réponse',
      spec: {
        options: [
          { id: 'a', text: 'x' },
          { id: 'b', text: 'y' },
        ],
        correct: 'z',
      },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('invalid_question');
    const otherLesson = await owner.post(`/api/v1/authoring/courses/${courseId}/questions`, {
      type: 'TRUE_FALSE',
      prompt: 'Leçon étrangère',
      lessonId: '00000000-0000-4000-8000-000000000000',
      spec: { correct: true },
    });
    expect(otherLesson.status).toBe(400);
    expect((await stranger.get(`/api/v1/authoring/courses/${courseId}/questions`)).status).toBe(
      404,
    );
    expect((await alice.get(`/api/v1/authoring/courses/${courseId}/questions`)).status).toBe(404);
    const list = await owner.get(`/api/v1/authoring/courses/${courseId}/questions`);
    expect(list.body.items?.length).toBe(4);
  });

  it('quiz : inscription exigée, aucune bonne réponse envoyée, score calculé par le serveur', async () => {
    const quizId = await makeQuiz(
      { maxAttempts: 2, passPercent: 60, shuffleOptions: true, revealPolicy: 'AFTER_SUBMIT' },
      [q.single!, q.multiple!, q.numeric!],
    );
    // Non inscrit : refus explicite ; quiz non publié ou inconnu : 404.
    const notEnrolled = await alice.post(`/api/v1/learning/quizzes/${quizId}/attempts`);
    expect(notEnrolled.status).toBe(403);
    expect(notEnrolled.body.code).toBe('enrollment_required');
    expect((await anon.get(`/api/v1/learning/quizzes/${quizId}`)).status).toBe(401);
    expect((await alice.post('/api/v1/learning/enrollments', { courseSlug: slug })).status).toBe(
      201,
    );
    expect((await bob.post('/api/v1/learning/enrollments', { courseSlug: slug })).status).toBe(201);

    const started = await alice.post(`/api/v1/learning/quizzes/${quizId}/attempts`);
    expect(started.status).toBe(201);
    const raw = JSON.stringify(started.body);
    expect(raw).not.toMatch(/"correct"|"accepted"|"tolerance"|"explanation"|"spec"/);
    const attemptId = String(started.body.id);
    // Une seule tentative en cours : relancer renvoie la même.
    expect((await alice.post(`/api/v1/learning/quizzes/${quizId}/attempts`)).body.id).toBe(
      attemptId,
    );
    // Tentative d'autrui : 404 en lecture et en écriture.
    expect((await bob.get(`/api/v1/learning/attempts/${attemptId}`)).status).toBe(404);
    expect(
      (
        await bob.put(`/api/v1/learning/attempts/${attemptId}/answers/${q.single}`, {
          answer: { optionId: 'a' },
        })
      ).status,
    ).toBe(404);

    const answer = (key: string, value: object) =>
      alice.put(`/api/v1/learning/attempts/${attemptId}/answers/${key}`, { answer: value });
    // Réponse mal formée refusée ; champs de score envoyés par le client ignorés (le DTO les rejette).
    expect((await answer(q.single!, { optionId: 42 })).status).toBe(400);
    const forged = await alice.put(`/api/v1/learning/attempts/${attemptId}/answers/${q.single}`, {
      answer: { optionId: 'b' },
      points: 100,
    });
    expect(forged.status).toBe(400);
    expect((await answer(q.single!, { optionId: 'b' })).status).toBe(200); // faux
    expect((await answer(q.multiple!, { optionIds: ['a'] })).status).toBe(200); // moitié
    expect((await answer(q.numeric!, { value: 3 })).status).toBe(200); // juste

    const result = await alice.post(`/api/v1/learning/attempts/${attemptId}/submit`);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      status: 'GRADED',
      score: 2,
      maxScore: 4,
      percent: 50,
      passed: false,
    });
    const items = result.body.items as unknown as Item[];
    const single = items.find((i) => i.key === q.single)!;
    expect(single).toMatchObject({ status: 'incorrect', correct: { optionId: 'a' } });
    expect(single.explanation).toContain('ordre');
    expect(items.find((i) => i.key === q.multiple)).toMatchObject({ status: 'partial', points: 1 });
    // Recommandation : la leçon liée à la question manquée.
    expect(result.body.analysis).toMatchObject({
      recommendations: [{ courseSlug: slug, lessonSlug }],
    });
    // Tentative terminée : plus de réponse possible.
    expect((await answer(q.numeric!, { value: 4 })).body.code).toBe('attempt_closed');

    // Deuxième et dernière tentative, puis refus.
    const second = await alice.post(`/api/v1/learning/quizzes/${quizId}/attempts`);
    expect(second.body.number).toBe(2);
    await alice.post(`/api/v1/learning/attempts/${String(second.body.id)}/submit`);
    const third = await alice.post(`/api/v1/learning/quizzes/${quizId}/attempts`);
    expect(third.status).toBe(409);
    expect(third.body.code).toBe('attempts_exhausted');
    const history = await alice.get(`/api/v1/learning/quizzes/${quizId}`);
    expect(history.body).toMatchObject({ attemptsUsed: 2, canStart: false });

    // Le corrigé n'est jamais révélé avec la politique NEVER.
    const hidden = await makeQuiz({ revealPolicy: 'NEVER' }, [q.single!]);
    const h = await alice.post(`/api/v1/learning/quizzes/${hidden}/attempts`);
    const hr = await alice.post(`/api/v1/learning/attempts/${String(h.body.id)}/submit`);
    expect(hr.body.reveal).toBe(false);
    expect(JSON.stringify(hr.body)).not.toMatch(/"correct"|"explanation"/);
  });

  it('temps limite : réponse refusée après l’échéance et tentative clôturée par le serveur', async () => {
    const quizId = await makeQuiz({ timeLimitMinutes: 1 }, [q.numeric!]);
    const started = await bob.post(`/api/v1/learning/quizzes/${quizId}/attempts`);
    const id = String(started.body.id);
    expect(started.body.deadlineAt).toBeTruthy();
    await bob.put(`/api/v1/learning/attempts/${id}/answers/${q.numeric}`, { answer: { value: 3 } });
    // Échéance simulée dans le passé (au-delà du délai de grâce).
    await prisma.client.quizAttempt.update({
      where: { id },
      data: { deadlineAt: new Date(Date.now() - 60_000) },
    });
    const late = await bob.put(`/api/v1/learning/attempts/${id}/answers/${q.numeric}`, {
      answer: { value: 4 },
    });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('attempt_expired');
    const view = await bob.get(`/api/v1/learning/attempts/${id}`);
    // La réponse enregistrée avant l'échéance est corrigée, pas celle envoyée trop tard.
    expect(view.body).toMatchObject({ status: 'GRADED', score: 1, percent: 100, passed: true });
  });

  it('correction manuelle : en attente, notée par l’équipe, bornée par le barème', async () => {
    const quizId = await makeQuiz({ passPercent: 50 }, [q.numeric!, q.open!]);
    const a = await bob.post(`/api/v1/learning/quizzes/${quizId}/attempts`);
    const id = String(a.body.id);
    await bob.put(`/api/v1/learning/attempts/${id}/answers/${q.numeric}`, { answer: { value: 3 } });
    await bob.put(`/api/v1/learning/attempts/${id}/answers/${q.open}`, {
      answer: { text: 'Une liste est mutable, un tuple non.' },
    });
    const submitted = await bob.post(`/api/v1/learning/attempts/${id}/submit`);
    expect(submitted.body).toMatchObject({ status: 'PENDING_REVIEW', score: null });

    const queue = await owner.get(
      `/api/v1/authoring/quizzes/${quizId}/attempts?status=PENDING_REVIEW`,
    );
    expect(queue.body.items?.map((i) => i.id)).toEqual([id]);
    expect((await stranger.get(`/api/v1/authoring/attempts/${id}`)).status).toBe(404);
    expect((await bob.get(`/api/v1/authoring/attempts/${id}`)).status).toBe(404);
    const tooMuch = await owner.put(`/api/v1/authoring/attempts/${id}/grades`, {
      grades: [{ itemKey: q.open, points: 5 }],
    });
    expect(tooMuch.body.code).toBe('invalid_grade');
    const graded = await owner.put(`/api/v1/authoring/attempts/${id}/grades`, {
      grades: [{ itemKey: q.open, points: 3, feedback: 'Bien, précisez l’immutabilité.' }],
    });
    expect(graded.status).toBe(200);
    expect(graded.body).toMatchObject({
      status: 'GRADED',
      score: 4,
      maxScore: 5,
      percent: 80,
      passed: true,
    });
    const mine = await bob.get(`/api/v1/learning/attempts/${id}`);
    expect(
      (mine.body.items as unknown as { feedback: string | null }[]).some((i) =>
        i.feedback?.includes('immutabilité'),
      ),
    ).toBe(true);
    expect(
      await prisma.client.auditLog.count({
        where: { action: 'quiz.attempt_graded', targetId: id },
      }),
    ).toBe(1);
  });

  it('devoirs : lien GitHub vérifié, PDF analysé, grille, feedback et historique', async () => {
    const created = await owner.post(`/api/v1/authoring/courses/${courseId}/assignments`, {
      title: 'Projet listes',
      instructions: 'Implémentez une pile.',
      kind: 'MODULE_PROJECT',
      rubric: [
        { id: 'code', title: 'Code', description: 'Lisible', maxPoints: 10 },
        { id: 'tests', title: 'Tests', description: 'Présents', maxPoints: 5 },
      ],
      isPublished: true,
    });
    expect(created.status).toBe(201);
    const id = String(created.body.id);
    const badRubric = await owner.post(`/api/v1/authoring/courses/${courseId}/assignments`, {
      title: 'X',
      instructions: 'Y',
      rubric: [],
    });
    expect(badRubric.body.code).toBe('invalid_rubric');

    for (const url of [
      'http://github.com/a/b',
      'https://evil.example/a/b',
      'https://user:pw@github.com/a/b',
      'https://github.com/a',
    ]) {
      const res = await alice.post(`/api/v1/learning/assignments/${id}/submissions`, {
        githubUrl: url,
      });
      expect(res.body.code, url).toBe('invalid_github_url');
    }
    expect((await alice.post(`/api/v1/learning/assignments/${id}/submissions`, {})).body.code).toBe(
      'empty_submission',
    );
    const first = await alice.post(`/api/v1/learning/assignments/${id}/submissions`, {
      githubUrl: 'https://github.com/alice/pile',
    });
    expect(first.status).toBe(201);
    const sub = String(first.body.id);

    // Un non-inscrit, un autre formateur : 404/403 ; la soumission d'autrui n'est pas lisible.
    expect((await stranger.get(`/api/v1/authoring/submissions/${sub}`)).status).toBe(404);
    expect((await bob.get(`/api/v1/learning/submissions/${sub}/file`)).status).toBe(404);

    const review = await owner.post(`/api/v1/authoring/submissions/${sub}/reviews`, {
      decision: 'CHANGES_REQUESTED',
      scores: { code: 6, tests: 1 },
      feedback: 'Ajoutez des tests.',
    });
    expect(review.status).toBe(201);
    expect(
      (
        await owner.post(`/api/v1/authoring/submissions/${sub}/reviews`, {
          decision: 'ACCEPTED',
          scores: { code: 11, tests: 1 },
          feedback: 'x',
        })
      ).body.code,
    ).toBe('invalid_grade');

    // Seconde soumission avec un PDF passé par l'analyse antivirus.
    const up = await alice.post(`/api/v1/learning/assignments/${id}/uploads`, {
      fileName: 'rapport.pdf',
      contentType: 'application/pdf',
      size: PDF.length,
    });
    expect(up.status).toBe(201);
    const u = up.body as unknown as {
      media: { id: string };
      upload: { url: string; headers: Record<string, string> };
    };
    expect(
      (await fetch(u.upload.url, { method: 'PUT', body: PDF, headers: u.upload.headers })).status,
    ).toBe(200);
    expect(
      (await alice.post(`/api/v1/learning/assignments/${id}/uploads/${u.media.id}/complete`))
        .status,
    ).toBe(200);
    const early = await alice.post(`/api/v1/learning/assignments/${id}/submissions`, {
      mediaId: u.media.id,
    });
    expect(early.body.code).toBe('media_not_ready');
    await processor.scan(u.media.id);
    // Le fichier d'un autre ne peut pas être soumis.
    expect(
      (await bob.post(`/api/v1/learning/assignments/${id}/submissions`, { mediaId: u.media.id }))
        .status,
    ).toBe(404);
    const second = await alice.post(`/api/v1/learning/assignments/${id}/submissions`, {
      mediaId: u.media.id,
      comment: 'Tests ajoutés.',
    });
    expect(second.status).toBe(201);
    expect(second.body.number).toBe(2);
    const file = await owner.get(`/api/v1/learning/submissions/${String(second.body.id)}/file`);
    expect(file.status).toBe(200);
    expect(String(file.body.url)).toMatch(/^http/);
    // Un fichier soumis ne peut pas être supprimé de la médiathèque (référencé).
    expect((await alice.delete(`/api/v1/media/${u.media.id}`)).status).not.toBe(204);

    await owner.post(`/api/v1/authoring/submissions/${String(second.body.id)}/reviews`, {
      decision: 'ACCEPTED',
      scores: { code: 9, tests: 5 },
      feedback: 'Très bien.',
    });
    const mine = await alice.get(`/api/v1/learning/assignments/${id}`);
    const subs = mine.body.submissions as { status: string; reviews: { total: number }[] }[];
    expect(subs.map((s) => s.status)).toEqual(['ACCEPTED', 'CHANGES_REQUESTED']);
    expect(subs[0]!.reviews[0]!.total).toBe(14);
    const again = await alice.post(`/api/v1/learning/assignments/${id}/submissions`, {
      githubUrl: 'https://github.com/alice/pile',
    });
    expect(again.body.code).toBe('already_accepted');
    // Historique des corrections en ajout seul (trigger).
    await expect(
      prisma.client.submissionReview.updateMany({
        where: { submissionId: sub },
        data: { total: 15 },
      }),
    ).rejects.toThrow();
  });

  it('flashcards : decks privés, planification FSRS côté serveur, historique et statistiques', async () => {
    const deck = await alice.post('/api/v1/learning/decks', {
      name: `Python ${RUN}`,
      courseSlug: slug,
    });
    expect(deck.status).toBe(201);
    const deckId = String(deck.body.id);
    expect((await alice.post('/api/v1/learning/decks', { name: `Python ${RUN}` })).body.code).toBe(
      'name_taken',
    );
    const card = await alice.post(`/api/v1/learning/decks/${deckId}/cards`, {
      front: 'Une liste est-elle mutable ?',
      back: 'Oui.',
    });
    expect(card.status).toBe(201);
    const cardId = String(card.body.id);
    // Deck et carte d'autrui : 404.
    expect((await bob.get(`/api/v1/learning/decks/${deckId}/cards`)).status).toBe(404);
    expect((await bob.post(`/api/v1/learning/cards/${cardId}/review`, { rating: 3 })).status).toBe(
      404,
    );
    expect((await bob.get('/api/v1/learning/review/queue')).body.total).toBe(0);

    const queue = await alice.get(`/api/v1/learning/review/queue?deck=${deckId}`);
    expect(queue.body.total).toBe(1);
    expect(
      (await alice.post(`/api/v1/learning/cards/${cardId}/review`, { rating: 5 })).status,
    ).toBe(400);
    const reviewed = await alice.post(`/api/v1/learning/cards/${cardId}/review`, { rating: 4 });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.state).toBe('REVIEW');
    expect(new Date(String(reviewed.body.due)).getTime()).toBeGreaterThan(Date.now() + 86_400_000);
    expect((await alice.get(`/api/v1/learning/review/queue?deck=${deckId}`)).body.total).toBe(0);
    const stats = await alice.get('/api/v1/learning/review/stats');
    expect(stats.body).toMatchObject({ total: 1, due: 0, reviewsToday: 1 });
    expect(await prisma.client.flashcardReview.count({ where: { cardId } })).toBe(1);
  });

  it('certificats : conditions, PDF, vérification publique sans données privées, révocation', async () => {
    const required = await makeQuiz({ requiredForCertificate: true }, [q.single!]);
    // Certificat désactivé par défaut.
    const off = await alice.post('/api/v1/learning/certificates', {
      courseSlug: slug,
      holderName: 'Alice Martin',
    });
    expect(off.body.code).toBe('certificate_not_eligible');
    expect(
      (await stranger.put(`/api/v1/authoring/courses/${courseId}/certificate`, { enabled: true }))
        .status,
    ).toBe(404);
    expect(
      (await owner.put(`/api/v1/authoring/courses/${courseId}/certificate`, { enabled: true }))
        .status,
    ).toBe(200);

    // Cours non terminé et quiz requis non réussi.
    const notYet = await alice.post('/api/v1/learning/certificates', {
      courseSlug: slug,
      holderName: 'Alice Martin',
    });
    expect(notYet.status).toBe(403);
    expect(notYet.body.code).toBe('certificate_not_eligible');
    // Le détail des conditions manquantes est donné par les activités du cours.
    const pending = await alice.get(`/api/v1/learning/courses/${slug}/activities`);
    expect(pending.body.certificate).toMatchObject({
      enabled: true,
      eligible: false,
      courseCompleted: false,
      missingQuizzes: [{ id: required }],
    });
    await alice.put(`/api/v1/learning/courses/${slug}/lessons/${lessonSlug}/progress`, {
      readPercent: 100,
      completed: true,
    });
    const a = await alice.post(`/api/v1/learning/quizzes/${required}/attempts`);
    await alice.put(`/api/v1/learning/attempts/${String(a.body.id)}/answers/${q.single}`, {
      answer: { optionId: 'a' },
    });
    expect(
      (await alice.post(`/api/v1/learning/attempts/${String(a.body.id)}/submit`)).body.passed,
    ).toBe(true);

    expect(
      (
        await alice.post('/api/v1/learning/certificates', {
          courseSlug: slug,
          holderName: '<script>',
        })
      ).body.code,
    ).toBe('invalid_certificate_name');
    const issued = await alice.post('/api/v1/learning/certificates', {
      courseSlug: slug,
      holderName: 'Alice  Martin-Dupré',
    });
    expect(issued.status).toBe(201);
    const code = String(issued.body.code);
    expect(code).toMatch(/^[A-Z2-7]{26}$/);
    expect(issued.body.holderName).toBe('Alice Martin-Dupré');
    // Idempotent : une seule délivrance par cours.
    expect(
      (
        await alice.post('/api/v1/learning/certificates', {
          courseSlug: slug,
          holderName: 'Autre Nom',
        })
      ).body.code,
    ).toBe(code);

    const pdf = await alice.get(`/api/v1/learning/certificates/${code}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect((await bob.get(`/api/v1/learning/certificates/${code}/pdf`)).status).toBe(404);

    const verify = await anon.get(`/api/v1/certificates/${code}`);
    expect(verify.status).toBe(200);
    expect(verify.body).toMatchObject({
      status: 'VALID',
      holderName: 'Alice Martin-Dupré',
      accredited: false,
    });
    expect(JSON.stringify(verify.body)).not.toContain('@');
    expect((await anon.get('/api/v1/certificates/AAAAAAAAAAAAAAAAAAAAAAAAAA')).status).toBe(404);
    expect((await anon.get('/api/v1/certificates/abc')).status).toBe(404);

    expect(
      (await owner.post(`/api/v1/admin/certificates/${code}/revoke`, { reason: 'Fraude' })).status,
    ).toBe(403);
    const revoked = await admin.post(`/api/v1/admin/certificates/${code}/revoke`, {
      reason: 'Fraude avérée',
    });
    expect(revoked.status).toBe(200);
    expect(
      (await admin.post(`/api/v1/admin/certificates/${code}/revoke`, { reason: 'Encore' })).body
        .code,
    ).toBe('already_revoked');
    const after = await anon.get(`/api/v1/certificates/${code}`);
    expect(after.body.status).toBe('REVOKED');
    expect(JSON.stringify(after.body)).not.toContain('Fraude');
    expect(
      await prisma.client.auditLog.count({ where: { action: 'certificate.revoked' } }),
    ).toBeGreaterThan(0);
  });

  it('statistiques pédagogiques : réelles et réservées à l’équipe du cours', async () => {
    expect((await stranger.get(`/api/v1/authoring/courses/${courseId}/stats`)).status).toBe(404);
    expect((await alice.get(`/api/v1/authoring/courses/${courseId}/stats`)).status).toBe(404);
    const stats = await owner.get(`/api/v1/authoring/courses/${courseId}/stats`);
    expect(stats.status).toBe(200);
    expect(stats.body).toMatchObject({
      enrollments: { active: 1, completed: 1, completionPercent: 50 },
      certificatesIssued: 1,
    });
    const quizzes = stats.body.quizzes as {
      attempts: number;
      questions: { successPercent: number }[];
    }[];
    expect(quizzes.reduce((s, x) => s + x.attempts, 0)).toBeGreaterThanOrEqual(5);
    const activities = await alice.get(`/api/v1/learning/courses/${slug}/activities`);
    expect(activities.body).toMatchObject({ enrolled: true });
    expect((activities.body.quizzes as unknown[]).length).toBeGreaterThan(0);
    const anonActivities = await new Client(app).get(`/api/v1/learning/courses/${slug}/activities`);
    expect(anonActivities.status).toBe(401);
  });
});
