import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { completionPercent } from '@itcamp/content';
import type { LessonProgress, Prisma } from '@itcamp/database';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { CatalogService, isActiveEnrollment, type LiveCourse } from '../courses/catalog.service';
import { canEditWorkingCopy, isUniqueViolation, notFound } from '../courses/course-access';
import type { CourseSnapshot } from '../courses/snapshot';
import { PrismaService } from '../database/prisma.service';
import type {
  CreateBookmarkDto,
  CreateNoteDto,
  NoteExportQueryDto,
  NoteQueryDto,
  ProgressDto,
} from './dto';

/** Limites par utilisateur (protection contre l'abus de stockage). */
export const LIMITS = { notesPerCourse: 1000, bookmarks: 1000, collections: 50 } as const;

interface FlatLesson {
  id: string;
  slug: string;
  title: string;
  moduleTitle: string;
  blockIds: Set<string>;
}

function flatLessons(snapshot: CourseSnapshot): FlatLesson[] {
  return snapshot.modules.flatMap((m) =>
    m.lessons.map((l) => ({
      id: l.id,
      slug: l.slug,
      title: l.title,
      moduleTitle: m.title,
      blockIds: new Set(l.content.map((b) => b.id)),
    })),
  );
}

const limitReached = () =>
  new ConflictException({ message: 'Limite atteinte.', code: 'limit_reached' });

/** Horodatage vidéo lisible (1:05, 1:02:03) pour l'export des notes. */
function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * Expérience apprenant (FR-LRN-1 à 4) : inscriptions, progression, notes privées, favoris et collections.
 * Toutes les données sont filtrées par l'utilisateur connecté ; aucun identifiant fourni par le client ne
 * permet d'atteindre les données d'un autre (requêtes toujours bornées par `userId`).
 */
