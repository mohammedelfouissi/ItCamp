import { Injectable, Logger } from '@nestjs/common';
import type { CourseSnapshot } from '../courses/snapshot';
import { PrismaService } from '../database/prisma.service';
import { AiClient } from './ai-client.service';
import { AiUsageService } from './ai-usage.service';
import { chunkTitle, createAiChunks } from './chunks';

const BATCH = 16;
const MAX_BATCHES = 20;

interface PendingRow {
  id: string;
  text: string;
  heading: string | null;
  lesson_title: string | null;
}

/** pgvector lit un vecteur sous la forme `[1,2,3]` ; les valeurs sont des nombres déjà validés. */
export const toVector = (values: number[]) => `[${values.join(',')}]`;

/**
 * Indexation sémantique des publications en ligne (FR-AI-1), lancée chaque minute par le worker et à la demande par
 * un administrateur. Reprise automatique : tout passage sans embedding, ou calculé avec un autre modèle, est traité.
 */
@Injectable()
export class AiIndexService {
  private readonly logger = new Logger('AiIndex');

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: AiClient,
    private readonly usage: AiUsageService,
  ) {}

  /** Publications antérieures à la Phase 7 : leurs passages sont créés au premier passage. */
  private async backfill(): Promise<void> {
    const missing = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM course_publications p
      JOIN courses c ON c.id = p.course_id AND c.withdrawn_at IS NULL
      WHERE NOT EXISTS (SELECT 1 FROM ai_chunks a WHERE a.publication_id = p.id)
        AND EXISTS (
          SELECT 1 FROM search_documents d
          WHERE d.publication_id = p.id AND d.kind = 'LESSON' AND btrim(d.body) <> ''
        )
        AND p.number = (
          SELECT MAX(p2.number) FROM course_publications p2
          WHERE p2.course_id = p.course_id AND p2.live_from <= now()
        )`;
    for (const { id } of missing) {
      await this.prisma.client.$transaction(async (tx) => {
        const pub = await tx.coursePublication.findUnique({
          where: { id },
          select: { snapshot: true },
        });
        if (pub) await createAiChunks(tx, id, pub.snapshot as unknown as CourseSnapshot);
      });
    }
  }

  /** Passages d'une publication remplacée entre-temps (publication programmée devenue effective, par exemple). */
  private async purge(): Promise<void> {
    await this.prisma.client.$executeRaw`
      DELETE FROM ai_chunks a
      USING course_publications p
      WHERE p.id = a.publication_id
        AND p.number < (
          SELECT MAX(p2.number) FROM course_publications p2
          WHERE p2.course_id = p.course_id AND p2.live_from <= now()
        )`;
  }

  async status() {
    const model = (await this.client.info())?.embedding_model ?? null;
    const [row] = await this.prisma.client.$queryRaw<{ total: bigint; indexed: bigint }[]>`
      SELECT count(*) AS total,
             count(*) FILTER (WHERE embedding IS NOT NULL
               AND (${model}::text IS NULL OR embedding_model = ${model})) AS indexed
      FROM ai_chunks`;
    return { chunks: Number(row?.total ?? 0), indexed: Number(row?.indexed ?? 0) };
  }

  /** Calcule les embeddings manquants ; renvoie le nombre de passages indexés. */
  async run(): Promise<{ indexed: number; remaining: boolean }> {
    if (!(await this.client.isEnabled())) return { indexed: 0, remaining: false };
    await this.purge();
    await this.backfill();
    const info = await this.client.requireInfo();
    let indexed = 0;
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      const rows = await this.prisma.client.$queryRaw<PendingRow[]>`
        SELECT a.id, a.text, a.heading,
               (SELECT d.title FROM search_documents d
                WHERE d.publication_id = a.publication_id AND d.lesson_id = a.lesson_id) AS lesson_title
        FROM ai_chunks a
        WHERE a.embedding IS NULL OR a.embedding_model <> ${info.embedding_model}
        ORDER BY a.created_at, a.id
        LIMIT ${BATCH}`;
      if (rows.length === 0) return { indexed, remaining: false };
      const items = rows.map((r) => ({
        title: chunkTitle(r.lesson_title ?? '', r.heading),
        text: r.text,
      }));
      const { vectors, model } = await this.usage.track(
        null,
        'EMBED',
        info,
        items.map((i) => i.title + i.text).join(''),
        async () => {
          const res = await this.client.embed('document', items);
          return { ...res, inputTokens: res.input_tokens, outputTokens: 0 };
        },
      );
      if (vectors.length !== rows.length || model !== info.embedding_model) {
        throw new Error('réponse d’embeddings incohérente');
      }
      await this.prisma.client.$transaction(
        rows.map(
          (row, i) => this.prisma.client.$executeRaw`
            UPDATE ai_chunks SET embedding = ${toVector(vectors[i] ?? [])}::vector, embedding_model = ${model}
            WHERE id = ${row.id}::uuid`,
        ),
      );
      indexed += rows.length;
    }
    this.logger.log(`${indexed} passage(s) indexé(s)`);
    return { indexed, remaining: true };
  }
}
