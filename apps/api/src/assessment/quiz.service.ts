import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  canRevealAnswers,
  correctAnswerOf,
  gradeAnswer,
  MANUAL_TYPES,
  parseAnswer,
  publicView,
  questionSpecSchema,
  roundPoints,
  scorePercent,
  type Difficulty,
  type PublicQuestionView,
  type QuestionSpec,
  type QuestionType,
} from '@itcamp/content';
import type { Prisma, QuizAttempt } from '@itcamp/database';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { isUniqueViolation, notFound } from '../courses/course-access';
import { PrismaService } from '../database/prisma.service';
import { AssessmentAccess, lessonIndex } from './access';
import type {
  GradeAttemptDto,
  QuestionDto,
  QuestionQueryDto,
  QuizDto,
  UpdateQuestionDto,
  UpdateQuizDto,
} from './dto';

/** Délai de grâce après l'échéance (latence réseau) avant de refuser une réponse. */
const GRACE_MS = 5000;
export const QUIZ_LIMITS = {
  questionsPerCourse: 2000,
  quizzesPerCourse: 200,
  questionsPerQuiz: 200,
};

/** Question figée dans une tentative : la clé (`spec`) reste côté serveur. */
interface AttemptItem {
  key: string;
  type: QuestionType;
  prompt: string;
  points: number;
  difficulty: Difficulty;
  lessonId: string | null;
  explanation: string;
  spec: QuestionSpec;
  view: PublicQuestionView;
}
interface AttemptSnapshot {
  quizTitle: string;
  passPercent: number;
  items: AttemptItem[];
}

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const invalidQuestion = (detail: string) =>
  new BadRequestException({ message: `Question invalide : ${detail}`, code: 'invalid_question' });

function parseSpec(type: QuestionType, spec: unknown): QuestionSpec {
  const parsed = questionSpecSchema.safeParse({ ...(spec as object), type });
  if (!parsed.success) throw invalidQuestion(parsed.error.issues[0]?.message ?? 'format');
  return parsed.data;
}

/**
 * Quiz (FR-ASM-1/2/3) : banque de questions et quiz gérés par l'équipe du cours ; tentatives des apprenants
 * inscrits avec instantané figé, réponses enregistrées au fil de l'eau, échéance contrôlée par le serveur, score
 * calculé côté serveur, corrigés révélés selon la politique du quiz, correction manuelle des questions ouvertes.
 */