@Injectable()
export class LearningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  // --- Inscriptions -------------------------------------------------------------------------------------------

  async enroll(auth: AuthContext, courseSlug: string) {
    const live = await this.catalog.resolveLive(courseSlug, auth);
    if (isActiveEnrollment(live.enrollment)) return this.courseProgress(auth, courseSlug);
    if (live.visibility !== 'PUBLIC' && live.visibility !== 'UNLISTED') {
      throw new ForbiddenException({
        message: 'L’inscription à ce cours se fait sur invitation.',
        code: 'enrollment_closed',
      });
    }
    await this.db.enrollment.upsert({
      where: { userId_courseId: { userId: auth.userId, courseId: live.courseId } },
      create: { userId: auth.userId, courseId: live.courseId, source: 'SELF' },
      update: { status: 'ACTIVE', completedAt: null, lastActivityAt: new Date() },
    });
    await this.syncCompletion(live.courseId, auth.userId, live.snapshot);
    return this.courseProgress(auth, courseSlug);
  }

  async withdraw(auth: AuthContext, courseSlug: string): Promise<void> {
    const updated = await this.db.enrollment.updateMany({
      where: { userId: auth.userId, course: { slug: courseSlug }, status: { not: 'WITHDRAWN' } },
      data: { status: 'WITHDRAWN', completedAt: null },
    });
    if (updated.count === 0) throw notFound();
  }

  /** Statut de l'inscription selon les leçons de l'instantané en ligne (une nouvelle leçon rouvre le cours). */
  private async syncCompletion(courseId: string, userId: string, snapshot: CourseSnapshot) {
    const enrollment = await this.db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true, status: true, completedAt: true },
    });
    if (!enrollment || enrollment.status === 'WITHDRAWN') return;
    const ids = flatLessons(snapshot).map((l) => l.id);
    const done = await this.db.lessonProgress.count({
      where: { enrollmentId: enrollment.id, status: 'COMPLETED', lessonId: { in: ids } },
    });
    const complete = ids.length > 0 && done === ids.length;
    if (complete !== (enrollment.status === 'COMPLETED')) {
      await this.db.enrollment.update({
        where: { id: enrollment.id },
        data: complete
          ? { status: 'COMPLETED', completedAt: new Date() }
          : { status: 'ACTIVE', completedAt: null },
      });
    }
  }

  async courseProgress(auth: AuthContext, courseSlug: string) {
    const live = await this.catalog.resolveLive(courseSlug, auth);
    const lessons = flatLessons(live.snapshot);
    const enrollment = isActiveEnrollment(live.enrollment)
      ? await this.db.enrollment.findUnique({
          where: { id: live.enrollment?.id },
          select: {
            status: true,
            enrolledAt: true,
            completedAt: true,
            lastLessonId: true,
            source: true,
            progress: true,
          },
        })
      : null;
    if (!enrollment) {
      return { enrolled: false, status: null, percent: 0, resume: null, lessons: {} };
    }
    const bySlug: Record<
      string,
      Pick<LessonProgress, 'status' | 'readPercent' | 'videoSeconds'>
    > = {};
    let completed = 0;
    for (const lesson of lessons) {
      const row = enrollment.progress.find((p) => p.lessonId === lesson.id);
      if (!row) continue;
      bySlug[lesson.slug] = {
        status: row.status,
        readPercent: row.readPercent,
        videoSeconds: row.videoSeconds,
      };
      if (row.status === 'COMPLETED') completed++;
    }
    const resume =
      lessons.find(
        (l) => l.id === enrollment.lastLessonId && bySlug[l.slug]?.status !== 'COMPLETED',
      ) ??
      lessons.find((l) => bySlug[l.slug]?.status !== 'COMPLETED') ??
      null;
    return {
      enrolled: true,
      status: enrollment.status,
      source: enrollment.source,
      enrolledAt: enrollment.enrolledAt,
      completedAt: enrollment.completedAt,
      percent: completionPercent(completed, lessons.length),
      completedLessons: completed,
      totalLessons: lessons.length,
      resume: resume ? { slug: resume.slug, title: resume.title } : null,
      lessons: bySlug,
    };
  }

  /**
   * Progression d'une leçon (FR-LRN-2) : part lue (maximum atteint), position vidéo, terminée ou non.
   * Réservée aux inscrits ; la leçon doit appartenir à l'instantané en ligne.
   */
  async updateProgress(
    auth: AuthContext,
    courseSlug: string,
    lessonSlug: string,
    dto: ProgressDto,
  ) {
    const live = await this.catalog.resolveLive(courseSlug, auth);
    this.catalog.assertCanReadLessons(auth, live);
    if (!isActiveEnrollment(live.enrollment) || !live.enrollment) {
      throw new ConflictException({
        message: 'Inscrivez-vous au cours pour suivre votre progression.',
        code: 'not_enrolled',
      });
    }
    const lesson = flatLessons(live.snapshot).find((l) => l.slug === lessonSlug);
    if (!lesson) throw notFound();
    const enrollmentId = live.enrollment.id;
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      const current = await tx.lessonProgress.findUnique({
        where: { enrollmentId_lessonId: { enrollmentId, lessonId: lesson.id } },
      });
      const status =
        dto.completed === true
          ? 'COMPLETED'
          : dto.completed === false
            ? 'IN_PROGRESS'
            : (current?.status ?? 'IN_PROGRESS');
      const data = {
        status,
        readPercent: Math.max(current?.readPercent ?? 0, dto.readPercent ?? 0),
        videoSeconds: dto.videoSeconds ?? current?.videoSeconds ?? 0,
        completedAt: status === 'COMPLETED' ? (current?.completedAt ?? now) : null,
      } satisfies Prisma.LessonProgressUpdateInput;
      await tx.lessonProgress.upsert({
        where: { enrollmentId_lessonId: { enrollmentId, lessonId: lesson.id } },
        create: { enrollmentId, lessonId: lesson.id, ...data },
        update: data,
      });
      await tx.enrollment.update({
        where: { id: enrollmentId },
        data: { lastActivityAt: now, lastLessonId: lesson.id },
      });
    });
    await this.syncCompletion(live.courseId, auth.userId, live.snapshot);
    return this.courseProgress(auth, courseSlug);
  }

  /** Tableau de bord « Reprendre » (FR-LRN-1) : inscriptions récentes, progression et leçon à reprendre. */
  async dashboard(auth: AuthContext) {
    const enrollments = await this.db.enrollment.findMany({
      where: { userId: auth.userId, status: { not: 'WITHDRAWN' } },
      orderBy: { lastActivityAt: 'desc' },
      take: 100,
      select: {
        courseId: true,
        status: true,
        enrolledAt: true,
        lastActivityAt: true,
        lastLessonId: true,
        course: { select: { withdrawnAt: true } },
        progress: { select: { lessonId: true, status: true } },
      },
    });
    const publications = await this.catalog.livePublications(
      enrollments.filter((e) => !e.course.withdrawnAt).map((e) => e.courseId),
    );
    const items = [];
    let completedLessons = 0;
    for (const e of enrollments) {
      const live = publications.get(e.courseId);
      if (!live) continue;
      const lessons = flatLessons(live.snapshot);
      const done = new Set(
        e.progress.filter((p) => p.status === 'COMPLETED').map((p) => p.lessonId),
      );
      const completed = lessons.filter((l) => done.has(l.id)).length;
      completedLessons += completed;
      const resume =
        lessons.find((l) => l.id === e.lastLessonId && !done.has(l.id)) ??
        lessons.find((l) => !done.has(l.id)) ??
        null;
      const c = live.snapshot.course;
      items.push({
        course: { slug: c.slug, title: c.title, subtitle: c.subtitle, level: c.level },
        status: e.status,
        percent: completionPercent(completed, lessons.length),
        completedLessons: completed,
        totalLessons: lessons.length,
        resume: resume ? { slug: resume.slug, title: resume.title } : null,
        enrolledAt: e.enrolledAt,
        lastActivityAt: e.lastActivityAt,
      });
    }
    return {
      items,
      stats: {
        active: items.filter((i) => i.status === 'ACTIVE').length,
        completed: items.filter((i) => i.status === 'COMPLETED').length,
        completedLessons,
      },
    };
  }

  // --- Accès accordé par l'équipe du cours (RESTRICTED, PRIVATE) ----------------------------------------------

  private async assertCourseTeam(auth: AuthContext, courseId: string) {
    const course = await this.db.course.findUnique({
      where: { id: courseId },
      select: { id: true, ownerId: true, status: true },
    });
    if (!course || !canEditWorkingCopy(auth, course)) throw notFound();
    return course;
  }

  async listGranted(auth: AuthContext, courseId: string) {
    await this.assertCourseTeam(auth, courseId);
    const rows = await this.db.enrollment.findMany({
      where: { courseId, source: 'GRANTED' },
      orderBy: { enrolledAt: 'desc' },
      take: 500,
      select: {
        id: true,
        status: true,
        enrolledAt: true,
        user: { select: { email: true, profile: { select: { displayName: true } } } },
      },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        status: r.status,
        enrolledAt: r.enrolledAt,
        email: r.user.email,
        displayName: r.user.profile?.displayName ?? null,
      })),
    };
  }

  async grant(auth: AuthContext, courseId: string, email: string, ctx: RequestContext) {
    await this.assertCourseTeam(auth, courseId);
    const user = await this.db.user.findFirst({
      where: { email, status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException({
        message: 'Aucun compte actif ne correspond à cette adresse.',
        code: 'user_not_found',
      });
    }
    const enrollment = await this.db.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      create: { userId: user.id, courseId, source: 'GRANTED', grantedById: auth.userId },
      update: {
        status: 'ACTIVE',
        completedAt: null,
        source: 'GRANTED',
        grantedById: auth.userId,
      },
      select: { id: true },
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'enrollment.granted',
        targetType: 'enrollment',
        targetId: enrollment.id,
        metadata: { courseId },
      },
      ctx,
    );
    return enrollment;
  }

  async revoke(auth: AuthContext, courseId: string, enrollmentId: string, ctx: RequestContext) {
    await this.assertCourseTeam(auth, courseId);
    const updated = await this.db.enrollment.updateMany({
      where: { id: enrollmentId, courseId },
      data: { status: 'WITHDRAWN', completedAt: null },
    });
    if (updated.count === 0) throw notFound();
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'enrollment.revoked',
        targetType: 'enrollment',
        targetId: enrollmentId,
        metadata: { courseId },
      },
      ctx,
    );
  }

  // --- Notes privées (FR-LRN-3) -------------------------------------------------------------------------------

  /** Titres de cours et de leçons des notes, lus dans les instantanés en ligne (cache par requête). */
  private describer() {
    const cache = new Map<string, Awaited<ReturnType<CatalogService['liveSnapshotById']>>>();
    return async (courseId: string, lessonId: string | null) => {
      if (!cache.has(courseId)) cache.set(courseId, await this.catalog.liveSnapshotById(courseId));
      const live = cache.get(courseId);
      if (!live) return { course: null, lesson: null };
      const lesson = lessonId ? flatLessons(live.snapshot).find((l) => l.id === lessonId) : null;
      return {
        course: { slug: live.snapshot.course.slug, title: live.snapshot.course.title },
        lesson: lesson ? { slug: lesson.slug, title: lesson.title } : null,
      };
    };
  }

  private async noteWhere(auth: AuthContext, query: NoteQueryDto | NoteExportQueryDto) {
    const where: Prisma.NoteWhereInput = { userId: auth.userId };
    if (query.course) where.course = { slug: query.course };
    if ('lesson' in query && query.lesson && query.course) {
      const course = await this.db.course.findUnique({
        where: { slug: query.course },
        select: { id: true },
      });
      const live = course ? await this.catalog.liveSnapshotById(course.id) : null;
      const lesson = live ? flatLessons(live.snapshot).find((l) => l.slug === query.lesson) : null;
      where.lessonId = lesson?.id ?? '00000000-0000-4000-8000-000000000000';
    }
    if ('q' in query && query.q) where.body = { contains: query.q, mode: 'insensitive' };
    return where;
  }

  async listNotes(auth: AuthContext, query: NoteQueryDto) {
    const where = await this.noteWhere(auth, query);
    const [total, rows] = await Promise.all([
      this.db.note.count({ where }),
      this.db.note.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: query.offset ?? 0,
        take: query.limit ?? 50,
      }),
    ]);
    const describe = this.describer();
    const items = [];
    for (const n of rows) {
      items.push({
        id: n.id,
        body: n.body,
        blockId: n.blockId,
        videoSeconds: n.videoSeconds,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        ...(await describe(n.courseId, n.lessonId)),
      });
    }
    return { items, total };
  }

  async createNote(auth: AuthContext, dto: CreateNoteDto) {
    const live = await this.catalog.resolveLive(dto.courseSlug, auth);
    this.catalog.assertCanReadLessons(auth, live);
    let lessonId: string | null = null;
    if (dto.lessonSlug) {
      const lesson = flatLessons(live.snapshot).find((l) => l.slug === dto.lessonSlug);
      if (!lesson) throw notFound();
      if (dto.blockId && !lesson.blockIds.has(dto.blockId)) {
        throw new BadRequestException({ message: 'Section inconnue.', code: 'invalid_anchor' });
      }
      lessonId = lesson.id;
    } else if (dto.blockId || dto.videoSeconds !== undefined) {
      throw new BadRequestException({
        message: 'Une section ou un instant vidéo se rattache à une leçon.',
        code: 'invalid_anchor',
      });
    }
    const count = await this.db.note.count({
      where: { userId: auth.userId, courseId: live.courseId },
    });
    if (count >= LIMITS.notesPerCourse) throw limitReached();
    const note = await this.db.note.create({
      data: {
        userId: auth.userId,
        courseId: live.courseId,
        lessonId,
        blockId: dto.blockId ?? null,
        videoSeconds: dto.videoSeconds ?? null,
        body: dto.body,
      },
    });
    const describe = this.describer();
    return { ...note, ...(await describe(note.courseId, note.lessonId)) };
  }

  async updateNote(auth: AuthContext, id: string, body: string) {
    const updated = await this.db.note.updateMany({
      where: { id, userId: auth.userId },
      data: { body },
    });
    if (updated.count === 0) throw notFound();
    return this.db.note.findUniqueOrThrow({ where: { id } });
  }

  async deleteNote(auth: AuthContext, id: string): Promise<void> {
    const deleted = await this.db.note.deleteMany({ where: { id, userId: auth.userId } });
    if (deleted.count === 0) throw notFound();
  }

  /** Export des notes de l'utilisateur (JSON ou Markdown), regroupées par cours puis par leçon. */
  async exportNotes(auth: AuthContext, query: NoteExportQueryDto) {
    const where = await this.noteWhere(auth, query);
    const rows = await this.db.note.findMany({
      where,
      orderBy: [
        { courseId: 'asc' },
        { lessonId: 'asc' },
        { videoSeconds: 'asc' },
        { createdAt: 'asc' },
      ],
      take: 10_000,
    });
    const describe = this.describer();
    const notes = [];
    for (const n of rows) {
      const where_ = await describe(n.courseId, n.lessonId);
      notes.push({
        course: where_.course?.title ?? '—',
        lesson: where_.lesson?.title ?? null,
        videoSeconds: n.videoSeconds,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
      });
    }
    if (query.format !== 'markdown') return { kind: 'json' as const, body: { notes } };
    const lines = ['# Mes notes ItCamp', ''];
    let course: string | null = null;
    let lesson: string | null | undefined;
    for (const n of notes) {
      if (n.course !== course) {
        course = n.course;
        lesson = undefined;
        lines.push(`## ${course}`, '');
      }
      if (n.lesson !== lesson) {
        lesson = n.lesson;
        lines.push(`### ${lesson ?? 'Notes sur le cours'}`, '');
      }
      const prefix = n.videoSeconds !== null ? `[${clock(n.videoSeconds)}] ` : '';
      lines.push(`- ${prefix}${n.body.replace(/\r?\n/g, '\n  ')}`, '');
    }
    return { kind: 'markdown' as const, body: `${lines.join('\n').trimEnd()}\n` };
  }

  // --- Favoris et collections (FR-LRN-4) ----------------------------------------------------------------------

  async listBookmarks(auth: AuthContext) {
    const [collections, bookmarks] = await Promise.all([
      this.db.collection.findMany({
        where: { userId: auth.userId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, _count: { select: { bookmarks: true } } },
      }),
      this.db.bookmark.findMany({
        where: { userId: auth.userId },
        orderBy: { createdAt: 'desc' },
        take: LIMITS.bookmarks,
      }),
    ]);
    const describe = this.describer();
    const items = [];
    for (const b of bookmarks) {
      const target = await describe(b.courseId, b.lessonKey || null);
      // Un cours retiré ou une leçon supprimée depuis restent listés pour pouvoir être retirés.
      items.push({
        id: b.id,
        collectionId: b.collectionId,
        createdAt: b.createdAt,
        available: target.course !== null && (b.lessonKey === '' || target.lesson !== null),
        ...target,
      });
    }
    return {
      collections: collections.map((c) => ({ id: c.id, name: c.name, count: c._count.bookmarks })),
      items,
    };
  }

  private async assertOwnCollection(auth: AuthContext, collectionId: string | null | undefined) {
    if (!collectionId) return;
    const found = await this.db.collection.count({
      where: { id: collectionId, userId: auth.userId },
    });
    if (found === 0) throw notFound();
  }

  async createBookmark(auth: AuthContext, dto: CreateBookmarkDto) {
    const live: LiveCourse = await this.catalog.resolveLive(dto.courseSlug, auth);
    let lessonKey = '';
    if (dto.lessonSlug) {
      const lesson = flatLessons(live.snapshot).find((l) => l.slug === dto.lessonSlug);
      if (!lesson) throw notFound();
      lessonKey = lesson.id;
    }
    await this.assertOwnCollection(auth, dto.collectionId);
    const existing = await this.db.bookmark.findUnique({
      where: {
        userId_courseId_lessonKey: { userId: auth.userId, courseId: live.courseId, lessonKey },
      },
      select: { id: true },
    });
    if (
      !existing &&
      (await this.db.bookmark.count({ where: { userId: auth.userId } })) >= LIMITS.bookmarks
    ) {
      throw limitReached();
    }
    return this.db.bookmark.upsert({
      where: {
        userId_courseId_lessonKey: { userId: auth.userId, courseId: live.courseId, lessonKey },
      },
      create: {
        userId: auth.userId,
        courseId: live.courseId,
        lessonKey,
        collectionId: dto.collectionId ?? null,
      },
      update: dto.collectionId !== undefined ? { collectionId: dto.collectionId } : {},
      select: { id: true, collectionId: true },
    });
  }

  async moveBookmark(auth: AuthContext, id: string, collectionId: string | null) {
    await this.assertOwnCollection(auth, collectionId);
    const updated = await this.db.bookmark.updateMany({
      where: { id, userId: auth.userId },
      data: { collectionId },
    });
    if (updated.count === 0) throw notFound();
    return { id, collectionId };
  }

  async deleteBookmark(auth: AuthContext, id: string): Promise<void> {
    const deleted = await this.db.bookmark.deleteMany({ where: { id, userId: auth.userId } });
    if (deleted.count === 0) throw notFound();
  }

  async createCollection(auth: AuthContext, name: string) {
    if (
      (await this.db.collection.count({ where: { userId: auth.userId } })) >= LIMITS.collections
    ) {
      throw limitReached();
    }
    try {
      return await this.db.collection.create({
        data: { userId: auth.userId, name },
        select: { id: true, name: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ message: 'Ce nom est déjà utilisé.', code: 'name_taken' });
      }
      throw error;
    }
  }

  async renameCollection(auth: AuthContext, id: string, name: string) {
    try {
      const updated = await this.db.collection.updateMany({
        where: { id, userId: auth.userId },
        data: { name },
      });
      if (updated.count === 0) throw notFound();
      return { id, name };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ message: 'Ce nom est déjà utilisé.', code: 'name_taken' });
      }
      throw error;
    }
  }

  async deleteCollection(auth: AuthContext, id: string): Promise<void> {
    // Les favoris de la collection sont conservés, hors collection (ON DELETE SET NULL).
    const deleted = await this.db.collection.deleteMany({ where: { id, userId: auth.userId } });
    if (deleted.count === 0) throw notFound();
  }
}
