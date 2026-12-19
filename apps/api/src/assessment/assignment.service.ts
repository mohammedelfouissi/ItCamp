import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { isGithubRepoUrl, rubricSchema, type Rubric } from '@itcamp/content';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { notFound } from '../courses/course-access';
import { PrismaService } from '../database/prisma.service';
import { MediaService } from '../media/media.service';
import { AssessmentAccess } from './access';
import type {
  AssignmentDto,
  ReviewDto,
  SubmissionUploadDto,
  SubmitDto,
  UpdateAssignmentDto,
} from './dto';
import { limitReached } from './quiz.service';

const LIMITS = { assignmentsPerCourse: 200, submissionsPerAssignment: 20 };

const invalidRubric = (detail: string) =>
  new BadRequestException({ message: `Grille invalide : ${detail}`, code: 'invalid_rubric' });

function parseRubric(value: unknown): Rubric {
  const parsed = rubricSchema.safeParse(value);
  if (!parsed.success) throw invalidRubric(parsed.error.issues[0]?.message ?? 'format');
  return parsed.data;
}

/**
 * Exercices, travaux pratiques et projets (FR-PRJ-1). Soumission par lien GitHub (vérifié sans requête serveur)
 * ou par fichier PDF passé par la chaîne d'analyse de la médiathèque (ClamAV, type réel). Corrections selon une
 * grille, feedback, historique en ajout seul. Le code soumis n'est jamais exécuté (ADR-0007).
 */
