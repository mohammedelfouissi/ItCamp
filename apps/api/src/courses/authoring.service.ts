import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '@itcamp/database';
import {
  availableTransitions,
  blocksToMarkdown,
  canTransition,
  effectiveStatus,
  lessonContentSchema,
  mediaIdsOf,
  slugify,
  type ContentBlock,
  type CourseStatus,
} from '@itcamp/content';
import { MediaService } from '../media/media.service';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { PrismaService } from '../database/prisma.service';
import {
  assertEditable,
  assertReadable,
  canEditWorkingCopy,
  isUniqueViolation,
  notFound,
  versionConflict,
  type CourseAccessRow,
} from './course-access';
import type {
  CreateCourseDto,
  TransitionDto,
  UpdateCourseDto,
  UpdateLessonDto,
  UpdateModuleDto,
  UpdateStructureDto,
} from './dto';
import { indexPublication } from './search-index';
import type { CourseSnapshot } from './snapshot';

type Tx = Prisma.TransactionClient;

const ACCESS_SELECT = { id: true, ownerId: true, status: true } as const;
const MAX_MODULES = 100;
const MAX_LESSONS_PER_COURSE = 500;

const slugTaken = () =>
  new ConflictException({ message: 'Ce slug est déjà utilisé.', code: 'slug_taken' });

/** Contenu déjà validé à l'écriture (CHECK tableau en base) : lecture seule des références de médias. */
function parseStoredContent(content: unknown): ContentBlock[] {
  return Array.isArray(content) ? (content as ContentBlock[]) : [];
}

function parseContent(content: unknown): ContentBlock[] {
  const result = lessonContentSchema.safeParse(content);
  if (!result.success) {
    throw new BadRequestException({
      message: result.error.issues.slice(0, 20).map((i) => `${i.path.join('.')} : ${i.message}`),
      code: 'invalid_content',
    });
  }
  return result.data;
}

