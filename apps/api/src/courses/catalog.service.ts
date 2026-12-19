import { ForbiddenException, Injectable } from '@nestjs/common';
import { completionPercent, topologicalOrder } from '@itcamp/content';
import type { CourseVisibility, EnrollmentStatus, Prisma } from '@itcamp/database';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { notFound } from './course-access';
import type { CatalogQueryDto } from './dto';
import { outlineOf, type CourseSnapshot } from './snapshot';
import { SnapshotCache, deepFreeze } from './snapshot-cache';

/** Publication en ligne d'un cours. */
export interface LivePublication {
  snapshot: CourseSnapshot;
  liveFrom: Date;
  number: number;
}

const SNAPSHOT_CACHE_BYTES = 64 * 1024 * 1024;

/** Cours en ligne résolu pour un visiteur : instantané servi, visibilité et éventuelle inscription. */
export interface LiveCourse {
  courseId: string;
  visibility: CourseVisibility;
  publication: number;
  liveFrom: Date;
  snapshot: CourseSnapshot;
  enrollment: { id: string; status: EnrollmentStatus } | null;
}

/** Écart d'horloge toléré entre l'API et PostgreSQL. */
const CLOCK_MARGIN_MS = 10_000;

/** Inscription qui ouvre l'accès (une inscription abandonnée ne donne plus accès aux cours fermés). */
export function isActiveEnrollment(e: LiveCourse['enrollment']): boolean {
  return e !== null && e.status !== 'WITHDRAWN';
}

/**
 * Catalogue : lit uniquement les instantanés publiés (liveFrom ≤ maintenant) des cours non retirés.
 * Visibilités (Phase 5) :
 * - PUBLIC : listé ; leçons lisibles par tout compte ayant `course:read` ; inscription libre.
 * - UNLISTED : comme PUBLIC, mais accessible seulement par lien (ni liste ni recherche).
 * - RESTRICTED : listé avec son sommaire ; leçons réservées aux inscrits, accès accordé par l'équipe du cours.
 * - PRIVATE : invisible (404) sauf pour les inscrits, accès accordé par l'équipe du cours.
 */
@Injectable()
export class CatalogService {
  private readonly cache = new SnapshotCache(SNAPSHOT_CACHE_BYTES);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Premier tri des cours en ligne. `livePublications` tranche ensuite avec l'heure de PostgreSQL : la marge évite
   * qu'une horloge d'API un peu en retard cache un cours qui vient d'être publié.
   */
  private liveWhere(visibilities: CourseVisibility[]): Prisma.CourseWhereInput {
    return {
      withdrawnAt: null,
      visibility: { in: visibilities },
      publications: { some: { liveFrom: { lte: new Date(Date.now() + CLOCK_MARGIN_MS) } } },
    };
  }

  /**
   * Publication en ligne de chaque cours demandé, sans contrôle de visibilité (usage interne). Une seule requête
   * pour toute la liste, plus une pour les instantanés absents du cache.
   */
  async livePublications(courseIds: string[]): Promise<Map<string, LivePublication>> {
    const result = new Map<string, LivePublication>();
    if (courseIds.length === 0) return result;
    const db = this.prisma.client;
    const rows = await db.$queryRaw<
      { id: string; courseId: string; number: number; liveFrom: Date }[]
    >`
      SELECT DISTINCT ON (course_id) id, course_id AS "courseId", number, live_from AS "liveFrom"
      FROM course_publications
      WHERE course_id = ANY(${courseIds}::uuid[]) AND live_from <= now()
      ORDER BY course_id, number DESC`;
    const found = new Map<string, CourseSnapshot>();
    for (const { id } of rows) {
      const cached = this.cache.get(id);
      if (cached) found.set(id, cached);
    }
    const missing = rows.filter((r) => !found.has(r.id)).map((r) => r.id);
    if (missing.length > 0) {
      const loaded = await db.$queryRaw<{ id: string; snapshot: string }[]>`
        SELECT id, snapshot::text AS snapshot FROM course_publications WHERE id = ANY(${missing}::uuid[])`;
      for (const { id, snapshot } of loaded) {
        const value = deepFreeze(JSON.parse(snapshot) as CourseSnapshot);
        // Les chaînes JavaScript occupent jusqu'à deux octets par caractère.
        this.cache.set(id, value, snapshot.length * 2);
        found.set(id, value);
      }
    }
    for (const { id, courseId, number, liveFrom } of rows) {
      const snapshot = found.get(id);
      if (snapshot) result.set(courseId, { snapshot, liveFrom, number });
    }
    return result;
  }

  /** Publication en ligne d'un cours, sans contrôle de visibilité (usage interne). */
  liveSnapshotById(courseId: string): Promise<LivePublication | null> {
    return this.latestSnapshot(courseId);
  }

