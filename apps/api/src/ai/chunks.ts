import { createHash } from 'node:crypto';
import { chunkLesson } from '@itcamp/content';
import type { Prisma } from '@itcamp/database';
import type { CourseSnapshot } from '../courses/snapshot';

/** Passages d'un instantané publié. L'empreinte permet de réutiliser un embedding si le texte n'a pas changé. */
export function aiChunksOf(publicationId: string, snapshot: CourseSnapshot) {
  return snapshot.modules.flatMap((m) =>
    m.lessons.flatMap((lesson) =>
      chunkLesson(lesson.content).map((chunk, position) => ({
        publicationId,
        courseId: snapshot.course.id,
        lessonId: lesson.id,
        position,
        heading: chunk.heading?.slice(0, 200) ?? null,
        blockId: chunk.blockId,
        text: chunk.text,
        contentHash: createHash('sha256')
          .update(JSON.stringify([chunkTitle(lesson.title, chunk.heading), chunk.text]))
          .digest('hex'),
      })),
    ),
  );
}

export function chunkTitle(lessonTitle: string, heading: string | null): string {
  return heading ? `${lessonTitle} — ${heading}`.slice(0, 400) : lessonTitle;
}

/**
 * (Ré)indexe le texte d'une publication, dans la transaction qui la publie : l'index ne peut pas diverger du
 * contenu. Les embeddings manquants sont calculés ensuite par le worker ; ceux d'un texte identique déjà indexé
 * pour ce cours sont repris sans nouvel appel au fournisseur.
 */
export async function createAiChunks(
  tx: Prisma.TransactionClient,
  publicationId: string,
  snapshot: CourseSnapshot,
): Promise<void> {
  const data = aiChunksOf(publicationId, snapshot);
  await tx.aiChunk.deleteMany({ where: { publicationId } });
  if (data.length === 0) return;
  await tx.aiChunk.createMany({ data });
  await tx.$executeRaw`
    UPDATE ai_chunks c
    SET embedding = old.embedding, embedding_model = old.embedding_model
    FROM (
      SELECT DISTINCT ON (content_hash) content_hash, embedding, embedding_model
      FROM ai_chunks
      WHERE course_id = ${snapshot.course.id}::uuid AND embedding IS NOT NULL
      ORDER BY content_hash, created_at DESC
    ) old
    WHERE c.publication_id = ${publicationId}::uuid AND c.content_hash = old.content_hash`;
}