/** Copie de travail des cours : métadonnées, structure, leçons, versions et cycle de publication. */
@Injectable()
export class AuthoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  private async access(courseId: string): Promise<CourseAccessRow | null> {
    return this.db.course.findUnique({ where: { id: courseId }, select: ACCESS_SELECT });
  }

  /**
   * Toute modification d'un cours publié le repasse en brouillon : la version publiée reste en ligne
   * jusqu'à la prochaine publication. Incrémente la version du cours.
   */
  private async touch(tx: Tx, course: CourseAccessRow, actorId: string): Promise<number> {
    const updated = await tx.course.update({
      where: { id: course.id },
      data: {
        version: { increment: 1 },
        ...(course.status === 'PUBLISHED' ? { status: 'DRAFT' } : {}),
      },
      select: { version: true },
    });
    if (course.status === 'PUBLISHED') {
      await tx.courseStatusChange.create({
        data: {
          courseId: course.id,
          fromStatus: 'PUBLISHED',
          toStatus: 'DRAFT',
          actorId,
          comment: 'Modification après publication',
        },
      });
    }
    return updated.version;
  }

  // --- Cours ---

  async list(auth: AuthContext, scope: 'mine' | 'all', status?: CourseStatus) {
    const seeAll =
      scope === 'all' &&
      (auth.permissions.has('course:review') || auth.permissions.has('course:publish'));
    const rows = await this.db.course.findMany({
      where: { ...(seeAll ? {} : { ownerId: auth.userId }), ...(status ? { status } : {}) },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        visibility: true,
        publishAt: true,
        updatedAt: true,
        ownerId: true,
        owner: { select: { profile: { select: { displayName: true } } } },
        _count: { select: { lessons: true, publications: true } },
      },
    });
    return {
      items: rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        status: effectiveStatus(c.status, c.publishAt),
        visibility: c.visibility,
        updatedAt: c.updatedAt,
        isOwner: c.ownerId === auth.userId,
        ownerName: c.owner.profile?.displayName ?? null,
        lessonCount: c._count.lessons,
        publicationCount: c._count.publications,
      })),
    };
  }

  async create(auth: AuthContext, dto: CreateCourseDto, ctx: RequestContext) {
    const slug = dto.slug ?? slugify(dto.title);
    if (!slug) throw new BadRequestException({ message: 'Slug invalide.', code: 'invalid_slug' });
    try {
      return await this.db.$transaction(async (tx) => {
        const course = await tx.course.create({
          data: { title: dto.title.trim(), slug, ownerId: auth.userId },
          select: { id: true, slug: true },
        });
        await this.audit.record(
          {
            actorId: auth.userId,
            action: 'course.created',
            targetType: 'course',
            targetId: course.id,
            metadata: { slug },
          },
          ctx,
          tx,
        );
        return course;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken();
      throw error;
    }
  }

  async detail(auth: AuthContext, courseId: string) {
    const access = assertReadable(auth, await this.access(courseId));
    const course = await this.db.course.findUniqueOrThrow({
      where: { id: courseId },
      include: {
        categories: { select: { categoryId: true } },
        tags: { select: { tagId: true } },
        owner: { select: { profile: { select: { displayName: true } } } },
        modules: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            title: true,
            summary: true,
            lessons: {
              orderBy: { position: 'asc' },
              select: { id: true, slug: true, title: true, estimatedMinutes: true, version: true },
            },
          },
        },
        statusChanges: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: {
            fromStatus: true,
            toStatus: true,
            comment: true,
            createdAt: true,
            actor: { select: { profile: { select: { displayName: true } } } },
          },
        },
        publications: {
          orderBy: { number: 'desc' },
          take: 10,
          select: { number: true, liveFrom: true, createdAt: true },
        },
      },
    });
    const isOwner = course.ownerId === auth.userId;
    const status = effectiveStatus(course.status, course.publishAt);
    return {
      id: course.id,
      slug: course.slug,
      title: course.title,
      subtitle: course.subtitle,
      description: course.description,
      level: course.level,
      language: course.language,
      objectives: course.objectives,
      prerequisites: course.prerequisites,
      estimatedMinutes: course.estimatedMinutes,
      visibility: course.visibility,
      status,
      publishAt: course.publishAt,
      withdrawnAt: course.withdrawnAt,
      version: course.version,
      domainId: course.domainId,
      categoryIds: course.categories.map((c) => c.categoryId),
      tagIds: course.tags.map((t) => t.tagId),
      ownerName: course.owner.profile?.displayName ?? null,
      isOwner,
      canEdit: canEditWorkingCopy(auth, access),
      transitions: availableTransitions(status, { isOwner, permissions: auth.permissions }),
      modules: course.modules,
      history: course.statusChanges.map((h) => ({
        from: h.fromStatus,
        to: h.toStatus,
        comment: h.comment,
        at: h.createdAt,
        actorName: h.actor?.profile?.displayName ?? null,
      })),
      publications: course.publications,
    };
  }

  async update(auth: AuthContext, courseId: string, dto: UpdateCourseDto) {
    const course = assertEditable(auth, await this.access(courseId));
    const { expectedVersion, categoryIds, tagIds, domainId, ...fields } = dto;
    if (fields.slug !== undefined) {
      const current = await this.db.course.findUniqueOrThrow({
        where: { id: courseId },
        select: { slug: true, _count: { select: { publications: true } } },
      });
      if (current.slug !== fields.slug && current._count.publications > 0)
        throw new ConflictException({
          message: 'Le slug d’un cours publié ne change plus (liens stables).',
          code: 'slug_locked',
        });
    }
    try {
      return await this.db.$transaction(async (tx) => {
        // Verrou optimiste : la mise à jour ne s'applique que si la version n'a pas changé.
        const res = await tx.course.updateMany({
          where: { id: courseId, version: expectedVersion },
          data: {
            ...fields,
            ...(domainId !== undefined ? { domainId } : {}),
          },
        });
        if (res.count === 0) {
          const current = await tx.course.findUniqueOrThrow({
            where: { id: courseId },
            select: { version: true },
          });
          throw versionConflict(current.version);
        }
        if (categoryIds) {
          await tx.courseCategory.deleteMany({ where: { courseId } });
          await tx.courseCategory.createMany({
            data: [...new Set(categoryIds)].map((categoryId) => ({ courseId, categoryId })),
          });
        }
        if (tagIds) {
          await tx.courseTag.deleteMany({ where: { courseId } });
          await tx.courseTag.createMany({
            data: [...new Set(tagIds)].map((tagId) => ({ courseId, tagId })),
          });
        }
        return { version: await this.touch(tx, course, auth.userId) };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken();
      if ((error as { code?: unknown }).code === 'P2003')
        throw new BadRequestException({
          message: 'Domaine, catégorie ou tag inconnu.',
          code: 'invalid_reference',
        });
      throw error;
    }
  }

  // --- Structure ---

  async addModule(auth: AuthContext, courseId: string, title: string) {
    const course = assertEditable(auth, await this.access(courseId));
    return this.db.$transaction(async (tx) => {
      const count = await tx.module.count({ where: { courseId } });
      if (count >= MAX_MODULES)
        throw new BadRequestException({ message: 'Trop de modules.', code: 'limit_reached' });
      const last = await tx.module.findFirst({
        where: { courseId },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
      const created = await tx.module.create({
        data: { courseId, title: title.trim(), position: (last?.position ?? -1) + 1 },
        select: { id: true, title: true },
      });
      return { ...created, courseVersion: await this.touch(tx, course, auth.userId) };
    });
  }

  private async moduleCourse(moduleId: string) {
    const mod = await this.db.module.findUnique({
      where: { id: moduleId },
      select: { course: { select: ACCESS_SELECT } },
    });
    return mod?.course ?? null;
  }

  async updateModule(auth: AuthContext, moduleId: string, dto: UpdateModuleDto) {
    const course = assertEditable(auth, await this.moduleCourse(moduleId));
    return this.db.$transaction(async (tx) => {
      await tx.module.update({ where: { id: moduleId }, data: dto });
      return { courseVersion: await this.touch(tx, course, auth.userId) };
    });
  }

  async deleteModule(auth: AuthContext, moduleId: string) {
    const course = assertEditable(auth, await this.moduleCourse(moduleId));
    return this.db.$transaction(async (tx) => {
      await tx.module.delete({ where: { id: moduleId } });
      return { courseVersion: await this.touch(tx, course, auth.userId) };
    });
  }

  /**
   * Réordonnancement des modules et des leçons, y compris le déplacement d'une leçon entre modules
   * (FR-CMS-6). Le client envoie la structure complète ; elle doit contenir exactement les éléments existants.
   */
  async updateStructure(auth: AuthContext, courseId: string, dto: UpdateStructureDto) {
    const course = assertEditable(auth, await this.access(courseId));
    return this.db.$transaction(async (tx) => {
      const current = await tx.course.findUniqueOrThrow({
        where: { id: courseId },
        select: {
          version: true,
          modules: { select: { id: true } },
          lessons: { select: { id: true } },
        },
      });
      if (current.version !== dto.expectedVersion) throw versionConflict(current.version);
      const moduleIds = dto.modules.map((m) => m.id);
      const lessonIds = dto.modules.flatMap((m) => m.lessonIds);
      const sameSet = (a: string[], b: string[]) =>
        a.length === b.length && new Set(a).size === a.length && b.every((id) => a.includes(id));
      if (
        !sameSet(
          moduleIds,
          current.modules.map((m) => m.id),
        ) ||
        !sameSet(
          lessonIds,
          current.lessons.map((l) => l.id),
        )
      ) {
        throw new BadRequestException({
          message: 'La structure envoyée ne correspond pas au cours.',
          code: 'invalid_structure',
        });
      }
      // Positions temporaires négatives pour éviter les collisions avec les contraintes d'unicité.
      await tx.$executeRaw`UPDATE modules SET position = -position - 1 WHERE course_id = ${courseId}::uuid`;
      await tx.$executeRaw`UPDATE lessons SET position = -position - 1 WHERE course_id = ${courseId}::uuid`;
      for (const [position, mod] of dto.modules.entries()) {
        await tx.module.update({ where: { id: mod.id }, data: { position } });
        for (const [lessonPosition, lessonId] of mod.lessonIds.entries()) {
          await tx.lesson.update({
            where: { id: lessonId },
            data: { moduleId: mod.id, position: lessonPosition },
          });
        }
      }
      return { version: await this.touch(tx, course, auth.userId) };
    });
  }

  // --- Leçons ---

  async addLesson(auth: AuthContext, moduleId: string, title: string) {
    const course = assertEditable(auth, await this.moduleCourse(moduleId));
    try {
      return await this.db.$transaction(async (tx) => {
        const count = await tx.lesson.count({ where: { courseId: course.id } });
        if (count >= MAX_LESSONS_PER_COURSE)
          throw new BadRequestException({ message: 'Trop de leçons.', code: 'limit_reached' });
        const last = await tx.lesson.findFirst({
          where: { moduleId },
          orderBy: { position: 'desc' },
          select: { position: true },
        });
        const base = slugify(title) || 'lecon';
        const taken = await tx.lesson.findMany({
          where: { courseId: course.id, slug: { startsWith: base } },
          select: { slug: true },
        });
        const used = new Set(taken.map((l) => l.slug));
        let slug = base;
        for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
        const lesson = await tx.lesson.create({
          data: {
            courseId: course.id,
            moduleId,
            title: title.trim(),
            slug,
            position: (last?.position ?? -1) + 1,
            updatedById: auth.userId,
          },
          select: { id: true, slug: true, title: true, version: true },
        });
        return { ...lesson, courseVersion: await this.touch(tx, course, auth.userId) };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken();
      throw error;
    }
  }

  private async lessonCourse(lessonId: string) {
    const lesson = await this.db.lesson.findUnique({
      where: { id: lessonId },
      select: { course: { select: ACCESS_SELECT } },
    });
    return lesson?.course ?? null;
  }

  async getLesson(auth: AuthContext, lessonId: string) {
    const course = assertReadable(auth, await this.lessonCourse(lessonId));
    const lesson = await this.db.lesson.findUniqueOrThrow({
      where: { id: lessonId },
      select: {
        id: true,
        slug: true,
        title: true,
        estimatedMinutes: true,
        content: true,
        version: true,
        updatedAt: true,
        moduleId: true,
        course: { select: { id: true, title: true, slug: true } },
      },
    });
    return {
      ...lesson,
      canEdit: canEditWorkingCopy(auth, course) && ['DRAFT', 'PUBLISHED'].includes(course.status),
    };
  }

  /** Enregistrement (autosave inclus) avec détection de conflits et historique (FR-CMS-8). */
  async updateLesson(auth: AuthContext, lessonId: string, dto: UpdateLessonDto) {
    const course = assertEditable(auth, await this.lessonCourse(lessonId));
    const content = dto.content !== undefined ? parseContent(dto.content) : undefined;
    if (content !== undefined) {
      // Seuls les médias nouvellement ajoutés sont contrôlés : une leçon co-éditée garde ses médias existants.
      const previous = await this.db.lesson.findUniqueOrThrow({
        where: { id: lessonId },
        select: { content: true },
      });
      const before = new Set(mediaIdsOf(parseStoredContent(previous.content)));
      await this.media.assertCanReference(
        auth,
        mediaIdsOf(content).filter((id) => !before.has(id)),
      );
    }
    try {
      return await this.db.$transaction(async (tx) => {
        const res = await tx.lesson.updateMany({
          where: { id: lessonId, version: dto.expectedVersion },
          data: {
            ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
            ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
            ...(dto.estimatedMinutes !== undefined
              ? { estimatedMinutes: dto.estimatedMinutes }
              : {}),
            ...(content !== undefined ? { content: content } : {}),
            version: { increment: 1 },
            updatedById: auth.userId,
          },
        });
        if (res.count === 0) {
          const current = await tx.lesson.findUniqueOrThrow({
            where: { id: lessonId },
            select: { version: true },
          });
          throw versionConflict(current.version);
        }
        const saved = await tx.lesson.findUniqueOrThrow({
          where: { id: lessonId },
          select: { version: true, title: true, content: true, updatedAt: true },
        });
        await tx.contentVersion.create({
          data: {
            lessonId,
            version: saved.version,
            title: saved.title,
            content: saved.content as Prisma.InputJsonValue,
            authorId: auth.userId,
          },
        });
        await this.touch(tx, course, auth.userId);
        return { version: saved.version, updatedAt: saved.updatedAt };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken();
      throw error;
    }
  }

  async deleteLesson(auth: AuthContext, lessonId: string) {
    const course = assertEditable(auth, await this.lessonCourse(lessonId));
    return this.db.$transaction(async (tx) => {
      await tx.lesson.delete({ where: { id: lessonId } });
      return { courseVersion: await this.touch(tx, course, auth.userId) };
    });
  }

  async listVersions(auth: AuthContext, lessonId: string) {
    assertReadable(auth, await this.lessonCourse(lessonId));
    const rows = await this.db.contentVersion.findMany({
      where: { lessonId },
      orderBy: { version: 'desc' },
      take: 100,
      select: {
        version: true,
        title: true,
        createdAt: true,
        author: { select: { profile: { select: { displayName: true } } } },
      },
    });
    return {
      items: rows.map((r) => ({
        version: r.version,
        title: r.title,
        createdAt: r.createdAt,
        authorName: r.author?.profile?.displayName ?? null,
      })),
    };
  }

  async getVersion(auth: AuthContext, lessonId: string, version: number) {
    assertReadable(auth, await this.lessonCourse(lessonId));
    const row = await this.db.contentVersion.findUnique({
      where: { lessonId_version: { lessonId, version } },
      select: { version: true, title: true, content: true, createdAt: true },
    });
    if (!row) throw notFound();
    return row;
  }

  /** Restaure une version : crée une nouvelle version identique (l'historique n'est jamais réécrit). */
  async restoreVersion(
    auth: AuthContext,
    lessonId: string,
    version: number,
    expectedVersion: number,
    ctx: RequestContext,
  ) {
    const old = await this.getVersion(auth, lessonId, version);
    const result = await this.updateLesson(auth, lessonId, {
      expectedVersion,
      title: old.title,
      content: old.content as unknown[],
    });
    await this.audit.record(
      {
        actorId: auth.userId,
        action: 'lesson.version_restored',
        targetType: 'lesson',
        targetId: lessonId,
        metadata: { restoredVersion: version, newVersion: result.version },
      },
      ctx,
    );
    return result;
  }

  // --- Publication ---

  private async buildSnapshot(tx: Tx, courseId: string): Promise<CourseSnapshot> {
    const c = await tx.course.findUniqueOrThrow({
      where: { id: courseId },
      include: {
        domain: { select: { slug: true, name: true } },
        categories: { select: { category: { select: { slug: true, name: true } } } },
        tags: { select: { tag: { select: { slug: true, name: true } } } },
        owner: { select: { profile: { select: { displayName: true } } } },
        modules: {
          orderBy: { position: 'asc' },
          include: { lessons: { orderBy: { position: 'asc' } } },
        },
      },
    });
    return {
      schemaVersion: 1,
      course: {
        id: c.id,
        slug: c.slug,
        title: c.title,
        subtitle: c.subtitle,
        description: c.description,
        level: c.level,
        language: c.language,
        objectives: c.objectives,
        prerequisites: c.prerequisites,
        estimatedMinutes: c.estimatedMinutes,
        domain: c.domain,
        categories: c.categories.map((x) => x.category),
        tags: c.tags.map((x) => x.tag),
        author: c.owner.profile ? { displayName: c.owner.profile.displayName } : null,
      },
      modules: c.modules.map((m) => ({
        id: m.id,
        title: m.title,
        summary: m.summary,
        lessons: m.lessons.map((l) => ({
          id: l.id,
          slug: l.slug,
          title: l.title,
          estimatedMinutes: l.estimatedMinutes,
          // Revalidé à la publication : un contenu invalide ne peut pas être publié.
          content: parseContent(l.content),
        })),
      })),
    };
  }

  async transition(auth: AuthContext, courseId: string, dto: TransitionDto, ctx: RequestContext) {
    const access = assertReadable(auth, await this.access(courseId));
    return this.db.$transaction(async (tx) => {
      // Verrou de ligne : deux transitions concurrentes sur le même cours sont sérialisées.
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId}::uuid FOR UPDATE`;
      const course = await tx.course.findUniqueOrThrow({
        where: { id: courseId },
        select: {
          status: true,
          publishAt: true,
          ownerId: true,
          _count: { select: { lessons: true } },
        },
      });
      const from = effectiveStatus(course.status, course.publishAt);
      const isOwner = access.ownerId === auth.userId;
      if (!canTransition(from, dto.to, { isOwner, permissions: auth.permissions })) {
        throw new ForbiddenException({
          message: 'Cette transition n’est pas autorisée.',
          code: 'forbidden_transition',
        });
      }
      if (dto.to === 'IN_REVIEW' && course._count.lessons === 0) {
        throw new BadRequestException({
          message: 'Ajoutez au moins une leçon avant de soumettre le cours.',
          code: 'course_empty',
        });
      }
      if (dto.to === 'IN_REVIEW' || dto.to === 'PUBLISHED' || dto.to === 'SCHEDULED') {
        const lessons = await tx.lesson.findMany({
          where: { courseId },
          select: { content: true },
        });
        await this.media.assertAllAvailable(
          [...new Set(lessons.flatMap((l) => mediaIdsOf(parseStoredContent(l.content))))],
          tx,
        );
      }

      // Heure de PostgreSQL, seule référence des lectures (`live_from <= now()`) : avec celle de l'API, un cours
      // resterait invisible après sa publication le temps de l'écart entre les deux horloges.
      const [clock] = await tx.$queryRaw<
        { now: Date }[]
      >`SELECT date_trunc('milliseconds', now()) AS now`;
      const now = clock?.now ?? new Date();
      let publishAt: Date | null = null;
      let publicationNumber: number | null = null;
      if (dto.to === 'SCHEDULED') {
        publishAt = dto.publishAt ? new Date(dto.publishAt) : null;
        if (!publishAt || publishAt.getTime() <= now.getTime() + 60_000) {
          throw new BadRequestException({
            message: 'Choisissez une date de publication future.',
            code: 'invalid_publish_at',
          });
        }
      }
      if (dto.to === 'PUBLISHED' || dto.to === 'SCHEDULED') {
        const snapshot = await this.buildSnapshot(tx, courseId);
        const last = await tx.coursePublication.findFirst({
          where: { courseId },
          orderBy: { number: 'desc' },
          select: { number: true },
        });
        publicationNumber = (last?.number ?? 0) + 1;
        const publication = await tx.coursePublication.create({
          data: {
            courseId,
            number: publicationNumber,
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
            liveFrom: publishAt ?? now,
            createdById: auth.userId,
          },
          select: { id: true },
        });
        await indexPublication(tx, publication.id, snapshot);
      }
      if (from === 'SCHEDULED' && dto.to === 'APPROVED') {
        // Annulation d'une programmation : l'instantané n'a jamais été en ligne.
        await tx.coursePublication.deleteMany({ where: { courseId, liveFrom: { gt: now } } });
      }

      await tx.course.update({
        where: { id: courseId },
        data: {
          status: dto.to,
          publishAt:
            dto.to === 'SCHEDULED' ? publishAt : dto.to === 'PUBLISHED' ? now : course.publishAt,
          ...(dto.to === 'ARCHIVED' ? { withdrawnAt: now } : {}),
          ...(dto.to === 'PUBLISHED' || dto.to === 'SCHEDULED' ? { withdrawnAt: null } : {}),
          version: { increment: 1 },
        },
      });
      await tx.courseStatusChange.create({
        data: {
          courseId,
          fromStatus: from,
          toStatus: dto.to,
          actorId: auth.userId,
          comment: dto.comment?.trim() || null,
        },
      });
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'course.status_changed',
          targetType: 'course',
          targetId: courseId,
          metadata: { from, to: dto.to, publication: publicationNumber },
        },
        ctx,
        tx,
      );
      return { status: dto.to, publication: publicationNumber };
    });
  }

  // --- Export (FR-CMS-9) ---

  async export(auth: AuthContext, courseId: string, format: 'json' | 'markdown') {
    assertReadable(auth, await this.access(courseId));
    const snapshot = await this.db.$transaction((tx) => this.buildSnapshot(tx, courseId));
    if (format === 'json')
      return { kind: 'json' as const, slug: snapshot.course.slug, body: snapshot };
    const parts = [`# ${snapshot.course.title}`, snapshot.course.description].filter(Boolean);
    for (const mod of snapshot.modules) {
      parts.push(`## ${mod.title}`);
      for (const lesson of mod.lessons) {
        parts.push(`### ${lesson.title}`, blocksToMarkdown(lesson.content).trim());
      }
    }
    return {
      kind: 'markdown' as const,
      slug: snapshot.course.slug,
      body: `${parts.join('\n\n')}\n`,
    };
  }
}