  private async latestSnapshot(courseId: string): Promise<LivePublication | null> {
    return (await this.livePublications([courseId])).get(courseId) ?? null;
  }

  async list(query: CatalogQueryDto) {
    const take = query.limit ?? 24;
    const where: Prisma.CourseWhereInput = {
      ...this.liveWhere(['PUBLIC', 'RESTRICTED']),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
      ...(query.level ? { level: query.level } : {}),
      ...(query.language ? { language: query.language } : {}),
      ...(query.domain ? { domain: { slug: query.domain } } : {}),
      ...(query.category ? { categories: { some: { category: { slug: query.category } } } } : {}),
      ...(query.tag ? { tags: { some: { tag: { slug: query.tag } } } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.client.course.count({ where }),
      this.prisma.client.course.findMany({
        where,
        orderBy: [{ publishAt: 'desc' }, { id: 'asc' }],
        skip: query.offset ?? 0,
        take,
        select: { id: true, visibility: true },
      }),
    ]);
    const publications = await this.livePublications(rows.map((r) => r.id));
    const items = [];
    for (const row of rows) {
      const live = publications.get(row.id);
      if (!live) continue;
      const c = live.snapshot.course;
      items.push({
        slug: c.slug,
        title: c.title,
        subtitle: c.subtitle,
        level: c.level,
        language: c.language,
        estimatedMinutes: c.estimatedMinutes,
        domain: c.domain,
        categories: c.categories,
        tags: c.tags,
        author: c.author,
        lessonCount: live.snapshot.modules.reduce((n, m) => n + m.lessons.length, 0),
        publishedAt: live.liveFrom,
        visibility: row.visibility,
      });
    }
    return { items, total };
  }

  /**
   * Résout un cours en ligne pour un visiteur (anonyme si `viewer` est null). Un cours PRIVATE n'existe que pour
   * ses inscrits : 404 pour les autres, sans révéler son existence.
   */
  async resolveLive(slug: string, viewer: AuthContext | null): Promise<LiveCourse> {
    // Le slug d'un cours est figé dès sa première publication (AuthoringService.update) : URL stables.
    const course = await this.prisma.client.course.findFirst({
      where: { slug, ...this.liveWhere(['PUBLIC', 'UNLISTED', 'RESTRICTED', 'PRIVATE']) },
      select: {
        id: true,
        visibility: true,
        enrollments: viewer
          ? { where: { userId: viewer.userId }, select: { id: true, status: true } }
          : false,
      },
    });
    if (!course) throw notFound();
    const enrollment = course.enrollments?.[0] ?? null;
    if (course.visibility === 'PRIVATE' && !isActiveEnrollment(enrollment)) throw notFound();
    const live = await this.latestSnapshot(course.id);
    if (!live) throw notFound();
    return {
      courseId: course.id,
      visibility: course.visibility,
      publication: live.number,
      liveFrom: live.liveFrom,
      snapshot: live.snapshot,
      enrollment,
    };
  }

  /** Lecture du contenu : `course:read`, et inscription active pour les cours RESTRICTED et PRIVATE. */
  assertCanReadLessons(auth: AuthContext, live: LiveCourse): void {
    const open = live.visibility === 'PUBLIC' || live.visibility === 'UNLISTED';
    if (!auth.permissions.has('course:read') || (!open && !isActiveEnrollment(live.enrollment))) {
      throw new ForbiddenException({
        message: 'Ce cours est réservé à ses inscrits.',
        code: 'enrollment_required',
      });
    }
  }

  async course(slug: string, viewer: AuthContext | null) {
    const live = await this.resolveLive(slug, viewer);
    const open = live.visibility === 'PUBLIC' || live.visibility === 'UNLISTED';
    return {
      ...outlineOf(live.snapshot),
      publishedAt: live.liveFrom,
      publication: live.publication,
      visibility: live.visibility,
      viewer: viewer
        ? {
            enrollment: live.enrollment?.status ?? null,
            canEnroll:
              open &&
              viewer.permissions.has('enrollment:create') &&
              !isActiveEnrollment(live.enrollment),
            canRead:
              viewer.permissions.has('course:read') &&
              (open || isActiveEnrollment(live.enrollment)),
          }
        : null,
    };
  }

  async lesson(auth: AuthContext, slug: string, lessonSlug: string) {
    const live = await this.resolveLive(slug, auth);
    this.assertCanReadLessons(auth, live);
    const flat = live.snapshot.modules.flatMap((m) =>
      m.lessons.map((l) => ({ ...l, moduleTitle: m.title })),
    );
    const index = flat.findIndex((l) => l.slug === lessonSlug);
    const lesson = flat[index];
    if (!lesson) throw notFound();
    const link = (l: (typeof flat)[number] | undefined) =>
      l ? { slug: l.slug, title: l.title } : null;
    return {
      course: { slug: live.snapshot.course.slug, title: live.snapshot.course.title },
      moduleTitle: lesson.moduleTitle,
      id: lesson.id,
      slug: lesson.slug,
      title: lesson.title,
      estimatedMinutes: lesson.estimatedMinutes,
      content: lesson.content,
      previous: link(flat[index - 1]),
      next: link(flat[index + 1]),
      enrolled: isActiveEnrollment(live.enrollment),
    };
  }

  async taxonomy() {
    const [domains, categories, tags] = await Promise.all([
      this.prisma.client.domain.findMany({
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          parentId: true,
          slug: true,
          name: true,
          description: true,
          position: true,
        },
      }),
      this.prisma.client.category.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, slug: true, name: true, description: true },
      }),
      this.prisma.client.tag.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, slug: true, name: true },
      }),
    ]);
    return { domains, categories, tags };
  }

  async paths() {
    const paths = await this.prisma.client.learningPath.findMany({
      where: { isPublished: true },
      orderBy: { title: 'asc' },
      select: {
        slug: true,
        title: true,
        description: true,
        domain: { select: { slug: true, name: true } },
        courses: {
          where: { course: this.liveWhere(['PUBLIC', 'UNLISTED', 'RESTRICTED']) },
          select: { courseId: true },
        },
      },
    });
    return {
      items: paths.map((p) => ({
        slug: p.slug,
        title: p.title,
        description: p.description,
        domain: p.domain,
        courseCount: p.courses.length,
      })),
    };
  }

  /**
   * Parcours et sa roadmap (FR-LRN-5) : cours en ligne visibles du visiteur, dépendances entre eux, ordre
   * topologique pour la vue linéaire accessible, et progression du visiteur connecté.
   */
  async path(slug: string, viewer: AuthContext | null) {
    const path = await this.prisma.client.learningPath.findFirst({
      where: { slug, isPublished: true },
      select: {
        slug: true,
        title: true,
        description: true,
        domain: { select: { slug: true, name: true } },
        courses: {
          where: {
            course: viewer
              ? {
                  OR: [
                    this.liveWhere(['PUBLIC', 'UNLISTED', 'RESTRICTED']),
                    {
                      ...this.liveWhere(['PRIVATE']),
                      enrollments: {
                        some: { userId: viewer.userId, status: { not: 'WITHDRAWN' } },
                      },
                    },
                  ],
                }
              : this.liveWhere(['PUBLIC', 'UNLISTED', 'RESTRICTED']),
          },
          orderBy: { position: 'asc' },
          select: { courseId: true, x: true, y: true },
        },
        edges: { select: { fromCourseId: true, toCourseId: true } },
      },
    });
    if (!path) throw notFound();
    const progress = viewer
      ? await this.prisma.client.enrollment.findMany({
          where: {
            userId: viewer.userId,
            courseId: { in: path.courses.map((c) => c.courseId) },
            status: { not: 'WITHDRAWN' },
          },
          select: {
            courseId: true,
            status: true,
            _count: { select: { progress: { where: { status: 'COMPLETED' } } } },
          },
        })
      : [];
    const publications = await this.livePublications(path.courses.map((c) => c.courseId));
    const byId = new Map<string, { slug: string } & Record<string, unknown>>();
    for (const { courseId, x, y } of path.courses) {
      const live = publications.get(courseId);
      if (!live) continue;
      const lessonCount = live.snapshot.modules.reduce((n, m) => n + m.lessons.length, 0);
      const mine = progress.find((p) => p.courseId === courseId);
      byId.set(courseId, {
        slug: live.snapshot.course.slug,
        title: live.snapshot.course.title,
        subtitle: live.snapshot.course.subtitle,
        level: live.snapshot.course.level,
        estimatedMinutes: live.snapshot.course.estimatedMinutes,
        lessonCount,
        position: x !== null && y !== null ? { x, y } : null,
        progress: mine
          ? {
              status: mine.status,
              percent:
                mine.status === 'COMPLETED'
                  ? 100
                  : completionPercent(mine._count.progress, lessonCount),
            }
          : null,
      });
    }
    // Seules les dépendances entre cours visibles sont exposées.
    const edges = path.edges
      .filter((e) => byId.has(e.fromCourseId) && byId.has(e.toCourseId))
      .map((e) => ({
        from: byId.get(e.fromCourseId)?.slug as string,
        to: byId.get(e.toCourseId)?.slug as string,
      }));
    const slugs = [...byId.values()].map((c) => c.slug);
    const order = topologicalOrder(slugs, edges) ?? slugs;
    const bySlug = new Map([...byId.values()].map((c) => [c.slug, c]));
    return {
      slug: path.slug,
      title: path.title,
      description: path.description,
      domain: path.domain,
      courses: order.map((s) => ({
        ...bySlug.get(s),
        prerequisites: edges.filter((e) => e.to === s).map((e) => e.from),
      })),
      edges,
    };
  }
}
