import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { blocksToPlainText, inlineToPlain } from '@itcamp/content';
import type { Prisma } from '@itcamp/database';
import { PrismaService } from '../database/prisma.service';
import { createAiChunks } from '../ai/chunks';
import type { CourseSnapshot } from './snapshot';

type Tx = Prisma.TransactionClient;

/** Documents de recherche d'un instantané publié : le cours, puis chacune de ses leçons (FR-SRCH-1). */
export function searchDocumentsOf(publicationId: string, snapshot: CourseSnapshot) {
  const c = snapshot.course;
  const courseBody = [
    c.subtitle ?? '',
    inlineToPlain(c.description),
    ...c.objectives,
    ...c.prerequisites,
    ...c.tags.map((t) => t.name),
    ...c.categories.map((t) => t.name),
    ...snapshot.modules.flatMap((m) => [m.title, ...m.lessons.map((l) => l.title)]),
  ]
    .filter(Boolean)
    .join('\n');
  return [
    {
      publicationId,
      courseId: c.id,
      kind: 'COURSE' as const,
      lessonId: null,
      slug: c.slug,
      title: c.title,
      body: courseBody,
      language: c.language,
    },
    ...snapshot.modules.flatMap((m) =>
      m.lessons.map((l) => ({
        publicationId,
        courseId: c.id,
        kind: 'LESSON' as const,
        lessonId: l.id,
        slug: l.slug,
        title: l.title,
        body: blocksToPlainText(l.content),
        language: c.language,
      })),
    ),
  ];
}

/**
 * Indexe une publication (immédiate ou programmée) et supprime les documents des publications dépassées.
 * La recherche ne sert que la dernière publication en ligne de chaque cours : une publication programmée est
 * indexée d'avance mais invisible jusqu'à son heure.
 */
export async function indexPublication(
  tx: Tx,
  publicationId: string,
  snapshot: CourseSnapshot,
): Promise<void> {
  await tx.searchDocument.deleteMany({ where: { publicationId } });
  await tx.searchDocument.createMany({ data: searchDocumentsOf(publicationId, snapshot) });
  await createAiChunks(tx, publicationId, snapshot);
  await tx.$executeRaw`
    DELETE FROM search_documents d
    USING course_publications p
    WHERE d.publication_id = p.id
      AND p.course_id = ${snapshot.course.id}::uuid
      AND p.number < (
        SELECT COALESCE(MAX(number), 0) FROM course_publications
        WHERE course_id = ${snapshot.course.id}::uuid AND live_from <= now()
      )`;
  // Passages de l'assistant IA : même règle, seule la publication en ligne (et une éventuelle programmée) reste.
  await tx.$executeRaw`
    DELETE FROM ai_chunks d
    USING course_publications p
    WHERE d.publication_id = p.id
      AND p.course_id = ${snapshot.course.id}::uuid
      AND p.number < (
        SELECT COALESCE(MAX(number), 0) FROM course_publications
        WHERE course_id = ${snapshot.course.id}::uuid AND live_from <= now()
      )`;
}

/** Au démarrage : indexe les publications qui ne le sont pas encore (publications antérieures à la Phase 5). */
@Injectable()
export class SearchIndexBackfill implements OnApplicationBootstrap {
  private readonly logger = new Logger('SearchIndex');

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    const missing = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM course_publications p
      WHERE NOT EXISTS (SELECT 1 FROM search_documents d WHERE d.publication_id = p.id)
        AND p.number = (
          SELECT MAX(p2.number) FROM course_publications p2
          WHERE p2.course_id = p.course_id AND p2.live_from <= now()
        )`;
    for (const { id } of missing) {
      await this.prisma.client.$transaction(async (tx) => {
        const pub = await tx.coursePublication.findUniqueOrThrow({
          where: { id },
          select: { snapshot: true },
        });
        await indexPublication(tx, id, pub.snapshot as unknown as CourseSnapshot);
      });
    }
    if (missing.length > 0) this.logger.log(`${missing.length} publication(s) indexée(s)`);
  }
}