@Injectable()
export class AssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AssessmentAccess,
    private readonly media: MediaService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  // --- Équipe du cours ------------------------------------------------------------------------------------------

  async list(auth: AuthContext, courseId: string) {
    await this.access.team(auth, courseId);
    const rows = await this.db.assignment.findMany({
      where: { courseId },
      orderBy: { createdAt: 'asc' },
      include: { submissions: { where: { status: 'SUBMITTED' }, select: { id: true } } },
    });
    return { items: rows.map(({ submissions, ...a }) => ({ ...a, toReview: submissions.length })) };
  }

  async create(auth: AuthContext, courseId: string, dto: AssignmentDto, ctx: RequestContext) {
    await this.access.team(auth, courseId);
    const rubric = parseRubric(dto.rubric);
    if (dto.allowFile === false && dto.allowLink === false)
      throw invalidRubric('aucun mode de dépôt');
    const count = await this.db.assignment.count({ where: { courseId } });
    if (count >= LIMITS.assignmentsPerCourse) throw limitReached();
    const assignment = await this.db.assignment.create({
      data: {
        courseId,
        title: dto.title.trim(),
        instructions: dto.instructions.trim(),
        kind: dto.kind ?? 'EXERCISE',
        allowFile: dto.allowFile ?? true,
        allowLink: dto.allowLink ?? true,
        rubric: rubric,
        passPercent: dto.passPercent ?? 50,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        isPublished: dto.isPublished ?? false,
      },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'assignment.created',
        targetType: 'assignment',
        targetId: assignment.id,
        metadata: { courseId },
      },
      ctx,
    );
    return assignment;
  }

  private async loadForTeam(auth: AuthContext, id: string) {
    const assignment = await this.db.assignment.findUnique({ where: { id } });
    if (!assignment) throw notFound();
    await this.access.team(auth, assignment.courseId);
    return assignment;
  }

  async getForTeam(auth: AuthContext, id: string) {
    return this.loadForTeam(auth, id);
  }

  async update(auth: AuthContext, id: string, dto: UpdateAssignmentDto) {
    const current = await this.loadForTeam(auth, id);
    const rubric = dto.rubric !== undefined ? parseRubric(dto.rubric) : undefined;
    const allowFile = dto.allowFile ?? current.allowFile;
    const allowLink = dto.allowLink ?? current.allowLink;
    if (!allowFile && !allowLink) throw invalidRubric('aucun mode de dépôt');
    return this.db.assignment.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.instructions !== undefined ? { instructions: dto.instructions.trim() } : {}),
        ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
        allowFile,
        allowLink,
        ...(rubric ? { rubric: rubric } : {}),
        ...(dto.passPercent !== undefined ? { passPercent: dto.passPercent } : {}),
        ...(dto.dueAt !== undefined ? { dueAt: dto.dueAt ? new Date(dto.dueAt) : null } : {}),
        ...(dto.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
      },
    });
  }

  async remove(auth: AuthContext, id: string) {
    await this.loadForTeam(auth, id);
    const submissions = await this.db.submission.count({ where: { assignmentId: id } });
    if (submissions > 0) {
      throw new ConflictException({
        message: 'Des soumissions existent : dépubliez le devoir plutôt.',
        code: 'in_use',
      });
    }
    await this.db.assignment.delete({ where: { id } });
  }

  async submissionsForTeam(auth: AuthContext, assignmentId: string) {
    await this.loadForTeam(auth, assignmentId);
    const rows = await this.db.submission.findMany({
      where: { assignmentId },
      orderBy: [{ status: 'asc' }, { submittedAt: 'asc' }],
      take: 1000,
      include: {
        user: { select: { email: true, profile: { select: { displayName: true } } } },
        reviews: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { total: true, maxTotal: true },
        },
      },
    });
    return {
      items: rows.map(({ user, reviews, ...s }) => ({
        id: s.id,
        number: s.number,
        status: s.status,
        submittedAt: s.submittedAt,
        hasFile: s.mediaId !== null,
        githubUrl: s.githubUrl,
        learner: { email: user.email, displayName: user.profile?.displayName ?? null },
        lastScore: reviews[0] ?? null,
      })),
    };
  }

  private async submissionView(id: string) {
    const s = await this.db.submission.findUnique({
      where: { id },
      include: {
        assignment: true,
        media: { select: { status: true, originalName: true } },
        user: { select: { email: true, profile: { select: { displayName: true } } } },
        reviews: {
          orderBy: { createdAt: 'desc' },
          include: { reviewer: { select: { profile: { select: { displayName: true } } } } },
        },
      },
    });
    if (!s) throw notFound();
    return s;
  }

  private present(s: Awaited<ReturnType<AssignmentService['submissionView']>>) {
    return {
      id: s.id,
      assignmentId: s.assignmentId,
      number: s.number,
      status: s.status,
      submittedAt: s.submittedAt,
      githubUrl: s.githubUrl,
      comment: s.comment,
      file: s.media ? { name: s.media.originalName, status: s.media.status } : null,
      learner: { email: s.user.email, displayName: s.user.profile?.displayName ?? null },
      reviews: s.reviews.map((r) => ({
        id: r.id,
        decision: r.decision,
        scores: r.scores,
        total: r.total,
        maxTotal: r.maxTotal,
        feedback: r.feedback,
        createdAt: r.createdAt,
        reviewer: r.reviewer?.profile?.displayName ?? null,
      })),
    };
  }

  async submissionForTeam(auth: AuthContext, id: string) {
    const s = await this.submissionView(id);
    await this.access.team(auth, s.assignment.courseId);
    return { ...this.present(s), rubric: s.assignment.rubric, assignmentTitle: s.assignment.title };
  }

  async review(auth: AuthContext, submissionId: string, dto: ReviewDto, ctx: RequestContext) {
    const s = await this.submissionView(submissionId);
    await this.access.team(auth, s.assignment.courseId);
    const rubric = parseRubric(s.assignment.rubric);
    const scores: Record<string, number> = {};
    for (const criterion of rubric) {
      const value = dto.scores[criterion.id];
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > criterion.maxPoints
      ) {
        throw new BadRequestException({
          message: `Note invalide pour « ${criterion.title} » (0 à ${criterion.maxPoints}).`,
          code: 'invalid_grade',
        });
      }
      scores[criterion.id] = value;
    }
    if (Object.keys(dto.scores).some((k) => !(k in scores))) {
      throw new BadRequestException({ message: 'Critère inconnu.', code: 'invalid_grade' });
    }
    const total = Object.values(scores).reduce((a, b) => a + b, 0);
    const maxTotal = rubric.reduce((a, c) => a + c.maxPoints, 0);
    await this.db.$transaction([
      this.db.submissionReview.create({
        data: {
          submissionId,
          reviewerId: auth.userId,
          decision: dto.decision,
          scores,
          total,
          maxTotal,
          feedback: dto.feedback.trim(),
        },
      }),
      this.db.submission.update({ where: { id: submissionId }, data: { status: dto.decision } }),
    ]);
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'submission.reviewed',
        targetType: 'submission',
        targetId: submissionId,
        metadata: { decision: dto.decision, total, maxTotal },
      },
      ctx,
    );
    return this.submissionForTeam(auth, submissionId);
  }

  /** Lien de téléchargement signé et court du fichier soumis (équipe du cours ou auteur). */
  async submissionFile(auth: AuthContext, id: string) {
    const s = await this.submissionView(id);
    if (s.userId !== auth.userId) await this.access.team(auth, s.assignment.courseId);
    if (!s.mediaId) throw notFound();
    return this.media.signedFileUrl(s.mediaId);
  }

  // --- Apprenant ------------------------------------------------------------------------------------------------

  private async loadForLearner(auth: AuthContext, id: string) {
    const assignment = await this.db.assignment.findUnique({ where: { id } });
    if (!assignment || !assignment.isPublished) throw notFound();
    const course = await this.access.learner(auth, assignment.courseId);
    return { assignment, course };
  }

  async getForLearner(auth: AuthContext, id: string) {
    const { assignment, course } = await this.loadForLearner(auth, id);
    const mine = await this.db.submission.findMany({
      where: { assignmentId: id, userId: auth.userId },
      orderBy: { number: 'desc' },
      select: { id: true },
    });
    const submissions = await Promise.all(mine.map((m) => this.submissionView(m.id)));
    return {
      id: assignment.id,
      title: assignment.title,
      instructions: assignment.instructions,
      kind: assignment.kind,
      allowFile: assignment.allowFile,
      allowLink: assignment.allowLink,
      rubric: assignment.rubric,
      passPercent: assignment.passPercent,
      dueAt: assignment.dueAt,
      course: { slug: course.slug, title: course.title },
      submissions: submissions.map((s) => this.present(s)),
    };
  }

  /** Envoi d'un PDF pour une soumission : même chaîne que la médiathèque (quarantaine, ClamAV, type réel). */
  async createUpload(auth: AuthContext, id: string, dto: SubmissionUploadDto, ctx: RequestContext) {
    const { assignment } = await this.loadForLearner(auth, id);
    if (!assignment.allowFile) throw notFound();
    return this.media.createUpload(
      auth,
      {
        kind: 'DOCUMENT',
        title: `Soumission — ${assignment.title}`.slice(0, 160),
        fileName: dto.fileName,
        contentType: dto.contentType,
        size: dto.size,
      },
      ctx,
    );
  }

  async completeUpload(auth: AuthContext, id: string, mediaId: string) {
    await this.loadForLearner(auth, id);
    return this.media.complete(auth, mediaId);
  }

  async submit(auth: AuthContext, id: string, dto: SubmitDto, ctx: RequestContext) {
    const { assignment } = await this.loadForLearner(auth, id);
    const githubUrl = dto.githubUrl?.trim() || null;
    const mediaId = dto.mediaId ?? null;
    if (!githubUrl && !mediaId) {
      throw new BadRequestException({
        message: 'Ajoutez un lien ou un fichier.',
        code: 'empty_submission',
      });
    }
    if (githubUrl && (!assignment.allowLink || !isGithubRepoUrl(githubUrl))) {
      throw new BadRequestException({
        message: 'Lien attendu : https://github.com/<compte>/<dépôt>.',
        code: 'invalid_github_url',
      });
    }
    if (mediaId) {
      if (!assignment.allowFile) throw notFound();
      const asset = await this.db.mediaAsset.findUnique({ where: { id: mediaId } });
      // Seul un fichier de l'apprenant, sain et analysé, peut être soumis.
      if (!asset || asset.ownerId !== auth.userId || asset.kind !== 'DOCUMENT') throw notFound();
      if (asset.status !== 'AVAILABLE') {
        throw new ConflictException({
          message: 'Fichier pas encore disponible.',
          code: 'media_not_ready',
        });
      }
    }
    const previous = await this.db.submission.findFirst({
      where: { assignmentId: id, userId: auth.userId },
      orderBy: { number: 'desc' },
      select: { number: true, status: true },
    });
    if (previous?.status === 'ACCEPTED') {
      throw new ConflictException({ message: 'Travail déjà validé.', code: 'already_accepted' });
    }
    if ((previous?.number ?? 0) >= LIMITS.submissionsPerAssignment) throw limitReached();
    const submission = await this.db.submission.create({
      data: {
        assignmentId: id,
        userId: auth.userId,
        number: (previous?.number ?? 0) + 1,
        githubUrl,
        mediaId,
        comment: dto.comment?.trim() ?? '',
      },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'submission.created',
        targetType: 'submission',
        targetId: submission.id,
        metadata: { assignmentId: id, number: submission.number },
      },
      ctx,
    );
    return this.present(await this.submissionView(submission.id));
  }
}
