import { Injectable } from '@nestjs/common';
import { scorePercent } from '@itcamp/content';
import type { AuthContext } from '../auth/auth.types';
import { CatalogService, isActiveEnrollment } from '../courses/catalog.service';
import { PrismaService } from '../database/prisma.service';
import { AssessmentAccess } from './access';
import { CertificateService } from './certificate.service';

/**
 * Statistiques pédagogiques (Phase 6) : calculées à la demande sur les données réelles, jamais estimées.
 * Pour l'équipe du cours : inscriptions, achèvement, réussite aux quiz et par question, soumissions.
 * Pour l'apprenant : activités du cours (quiz, devoirs) et état de son certificat.
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AssessmentAccess,
    private readonly catalog: CatalogService,
    private readonly certificates: CertificateService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  async courseStats(auth: AuthContext, courseId: string) {
    await this.access.team(auth, courseId);
    const [enrollments, quizzes, assignments, certificates] = await Promise.all([
      this.db.enrollment.groupBy({ by: ['status'], where: { courseId }, _count: { _all: true } }),
      this.db.quiz.findMany({
        where: { courseId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, title: true, isPublished: true, passPercent: true },
      }),
      this.db.assignment.findMany({
        where: { courseId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, title: true, submissions: { select: { status: true, userId: true } } },
      }),
      this.db.certificate.count({ where: { courseId } }),
    ]);
    const byStatus = Object.fromEntries(enrollments.map((e) => [e.status, e._count._all]));
    const active = byStatus.ACTIVE ?? 0;
    const completed = byStatus.COMPLETED ?? 0;

    const quizStats = [];
    for (const quiz of quizzes) {
      const attempts = await this.db.quizAttempt.findMany({
        where: { quizId: quiz.id, status: 'GRADED' },
        select: { id: true, userId: true, percent: true, passed: true },
      });
      const learners = new Set(attempts.map((a) => a.userId));
      const passedLearners = new Set(attempts.filter((a) => a.passed).map((a) => a.userId));
      // Analyse des erreurs : taux de réussite par question (points obtenus / points possibles).
      const perQuestion = attempts.length
        ? await this.db.$queryRaw<
            { item_key: string; earned: number; possible: number; answers: bigint }[]
          >`
            SELECT r.item_key,
                   COALESCE(SUM(r.points), 0)::float8 AS earned,
                   SUM((item ->> 'points')::int)::float8 AS possible,
                   COUNT(*) AS answers
            FROM quiz_attempts a
            JOIN quiz_responses r ON r.attempt_id = a.id
            JOIN LATERAL jsonb_array_elements(a.snapshot -> 'items') item ON item ->> 'key' = r.item_key
            WHERE a.quiz_id = ${quiz.id}::uuid AND a.status = 'GRADED'
            GROUP BY r.item_key`
        : [];
      const prompts = await this.db.question.findMany({
        where: { id: { in: perQuestion.map((q) => q.item_key) } },
        select: { id: true, prompt: true, type: true },
      });
      const promptOf = new Map(prompts.map((p) => [p.id, p]));
      quizStats.push({
        id: quiz.id,
        title: quiz.title,
        isPublished: quiz.isPublished,
        attempts: attempts.length,
        learners: learners.size,
        passedLearners: passedLearners.size,
        averagePercent: attempts.length
          ? Math.round(
              (attempts.reduce((s, a) => s + (a.percent ?? 0), 0) / attempts.length) * 10,
            ) / 10
          : null,
        pendingReview: await this.db.quizAttempt.count({
          where: { quizId: quiz.id, status: 'PENDING_REVIEW' },
        }),
        questions: perQuestion
          .map((q) => ({
            questionId: q.item_key,
            prompt: promptOf.get(q.item_key)?.prompt.slice(0, 200) ?? '',
            type: promptOf.get(q.item_key)?.type ?? null,
            answers: Number(q.answers),
            successPercent: scorePercent(q.earned, q.possible),
          }))
          .sort((a, b) => a.successPercent - b.successPercent),
      });
    }

    return {
      enrollments: {
        active,
        completed,
        withdrawn: byStatus.WITHDRAWN ?? 0,
        completionPercent:
          active + completed > 0 ? scorePercent(completed, active + completed) : null,
      },
      quizzes: quizStats,
      assignments: assignments.map((a) => ({
        id: a.id,
        title: a.title,
        learners: new Set(a.submissions.map((s) => s.userId)).size,
        toReview: a.submissions.filter((s) => s.status === 'SUBMITTED').length,
        accepted: a.submissions.filter((s) => s.status === 'ACCEPTED').length,
      })),
      certificatesIssued: certificates,
    };
  }

  /** Activités d'un cours pour l'apprenant connecté (visibles seulement s'il est inscrit). */
  async activities(auth: AuthContext, slug: string) {
    const live = await this.catalog.resolveLive(slug, auth);
    if (!isActiveEnrollment(live.enrollment)) {
      return { enrolled: false, quizzes: [], assignments: [], certificate: null };
    }
    const [quizzes, assignments, eligibility, certificate] = await Promise.all([
      this.db.quiz.findMany({
        where: { courseId: live.courseId, isPublished: true },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          timeLimitMinutes: true,
          maxAttempts: true,
          passPercent: true,
          requiredForCertificate: true,
          _count: { select: { questions: true } },
          attempts: {
            where: { userId: auth.userId },
            select: { status: true, percent: true, passed: true },
          },
        },
      }),
      this.db.assignment.findMany({
        where: { courseId: live.courseId, isPublished: true },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          title: true,
          kind: true,
          dueAt: true,
          submissions: {
            where: { userId: auth.userId },
            orderBy: { number: 'desc' },
            take: 1,
            select: { status: true },
          },
        },
      }),
      this.certificates.eligibility(auth.userId, live.courseId),
      this.db.certificate.findUnique({
        where: { userId_courseId: { userId: auth.userId, courseId: live.courseId } },
        select: { publicCode: true, revocation: { select: { revokedAt: true } } },
      }),
    ]);
    return {
      enrolled: true,
      quizzes: quizzes.map(({ _count, attempts, ...q }) => {
        const graded = attempts.filter((a) => a.percent !== null);
        return {
          ...q,
          questionCount: _count.questions,
          attemptsUsed: attempts.length,
          inProgress: attempts.some((a) => a.status === 'IN_PROGRESS'),
          pendingReview: attempts.some((a) => a.status === 'PENDING_REVIEW'),
          bestPercent: graded.length ? Math.max(...graded.map((a) => a.percent ?? 0)) : null,
          passed: attempts.some((a) => a.passed === true),
        };
      }),
      assignments: assignments.map(({ submissions, ...a }) => ({
        ...a,
        status: submissions[0]?.status ?? null,
      })),
      certificate: eligibility.enabled
        ? {
            ...eligibility,
            code: certificate?.publicCode ?? null,
            revoked: certificate?.revocation !== null && certificate !== null,
          }
        : null,
    };
  }
}
