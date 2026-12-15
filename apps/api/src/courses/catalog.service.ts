import { Injectable } from '@nestjs/common';
import type { Prisma } from '@itcamp/database';
import { PrismaService } from '../database/prisma.service';
import { notFound } from './course-access';
import type { CatalogQueryDto } from './dto';
import { outlineOf, type CourseSnapshot } from './snapshot';

/**
 * Catalogue : lit uniquement les instantanés publiés. Un cours est visible s'il a une publication en ligne
 * (liveFrom ≤ maintenant), n'est pas retiré (archivé) et a une visibilité PUBLIC (liste) ou UNLISTED (lien).
 * PRIVATE et RESTRICTED ne sont pas servis (l'accès restreint par inscription arrive en Phase 5).
 */
@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  private liveWhere(now: Date, visibilities: ('PUBLIC' | 'UNLISTED')[]): Prisma.CourseWhereInput {
    return {
      withdrawnAt: null,
      visibility: { in: visibilities },
      publications: { some: { liveFrom: { lte: now } } },
    };
  }

  private async latestSnapshot(courseId: string, now: Date) {
    const pub = await this.prisma.client.coursePublication.findFirst({
      where: { courseId, liveFrom: { lte: now } },
      orderBy: { number: 'desc' },
      select: { snapshot: true, liveFrom: true, number: true },
    });
    return pub ? { ...pub, snapshot: pub.snapshot as unknown as CourseSnapshot } : null;
  }

  async list(query: CatalogQueryDto) {
    const now = new Date();
    const take = query.limit ?? 24;
    const where: Prisma.CourseWhereInput = {
      ...this.liveWhere(now, ['PUBLIC']),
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
        select: { id: true },
      }),
    ]);
    const items = [];
    for (const row of rows) {
      const live = await this.latestSnapshot(row.id, now);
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
      });
    }
    return { items, total };
  }

  private async findLive(slug: string, now: Date) {
    // Le slug d'un cours est figé dès sa première publication (AuthoringService.update) : URL stables.
    const course = await this.prisma.client.course.findFirst({
      where: { slug, ...this.liveWhere(now, ['PUBLIC', 'UNLISTED']) },
      select: { id: true },
    });
    if (!course) throw notFound();
    const live = await this.latestSnapshot(course.id, now);
    if (!live) throw notFound();
    return live;
  }

  async course(slug: string) {
    const live = await this.findLive(slug, new Date());
    return { ...outlineOf(live.snapshot), publishedAt: live.liveFrom, publication: live.number };
  }

  async lesson(slug: string, lessonSlug: string) {
    const live = await this.findLive(slug, new Date());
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
      slug: lesson.slug,
      title: lesson.title,
      estimatedMinutes: lesson.estimatedMinutes,
      content: lesson.content,
      previous: link(flat[index - 1]),
      next: link(flat[index + 1]),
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
    const now = new Date();
    const paths = await this.prisma.client.learningPath.findMany({
      where: { isPublished: true },
      orderBy: { title: 'asc' },
      select: {
        slug: true,
        title: true,
        description: true,
        domain: { select: { slug: true, name: true } },
        courses: {
          where: { course: this.liveWhere(now, ['PUBLIC', 'UNLISTED']) },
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

  async path(slug: string) {
    const now = new Date();
    const path = await this.prisma.client.learningPath.findFirst({
      where: { slug, isPublished: true },
      select: {
        slug: true,
        title: true,
        description: true,
        domain: { select: { slug: true, name: true } },
        courses: {
          where: { course: this.liveWhere(now, ['PUBLIC', 'UNLISTED']) },
          orderBy: { position: 'asc' },
          select: { courseId: true },
        },
      },
    });
    if (!path) throw notFound();
    const courses = [];
    for (const { courseId } of path.courses) {
      const live = await this.latestSnapshot(courseId, now);
      if (live)
        courses.push({
          slug: live.snapshot.course.slug,
          title: live.snapshot.course.title,
          subtitle: live.snapshot.course.subtitle,
          level: live.snapshot.course.level,
          estimatedMinutes: live.snapshot.course.estimatedMinutes,
        });
    }
    return {
      slug: path.slug,
      title: path.title,
      description: path.description,
      domain: path.domain,
      courses,
    };
  }
}
