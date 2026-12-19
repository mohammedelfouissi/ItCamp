import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { topologicalOrder } from '@itcamp/content';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { PrismaService } from '../database/prisma.service';
import { isUniqueViolation, notFound } from './course-access';
import type {
  DomainDto,
  PathDto,
  RoadmapDto,
  TaxonomyItemDto,
  UpdateDomainDto,
  UpdatePathDto,
  UpdateTaxonomyItemDto,
} from './dto';

type Kind = 'domain' | 'category' | 'tag' | 'path';

const isPrismaCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === code;

/** Domaines, catégories, tags et parcours : entièrement administrables, aucune valeur codée en dur (FR-CMS-11). */
@Injectable()
export class TaxonomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  private async guard<T>(
    auth: AuthContext,
    kind: Kind,
    action: 'created' | 'updated' | 'deleted',
    ctx: RequestContext,
    run: () => Promise<T & { id: string }>,
  ): Promise<T & { id: string }> {
    try {
      const result = await run();
      await this.audit.record(
        {
          actorId: auth.userId,
          action: `${kind}.${action}`,
          targetType: kind,
          targetId: result.id,
        },
        ctx,
      );
      return result;
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException({ message: 'Ce slug est déjà utilisé.', code: 'slug_taken' });
      if (isPrismaCode(error, 'P2025')) throw notFound();
      if (isPrismaCode(error, 'P2003'))
        throw new ConflictException({
          message: 'Élément encore utilisé : retirez d’abord ses dépendances.',
          code: 'in_use',
        });
      throw error;
    }
  }

  // Un domaine ne peut pas devenir son propre ancêtre (le CHECK SQL ne couvre que le cas direct).
  private async assertNoCycle(domainId: string, parentId: string | null | undefined) {
    let current = parentId ?? null;
    for (let depth = 0; current; depth++) {
      if (current === domainId || depth > 20)
        throw new BadRequestException({
          message: 'Hiérarchie de domaines invalide.',
          code: 'invalid_parent',
        });
      const parent = await this.db.domain.findUnique({
        where: { id: current },
        select: { parentId: true },
      });
      if (!parent)
        throw new BadRequestException({
          message: 'Domaine parent inconnu.',
          code: 'invalid_parent',
        });
      current = parent.parentId;
    }
  }

  createDomain(auth: AuthContext, dto: DomainDto, ctx: RequestContext) {
    return this.guard(auth, 'domain', 'created', ctx, async () => {
      if (dto.parentId) await this.assertNoCycle('', dto.parentId);
      return this.db.domain.create({ data: dto, select: { id: true } });
    });
  }

  updateDomain(auth: AuthContext, id: string, dto: UpdateDomainDto, ctx: RequestContext) {
    return this.guard(auth, 'domain', 'updated', ctx, async () => {
      if (dto.parentId !== undefined) await this.assertNoCycle(id, dto.parentId);
      return this.db.domain.update({ where: { id }, data: dto, select: { id: true } });
    });
  }

  deleteDomain(auth: AuthContext, id: string, ctx: RequestContext) {
    return this.guard(auth, 'domain', 'deleted', ctx, () =>
      this.db.domain.delete({ where: { id }, select: { id: true } }),
    );
  }

  createCategory(auth: AuthContext, dto: TaxonomyItemDto, ctx: RequestContext) {
    return this.guard(auth, 'category', 'created', ctx, () =>
      this.db.category.create({ data: dto, select: { id: true } }),
    );
  }

  updateCategory(auth: AuthContext, id: string, dto: UpdateTaxonomyItemDto, ctx: RequestContext) {
    return this.guard(auth, 'category', 'updated', ctx, () =>
      this.db.category.update({ where: { id }, data: dto, select: { id: true } }),
    );
  }

  deleteCategory(auth: AuthContext, id: string, ctx: RequestContext) {
    return this.guard(auth, 'category', 'deleted', ctx, () =>
      this.db.category.delete({ where: { id }, select: { id: true } }),
    );
  }

  createTag(auth: AuthContext, dto: TaxonomyItemDto, ctx: RequestContext) {
    return this.guard(auth, 'tag', 'created', ctx, () =>
      this.db.tag.create({ data: { slug: dto.slug, name: dto.name }, select: { id: true } }),
    );
  }

  updateTag(auth: AuthContext, id: string, dto: UpdateTaxonomyItemDto, ctx: RequestContext) {
    return this.guard(auth, 'tag', 'updated', ctx, () =>
      this.db.tag.update({
        where: { id },
        data: { slug: dto.slug, name: dto.name },
        select: { id: true },
      }),
    );
  }

  deleteTag(auth: AuthContext, id: string, ctx: RequestContext) {
    return this.guard(auth, 'tag', 'deleted', ctx, () =>
      this.db.tag.delete({ where: { id }, select: { id: true } }),
    );
  }

  listPaths() {
    return this.db.learningPath
      .findMany({
        orderBy: { title: 'asc' },
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          domainId: true,
          isPublished: true,
          courses: {
            orderBy: { position: 'asc' },
            select: { courseId: true, x: true, y: true, course: { select: { title: true } } },
          },
          edges: { select: { fromCourseId: true, toCourseId: true } },
        },
      })
      .then((items) => ({
        items: items.map(({ courses, edges, ...p }) => ({
          ...p,
          courseIds: courses.map((c) => c.courseId),
          roadmap: {
            nodes: courses.map((c) => ({
              courseId: c.courseId,
              title: c.course.title,
              x: c.x,
              y: c.y,
            })),
            edges: edges.map((e) => ({ from: e.fromCourseId, to: e.toCourseId })),
          },
        })),
      }));
  }

  /**
   * Roadmap d'un parcours (FR-LRN-5) : positions des nœuds et dépendances « A avant B » entre ses cours.
   * Refuse les cours hors du parcours et tout cycle (tri topologique), remplace l'ensemble en une transaction.
   */
  setRoadmap(auth: AuthContext, id: string, dto: RoadmapDto, ctx: RequestContext) {
    return this.guard(auth, 'path', 'updated', ctx, () =>
      this.db.$transaction(async (tx) => {
        const members = await tx.learningPathCourse.findMany({
          where: { pathId: id },
          orderBy: { position: 'asc' },
          select: { courseId: true },
        });
        if (members.length === 0) {
          await tx.learningPath.findUniqueOrThrow({ where: { id }, select: { id: true } });
        }
        const ids = members.map((m) => m.courseId);
        const known = new Set(ids);
        const edges = dto.edges.map((e) => ({ from: e.from, to: e.to }));
        const unique = new Set(edges.map((e) => `${e.from}>${e.to}`));
        if (
          unique.size !== edges.length ||
          dto.nodes.some((n) => !known.has(n.courseId)) ||
          edges.some((e) => !known.has(e.from) || !known.has(e.to))
        ) {
          throw new BadRequestException({
            message: 'Roadmap invalide : cours hors du parcours ou dépendance en double.',
            code: 'invalid_roadmap',
          });
        }
        if (topologicalOrder(ids, edges) === null) {
          throw new BadRequestException({
            message: 'Ces dépendances forment un cycle.',
            code: 'roadmap_cycle',
          });
        }
        for (const node of dto.nodes) {
          await tx.learningPathCourse.update({
            where: { pathId_courseId: { pathId: id, courseId: node.courseId } },
            data: { x: node.x, y: node.y },
          });
        }
        await tx.roadmapEdge.deleteMany({ where: { pathId: id } });
        await tx.roadmapEdge.createMany({
          data: edges.map((e) => ({ pathId: id, fromCourseId: e.from, toCourseId: e.to })),
        });
        return { id };
      }),
    );
  }

  createPath(auth: AuthContext, dto: PathDto, ctx: RequestContext) {
    return this.guard(auth, 'path', 'created', ctx, () =>
      this.db.learningPath.create({ data: dto, select: { id: true } }),
    );
  }

  updatePath(auth: AuthContext, id: string, dto: UpdatePathDto, ctx: RequestContext) {
    return this.guard(auth, 'path', 'updated', ctx, () =>
      this.db.learningPath.update({ where: { id }, data: dto, select: { id: true } }),
    );
  }

  deletePath(auth: AuthContext, id: string, ctx: RequestContext) {
    return this.guard(auth, 'path', 'deleted', ctx, () =>
      this.db.learningPath.delete({ where: { id }, select: { id: true } }),
    );
  }

  /** Remplace la liste ordonnée des cours d'un parcours ; un même cours peut figurer dans plusieurs parcours. */
  setPathCourses(auth: AuthContext, id: string, courseIds: string[], ctx: RequestContext) {
    if (new Set(courseIds).size !== courseIds.length)
      throw new BadRequestException({ message: 'Cours en double.', code: 'duplicate_course' });
    return this.guard(auth, 'path', 'updated', ctx, () =>
      this.db.$transaction(async (tx) => {
        await tx.learningPath.findUniqueOrThrow({ where: { id }, select: { id: true } });
        // Les cours conservés gardent leur position dans la roadmap et leurs dépendances ; les cours retirés
        // emportent leurs dépendances (cascade). Positions décalées d'abord pour respecter l'unicité.
        await tx.learningPathCourse.deleteMany({
          where: { pathId: id, courseId: { notIn: courseIds } },
        });
        await tx.learningPathCourse.updateMany({
          where: { pathId: id },
          data: { position: { increment: 1000 } },
        });
        for (const [position, courseId] of courseIds.entries()) {
          await tx.learningPathCourse.upsert({
            where: { pathId_courseId: { pathId: id, courseId } },
            create: { pathId: id, courseId, position },
            update: { position },
          });
        }
        return { id };
      }),
    );
  }
}