@Injectable()
export class QuizService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AssessmentAccess,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  // --- Banque de questions --------------------------------------------------------------------------------------

  async listQuestions(auth: AuthContext, courseId: string, query: QuestionQueryDto) {
    await this.access.team(auth, courseId);
    const items = await this.db.question.findMany({
      where: {
        courseId,
        ...(query.type ? { type: query.type } : {}),
        ...(query.difficulty ? { difficulty: query.difficulty } : {}),
        archivedAt: query.archived === 'true' ? { not: null } : null,
      },
      orderBy: { createdAt: 'desc' },
      take: QUIZ_LIMITS.questionsPerCourse,
      include: { _count: { select: { quizzes: true } } },
    });
    return {
      items: items.map(({ _count, ...q }) => ({ ...q, usedInQuizzes: _count.quizzes })),
    };
  }

  private async assertLesson(courseId: string, lessonId: string | null | undefined) {
    if (!lessonId) return;
    const found = await this.db.lesson.count({ where: { id: lessonId, module: { courseId } } });
    if (!found) throw invalidQuestion('leçon inconnue pour ce cours');
  }

  async createQuestion(auth: AuthContext, courseId: string, dto: QuestionDto) {
    await this.access.team(auth, courseId);
    const spec = parseSpec(dto.type, dto.spec);
    await this.assertLesson(courseId, dto.lessonId);
    const count = await this.db.question.count({ where: { courseId } });
    if (count >= QUIZ_LIMITS.questionsPerCourse) throw limitReached();
    return this.db.question.create({
      data: {
        courseId,
        type: dto.type,
        difficulty: dto.difficulty ?? 'MEDIUM',
        prompt: dto.prompt.trim(),
        explanation: dto.explanation?.trim() ?? '',
        points: dto.points ?? 1,
        spec: spec,
        lessonId: dto.lessonId ?? null,
        createdById: auth.userId,
      },
    });
  }

  private async loadQuestion(auth: AuthContext, id: string) {
    const question = await this.db.question.findUnique({ where: { id } });
    if (!question) throw notFound();
    await this.access.team(auth, question.courseId);
    return question;
  }

  async updateQuestion(auth: AuthContext, id: string, dto: UpdateQuestionDto) {
    const question = await this.loadQuestion(auth, id);
    const spec = parseSpec(dto.type, dto.spec);
    await this.assertLesson(question.courseId, dto.lessonId);
    // Les tentatives déjà commencées gardent leur copie figée : modifier la question ne change pas leurs notes.
    return this.db.question.update({
      where: { id },
      data: {
        type: dto.type,
        difficulty: dto.difficulty ?? question.difficulty,
        prompt: dto.prompt.trim(),
        explanation: dto.explanation?.trim() ?? '',
        points: dto.points ?? question.points,
        spec: spec,
        lessonId: dto.lessonId ?? null,
        ...(dto.archived === undefined
          ? {}
          : { archivedAt: dto.archived ? (question.archivedAt ?? new Date()) : null }),
      },
    });
  }

  async deleteQuestion(auth: AuthContext, id: string) {
    await this.loadQuestion(auth, id);
    const used = await this.db.quizQuestion.count({ where: { questionId: id } });
    if (used > 0) {
      throw new ConflictException({
        message: 'Question utilisée par un quiz : archivez-la plutôt.',
        code: 'in_use',
      });
    }
    await this.db.question.delete({ where: { id } });
  }

  // --- Quiz (équipe du cours) -----------------------------------------------------------------------------------

  async listQuizzes(auth: AuthContext, courseId: string) {
    await this.access.team(auth, courseId);
    const quizzes = await this.db.quiz.findMany({
      where: { courseId },
      orderBy: { createdAt: 'asc' },
      include: {
        _count: { select: { questions: true, attempts: true } },
        attempts: { where: { status: 'PENDING_REVIEW' }, select: { id: true } },
      },
    });
    return {
      items: quizzes.map(({ _count, attempts, ...q }) => ({
        ...q,
        questionCount: _count.questions,
        attemptCount: _count.attempts,
        pendingReview: attempts.length,
      })),
    };
  }

  async createQuiz(auth: AuthContext, courseId: string, dto: QuizDto, ctx: RequestContext) {
    await this.access.team(auth, courseId);
    const count = await this.db.quiz.count({ where: { courseId } });
    if (count >= QUIZ_LIMITS.quizzesPerCourse) throw limitReached();
    const quiz = await this.db.quiz.create({
      data: {
        courseId,
        title: dto.title.trim(),
        description: dto.description?.trim() ?? '',
        timeLimitMinutes: dto.timeLimitMinutes ?? null,
        maxAttempts: dto.maxAttempts ?? null,
        shuffleQuestions: dto.shuffleQuestions ?? false,
        shuffleOptions: dto.shuffleOptions ?? false,
        passPercent: dto.passPercent ?? 70,
        revealPolicy: dto.revealPolicy ?? 'AFTER_SUBMIT',
        requiredForCertificate: dto.requiredForCertificate ?? false,
        isPublished: false,
      },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'quiz.created',
        targetType: 'quiz',
        targetId: quiz.id,
        metadata: { courseId },
      },
      ctx,
    );
    return quiz;
  }

  private async loadQuizForTeam(auth: AuthContext, id: string) {
    const quiz = await this.db.quiz.findUnique({ where: { id } });
    if (!quiz) throw notFound();
    await this.access.team(auth, quiz.courseId);
    return quiz;
  }

  async quizForTeam(auth: AuthContext, id: string) {
    const quiz = await this.loadQuizForTeam(auth, id);
    const questions = await this.db.quizQuestion.findMany({
      where: { quizId: id },
      orderBy: { position: 'asc' },
      include: { question: true },
    });
    return { ...quiz, questions: questions.map((q) => q.question) };
  }

  async updateQuiz(auth: AuthContext, id: string, dto: UpdateQuizDto, ctx: RequestContext) {
    const quiz = await this.loadQuizForTeam(auth, id);
    if (dto.isPublished === true) {
      const count = await this.db.quizQuestion.count({ where: { quizId: id } });
      if (count === 0) {
        throw new BadRequestException({
          message: 'Ajoutez au moins une question avant de publier le quiz.',
          code: 'quiz_empty',
        });
      }
    }
    const updated = await this.db.quiz.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.timeLimitMinutes !== undefined ? { timeLimitMinutes: dto.timeLimitMinutes } : {}),
        ...(dto.maxAttempts !== undefined ? { maxAttempts: dto.maxAttempts } : {}),
        ...(dto.shuffleQuestions !== undefined ? { shuffleQuestions: dto.shuffleQuestions } : {}),
        ...(dto.shuffleOptions !== undefined ? { shuffleOptions: dto.shuffleOptions } : {}),
        ...(dto.passPercent !== undefined ? { passPercent: dto.passPercent } : {}),
        ...(dto.revealPolicy !== undefined ? { revealPolicy: dto.revealPolicy } : {}),
        ...(dto.requiredForCertificate !== undefined
          ? { requiredForCertificate: dto.requiredForCertificate }
          : {}),
        ...(dto.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
      },
    });
    if (dto.isPublished !== undefined && dto.isPublished !== quiz.isPublished) {
      await this.audit.record(
        {
          actorId: auth.userId,
          action: dto.isPublished ? 'quiz.published' : 'quiz.unpublished',
          targetType: 'quiz',
          targetId: id,
        },
        ctx,
      );
    }
    return updated;
  }

  async setQuizQuestions(auth: AuthContext, id: string, questionIds: string[]) {
    const quiz = await this.loadQuizForTeam(auth, id);
    if (new Set(questionIds).size !== questionIds.length) throw invalidQuestion('doublon');
    const found = await this.db.question.count({
      where: { id: { in: questionIds }, courseId: quiz.courseId, archivedAt: null },
    });
    if (found !== questionIds.length) throw invalidQuestion('question inconnue ou archivée');
    if (quiz.isPublished && questionIds.length === 0) {
      throw new BadRequestException({
        message: 'Un quiz publié garde au moins une question.',
        code: 'quiz_empty',
      });
    }
    await this.db.$transaction([
      this.db.quizQuestion.deleteMany({ where: { quizId: id } }),
      this.db.quizQuestion.createMany({
        data: questionIds.map((questionId, position) => ({ quizId: id, questionId, position })),
      }),
    ]);
    return this.quizForTeam(auth, id);
  }

  async deleteQuiz(auth: AuthContext, id: string, ctx: RequestContext) {
    await this.loadQuizForTeam(auth, id);
    const attempts = await this.db.quizAttempt.count({ where: { quizId: id } });
    if (attempts > 0) {
      throw new ConflictException({
        message: 'Ce quiz a des tentatives : dépubliez-le plutôt (historique conservé).',
        code: 'in_use',
      });
    }
    await this.db.quiz.delete({ where: { id } });
    await this.audit.record(
      { actorId: auth.userId, action: 'quiz.deleted', targetType: 'quiz', targetId: id },
      ctx,
    );
  }

  // --- Passage (apprenant) --------------------------------------------------------------------------------------

  private async loadQuizForLearner(auth: AuthContext, id: string) {
    const quiz = await this.db.quiz.findUnique({ where: { id } });
    if (!quiz || !quiz.isPublished) throw notFound();
    const course = await this.access.learner(auth, quiz.courseId);
    return { quiz, course };
  }

  /** Quiz vu par l'apprenant : réglages, nombre de questions et historique de ses tentatives. */
  async quizForLearner(auth: AuthContext, id: string) {
    const { quiz, course } = await this.loadQuizForLearner(auth, id);
    await this.finalizeExpired(auth.userId, id);
    const [questionCount, attempts] = await Promise.all([
      this.db.quizQuestion.count({ where: { quizId: id } }),
      this.db.quizAttempt.findMany({
        where: { quizId: id, userId: auth.userId },
        orderBy: { number: 'desc' },
        select: {
          id: true,
          number: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          deadlineAt: true,
          score: true,
          maxScore: true,
          percent: true,
          passed: true,
        },
      }),
    ]);
    return {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      course: { slug: course.slug, title: course.title },
      questionCount,
      timeLimitMinutes: quiz.timeLimitMinutes,
      maxAttempts: quiz.maxAttempts,
      passPercent: quiz.passPercent,
      revealPolicy: quiz.revealPolicy,
      requiredForCertificate: quiz.requiredForCertificate,
      attemptsUsed: attempts.length,
      canStart:
        questionCount > 0 &&
        (attempts.some((a) => a.status === 'IN_PROGRESS') ||
          quiz.maxAttempts === null ||
          attempts.length < quiz.maxAttempts),
      attempts,
    };
  }

  async start(auth: AuthContext, quizId: string, ctx: RequestContext) {
    const { quiz } = await this.loadQuizForLearner(auth, quizId);
    await this.finalizeExpired(auth.userId, quizId);
    const current = await this.db.quizAttempt.findFirst({
      where: { quizId, userId: auth.userId, status: 'IN_PROGRESS' },
    });
    if (current) return this.attemptView(auth, current.id);

    const used = await this.db.quizAttempt.count({ where: { quizId, userId: auth.userId } });
    if (quiz.maxAttempts !== null && used >= quiz.maxAttempts) {
      throw new ConflictException({
        message: 'Nombre maximal de tentatives atteint.',
        code: 'attempts_exhausted',
      });
    }
    const links = await this.db.quizQuestion.findMany({
      where: { quizId },
      orderBy: { position: 'asc' },
      include: { question: true },
    });
    if (links.length === 0) throw notFound();
    const ordered = quiz.shuffleQuestions ? shuffle(links) : links;
    const items: AttemptItem[] = ordered.map(({ question: q }) => {
      const spec = parseSpec(q.type, q.spec);
      return {
        key: q.id,
        type: q.type,
        prompt: q.prompt,
        points: q.points,
        difficulty: q.difficulty,
        lessonId: q.lessonId,
        explanation: q.explanation,
        spec,
        view: publicView(spec, shuffle, quiz.shuffleOptions),
      };
    });
    const snapshot: AttemptSnapshot = {
      quizTitle: quiz.title,
      passPercent: quiz.passPercent,
      items,
    };
    const now = new Date();
    try {
      const attempt = await this.db.quizAttempt.create({
        data: {
          quizId,
          userId: auth.userId,
          number: used + 1,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          startedAt: now,
          deadlineAt: quiz.timeLimitMinutes
            ? new Date(now.getTime() + quiz.timeLimitMinutes * 60_000)
            : null,
          maxScore: items.reduce((sum, i) => sum + i.points, 0),
        },
      });
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'quiz.attempt_started',
          targetType: 'quiz_attempt',
          targetId: attempt.id,
          metadata: { quizId, number: attempt.number },
        },
        ctx,
      );
      return this.attemptView(auth, attempt.id);
    } catch (error) {
      // Démarrage concurrent : l'index unique partiel garantit une seule tentative en cours.
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.db.quizAttempt.findFirst({
        where: { quizId, userId: auth.userId, status: 'IN_PROGRESS' },
      });
      if (!existing) throw error;
      return this.attemptView(auth, existing.id);
    }
  }

  /** Tentative de l'utilisateur courant uniquement (IDOR : 404 sinon). */
  private async ownAttempt(auth: AuthContext, id: string) {
    const attempt = await this.db.quizAttempt.findUnique({ where: { id } });
    if (!attempt || attempt.userId !== auth.userId) throw notFound();
    return attempt;
  }

  private isExpired(attempt: Pick<QuizAttempt, 'deadlineAt'>, now = Date.now()) {
    return attempt.deadlineAt !== null && now > attempt.deadlineAt.getTime() + GRACE_MS;
  }

  async saveAnswer(auth: AuthContext, attemptId: string, itemKey: string, answer: unknown) {
    const attempt = await this.ownAttempt(auth, attemptId);
    if (attempt.status !== 'IN_PROGRESS') throw attemptClosed();
    if (this.isExpired(attempt)) {
      await this.finalize(attempt.id);
      throw new ConflictException({ message: 'Temps écoulé.', code: 'attempt_expired' });
    }
    const snapshot = attempt.snapshot as unknown as AttemptSnapshot;
    const item = snapshot.items.find((i) => i.key === itemKey);
    if (!item) throw notFound();
    const parsed = parseAnswer(item.type, answer);
    if (!parsed) {
      throw new BadRequestException({ message: 'Réponse mal formée.', code: 'invalid_answer' });
    }
    await this.db.quizResponse.upsert({
      where: { attemptId_itemKey: { attemptId, itemKey } },
      create: { attemptId, itemKey, answer: parsed },
      update: { answer: parsed },
    });
    return { saved: true };
  }

  async submit(auth: AuthContext, attemptId: string, ctx: RequestContext) {
    const attempt = await this.ownAttempt(auth, attemptId);
    if (attempt.status === 'IN_PROGRESS') {
      await this.finalize(attempt.id);
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'quiz.attempt_submitted',
          targetType: 'quiz_attempt',
          targetId: attempt.id,
        },
        ctx,
      );
    }
    return this.attemptView(auth, attemptId);
  }

  /** Termine les tentatives dont l'échéance est passée (correction avec les réponses enregistrées). */
  private async finalizeExpired(userId: string, quizId: string) {
    const open = await this.db.quizAttempt.findMany({
      where: { quizId, userId, status: 'IN_PROGRESS', deadlineAt: { not: null } },
      select: { id: true, deadlineAt: true },
    });
    for (const a of open) if (this.isExpired(a)) await this.finalize(a.id);
  }

  /** Correction automatique côté serveur, sur l'instantané figé ; idempotente. */
  private async finalize(attemptId: string) {
    await this.db.$transaction(async (tx) => {
      const attempt = await tx.quizAttempt.findUnique({ where: { id: attemptId } });
      if (!attempt || attempt.status !== 'IN_PROGRESS') return;
      const snapshot = attempt.snapshot as unknown as AttemptSnapshot;
      const responses = await tx.quizResponse.findMany({ where: { attemptId } });
      const byKey = new Map(responses.map((r) => [r.itemKey, r]));
      let pending = false;
      for (const item of snapshot.items) {
        const response = byKey.get(item.key);
        const { fraction } = gradeAnswer(item.spec, response?.answer ?? undefined);
        if (fraction === null) pending = true;
        const points = fraction === null ? null : roundPoints(fraction * item.points);
        await tx.quizResponse.upsert({
          where: { attemptId_itemKey: { attemptId, itemKey: item.key } },
          create: {
            attemptId,
            itemKey: item.key,
            answer: undefined,
            autoFraction: fraction,
            points,
          },
          update: { autoFraction: fraction, points },
        });
      }
      const now = new Date();
      if (pending) {
        await tx.quizAttempt.update({
          where: { id: attemptId },
          data: { status: 'PENDING_REVIEW', submittedAt: now },
        });
      } else {
        await this.writeFinalScore(tx, attemptId, snapshot, now, now);
      }
    });
  }

  private async writeFinalScore(
    tx: Prisma.TransactionClient,
    attemptId: string,
    snapshot: AttemptSnapshot,
    submittedAt: Date,
    gradedAt: Date,
  ) {
    const responses = await tx.quizResponse.findMany({ where: { attemptId } });
    const max = snapshot.items.reduce((s, i) => s + i.points, 0);
    const score = roundPoints(responses.reduce((s, r) => s + (r.points ?? 0), 0));
    const percent = scorePercent(score, max);
    await tx.quizAttempt.update({
      where: { id: attemptId },
      data: {
        status: 'GRADED',
        submittedAt,
        gradedAt,
        score,
        percent,
        passed: percent >= snapshot.passPercent,
      },
    });
  }

  /** Vue d'une tentative pour son auteur : questions sans clé tant qu'elle est en cours, résultat ensuite. */
  async attemptView(auth: AuthContext, attemptId: string) {
    let attempt = await this.ownAttempt(auth, attemptId);
    if (attempt.status === 'IN_PROGRESS' && this.isExpired(attempt)) {
      await this.finalize(attempt.id);
      attempt = await this.ownAttempt(auth, attemptId);
    }
    const quiz = await this.db.quiz.findUnique({ where: { id: attempt.quizId } });
    if (!quiz) throw notFound();
    const snapshot = attempt.snapshot as unknown as AttemptSnapshot;
    const responses = await this.db.quizResponse.findMany({ where: { attemptId } });
    const byKey = new Map(responses.map((r) => [r.itemKey, r]));
    const base = {
      id: attempt.id,
      quiz: { id: quiz.id, title: snapshot.quizTitle },
      number: attempt.number,
      status: attempt.status,
      startedAt: attempt.startedAt,
      deadlineAt: attempt.deadlineAt,
      submittedAt: attempt.submittedAt,
      maxScore: attempt.maxScore,
      passPercent: snapshot.passPercent,
    };
    if (attempt.status === 'IN_PROGRESS') {
      return {
        ...base,
        serverNow: new Date(),
        items: snapshot.items.map((i) => ({
          key: i.key,
          type: i.type,
          prompt: i.prompt,
          points: i.points,
          view: i.view,
          answer: byKey.get(i.key)?.answer ?? null,
        })),
      };
    }
    const attemptsUsed = await this.db.quizAttempt.count({
      where: { quizId: quiz.id, userId: auth.userId },
    });
    const bestPassed =
      (await this.db.quizAttempt.count({
        where: { quizId: quiz.id, userId: auth.userId, passed: true },
      })) > 0;
    const reveal = canRevealAnswers(quiz.revealPolicy, {
      passed: bestPassed,
      attemptsUsed,
      maxAttempts: quiz.maxAttempts,
    });
    const course = await this.access.learner(auth, quiz.courseId).catch(() => null);
    const lessons = course
      ? lessonIndex(course.snapshot)
      : new Map<string, { slug: string; title: string }>();
    const items = snapshot.items.map((i) => {
      const r = byKey.get(i.key);
      const earned = r?.points ?? null;
      const status =
        earned === null
          ? 'pending'
          : earned >= i.points
            ? 'correct'
            : earned > 0
              ? 'partial'
              : 'incorrect';
      return {
        key: i.key,
        type: i.type,
        prompt: i.prompt,
        difficulty: i.difficulty,
        view: i.view,
        answer: r?.answer ?? null,
        maxPoints: i.points,
        points: earned,
        status,
        feedback: r?.feedback ?? null,
        ...(reveal ? { explanation: i.explanation, correct: correctAnswerOf(i.spec) } : {}),
      };
    });
    // Analyse des erreurs : réussite par difficulté et leçons à revoir pour les questions manquées.
    const byDifficulty: Record<string, { earned: number; max: number }> = {};
    const toReview = new Map<string, { slug: string; title: string }>();
    for (const i of snapshot.items) {
      const earned = byKey.get(i.key)?.points;
      const bucket = (byDifficulty[i.difficulty] ??= { earned: 0, max: 0 });
      bucket.max += i.points;
      bucket.earned = roundPoints(bucket.earned + (earned ?? 0));
      if (earned !== null && earned !== undefined && earned < i.points && i.lessonId) {
        const lesson = lessons.get(i.lessonId);
        if (lesson) toReview.set(lesson.slug, lesson);
      }
    }
    return {
      ...base,
      score: attempt.score,
      percent: attempt.percent,
      passed: attempt.passed,
      reveal,
      items,
      analysis: {
        byDifficulty,
        recommendations: course
          ? [...toReview.values()].map((l) => ({
              courseSlug: course.slug,
              lessonSlug: l.slug,
              title: l.title,
            }))
          : [],
      },
    };
  }

  /** Leçons à revoir dans un cours : questions manquées de la dernière tentative corrigée de chaque quiz. */
  async lessonsToReview(auth: AuthContext, courseId: string): Promise<string[]> {
    const attempts = await this.db.quizAttempt.findMany({
      where: { userId: auth.userId, status: 'GRADED', quiz: { courseId } },
      orderBy: { number: 'desc' },
      distinct: ['quizId'],
      select: { snapshot: true, responses: { select: { itemKey: true, points: true } } },
    });
    const missed = new Map<string, number>();
    for (const attempt of attempts) {
      const points = new Map(attempt.responses.map((r) => [r.itemKey, r.points ?? 0]));
      for (const item of (attempt.snapshot as unknown as AttemptSnapshot).items) {
        const lost = item.points - (points.get(item.key) ?? 0);
        if (item.lessonId && lost > 0)
          missed.set(item.lessonId, (missed.get(item.lessonId) ?? 0) + lost);
      }
    }
    return [...missed].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }

  // --- Correction manuelle (équipe du cours) ----------------------------------------------------------------------

  async listAttempts(auth: AuthContext, quizId: string, status?: string) {
    await this.loadQuizForTeam(auth, quizId);
    const rows = await this.db.quizAttempt.findMany({
      where: {
        quizId,
        ...(status
          ? { status: status as QuizAttempt['status'] }
          : { status: { not: 'IN_PROGRESS' } }),
      },
      orderBy: { submittedAt: 'asc' },
      take: 500,
      select: {
        id: true,
        number: true,
        status: true,
        submittedAt: true,
        score: true,
        maxScore: true,
        percent: true,
        passed: true,
        user: { select: { email: true, profile: { select: { displayName: true } } } },
      },
    });
    return {
      items: rows.map(({ user, ...a }) => ({
        ...a,
        learner: { email: user.email, displayName: user.profile?.displayName ?? null },
      })),
    };
  }

  /** Tentative complète pour le correcteur : réponses, points automatiques et clé de correction. */
  async attemptForGrader(auth: AuthContext, attemptId: string) {
    const attempt = await this.db.quizAttempt.findUnique({
      where: { id: attemptId },
      include: { user: { select: { email: true, profile: { select: { displayName: true } } } } },
    });
    if (!attempt) throw notFound();
    await this.loadQuizForTeam(auth, attempt.quizId);
    if (attempt.status === 'IN_PROGRESS') throw notFound();
    const snapshot = attempt.snapshot as unknown as AttemptSnapshot;
    const responses = await this.db.quizResponse.findMany({ where: { attemptId } });
    const byKey = new Map(responses.map((r) => [r.itemKey, r]));
    return {
      id: attempt.id,
      quizId: attempt.quizId,
      number: attempt.number,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      score: attempt.score,
      maxScore: attempt.maxScore,
      percent: attempt.percent,
      passed: attempt.passed,
      learner: {
        email: attempt.user.email,
        displayName: attempt.user.profile?.displayName ?? null,
      },
      items: snapshot.items.map((i) => {
        const r = byKey.get(i.key);
        return {
          key: i.key,
          type: i.type,
          prompt: i.prompt,
          maxPoints: i.points,
          manual: MANUAL_TYPES.has(i.type),
          view: i.view,
          spec: i.spec,
          answer: r?.answer ?? null,
          points: r?.points ?? null,
          feedback: r?.feedback ?? null,
        };
      }),
    };
  }

  async grade(auth: AuthContext, attemptId: string, dto: GradeAttemptDto, ctx: RequestContext) {
    const attempt = await this.db.quizAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt) throw notFound();
    await this.loadQuizForTeam(auth, attempt.quizId);
    if (attempt.status === 'IN_PROGRESS') throw notFound();
    const snapshot = attempt.snapshot as unknown as AttemptSnapshot;
    const items = new Map(snapshot.items.map((i) => [i.key, i]));
    for (const g of dto.grades) {
      const item = items.get(g.itemKey);
      if (!item) throw notFound();
      if (g.points > item.points) {
        throw new BadRequestException({
          message: 'Points supérieurs au barème de la question.',
          code: 'invalid_grade',
        });
      }
    }
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      for (const g of dto.grades) {
        await tx.quizResponse.upsert({
          where: { attemptId_itemKey: { attemptId, itemKey: g.itemKey } },
          create: {
            attemptId,
            itemKey: g.itemKey,
            points: roundPoints(g.points),
            feedback: g.feedback?.trim() || null,
            gradedById: auth.userId,
            gradedAt: now,
          },
          update: {
            points: roundPoints(g.points),
            feedback: g.feedback?.trim() || null,
            gradedById: auth.userId,
            gradedAt: now,
          },
        });
      }
      const responses = await tx.quizResponse.findMany({ where: { attemptId } });
      const done = snapshot.items.every((i) =>
        responses.some((r) => r.itemKey === i.key && r.points !== null),
      );
      if (done)
        await this.writeFinalScore(tx, attemptId, snapshot, attempt.submittedAt ?? now, now);
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'quiz.attempt_graded',
        targetType: 'quiz_attempt',
        targetId: attemptId,
        metadata: { items: dto.grades.length },
      },
      ctx,
    );
    return this.attemptForGrader(auth, attemptId);
  }
}

export const limitReached = () =>
  new ConflictException({ message: 'Limite atteinte.', code: 'limit_reached' });

const attemptClosed = () =>
  new ConflictException({ message: 'Cette tentative est terminée.', code: 'attempt_closed' });
