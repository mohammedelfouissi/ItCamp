import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { chunkLesson, stripLinks } from '@itcamp/content';
import type { AiMessage, AiMode, Prisma } from '@itcamp/database';
import { QuizService, limitReached } from '../assessment/quiz.service';
import type { AuthContext } from '../auth/auth.types';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { CatalogService } from '../courses/catalog.service';
import { notFound } from '../courses/course-access';
import { isSlugParam } from '../courses/courses.controller';
import type { CourseSnapshot } from '../courses/snapshot';
import { PrismaService } from '../database/prisma.service';
import { AiClient, type AnswerInput } from './ai-client.service';
import { toVector } from './ai-index.service';
import { AiUsageService } from './ai-usage.service';
import { chunkTitle } from './chunks';
import type { AskDto } from './dto';

const LIMITS = { conversations: 100, messages: 100, history: 6, historyChars: 1500 };
const RETRIEVED = 6;
/** Contenu transmis d'un bloc (résumé, exercices, plan) : borné pour tenir dans la fenêtre des modèles locaux. */
const CONTEXT_CHARS = 15_000;
const LESSON_CHUNK_CHARS = 1800;
const PLAN_LESSONS = 6;

export interface AiSource {
  ref: number;
  courseSlug: string;
  courseTitle: string;
  lessonSlug: string;
  lessonTitle: string;
  heading: string | null;
  blockId: string | null;
}
type Passage = Omit<AiSource, 'ref'> & { text: string };

interface RetrievedRow {
  text: string;
  heading: string | null;
  block_id: string | null;
  course_slug: string;
  course_title: string;
  lesson_slug: string;
  lesson_title: string;
}

interface Scope {
  courseId: string;
  snapshot: CourseSnapshot;
  lesson: CourseSnapshot['modules'][number]['lessons'][number] | null;
}

const badRequest = (code: string, message: string) => new BadRequestException({ message, code });

/**
 * Assistant pédagogique (FR-AI-1). Les droits sont appliqués par l'API avant la construction du contexte : le modèle
 * ne reçoit que des passages que l'utilisateur peut déjà lire, n'a aucun outil et ne décide d'aucune autorisation.
 * Aucune donnée personnelle (nom, email, notes, scores) n'est transmise au fournisseur.
 */
@Injectable()
export class AssistantService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly quizzes: QuizService,
    private readonly client: AiClient,
    private readonly usage: AiUsageService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  async status(auth: AuthContext) {
    const enabled = await this.client.isEnabled();
    const info = enabled ? await this.client.info() : null;
    return {
      enabled,
      available: info !== null,
      provider: info?.provider ?? null,
      external: info?.external ?? null,
      model: info?.chat_model ?? null,
      quota: await this.usage.quota(auth.userId),
    };
  }

  // --- Conversations (privées) ----------------------------------------------------------------------------------

  async list(auth: AuthContext) {
    const items = await this.db.aiConversation.findMany({
      where: { userId: auth.userId },
      orderBy: { updatedAt: 'desc' },
      take: LIMITS.conversations,
      select: { id: true, title: true, courseTitle: true, updatedAt: true },
    });
    return { items };
  }

  private async own(auth: AuthContext, id: string) {
    const conversation = await this.db.aiConversation.findUnique({
      where: { id },
      include: { messages: { orderBy: { position: 'asc' } } },
    });
    if (!conversation || conversation.userId !== auth.userId) throw notFound();
    return conversation;
  }

  async get(auth: AuthContext, id: string) {
    const { userId: _, messages, ...conversation } = await this.own(auth, id);
    return { ...conversation, messages: messages.map((m) => this.present(m)) };
  }

  async remove(auth: AuthContext, id: string) {
    const { count } = await this.db.aiConversation.deleteMany({
      where: { id, userId: auth.userId },
    });
    if (count === 0) throw notFound();
  }

  async removeAll(auth: AuthContext) {
    const { count } = await this.db.aiConversation.deleteMany({ where: { userId: auth.userId } });
    return { deleted: count };
  }

  private present(m: AiMessage) {
    return {
      id: m.id,
      role: m.role,
      mode: m.mode,
      content: m.content,
      sources: m.sources as unknown as AiSource[],
      sufficient: m.sufficient,
      partial: m.partial,
      createdAt: m.createdAt,
    };
  }

  // --- Question ---------------------------------------------------------------------------------------------------

  async ask(auth: AuthContext, dto: AskDto) {
    await this.client.assertEnabled();
    const question = dto.question?.trim() ?? '';
    if ((dto.mode === 'ASK' || dto.mode === 'EXPLAIN_ERROR') && question.length < 3) {
      throw badRequest('ai_question_required', 'Écrivez votre question.');
    }
    const previous = dto.conversationId ? await this.own(auth, dto.conversationId) : null;
    if (previous && previous.messages.length >= LIMITS.messages) throw limitReached();
    if (!previous) {
      const count = await this.db.aiConversation.count({ where: { userId: auth.userId } });
      if (count >= LIMITS.conversations) throw limitReached();
    }
    const scope = await this.resolveScope(
      auth,
      previous ? previous.courseSlug : (dto.courseSlug ?? null),
      previous ? previous.lessonSlug : (dto.lessonSlug ?? null),
    );
    const info = await this.client.requireInfo();

    const history = (previous?.messages ?? []).filter((m) => m.content).slice(-LIMITS.history);
    const lastQuestion = history.filter((m) => m.role === 'USER').at(-1)?.content ?? '';
    const direct = await this.directPassages(auth, dto.mode, scope);

    const outcome = await this.usage.track(
      auth.userId,
      'CHAT',
      info,
      question + (direct?.passages.map((p) => p.text).join('') ?? ''),
      async () => {
        let passages = direct?.passages ?? null;
        let inputTokens = 0;
        if (!passages) {
          // Une question de suivi (« et pour un tuple ? ») est cherchée avec la question précédente.
          const query = `${lastQuestion.slice(0, 1000)}\n${question}`.trim();
          const embedded = await this.client.embed('query', [{ title: '', text: query }]);
          inputTokens += embedded.input_tokens;
          passages = await this.retrieve(
            auth,
            scope?.courseId ?? null,
            embedded.vectors[0] ?? [],
            embedded.model,
          );
        }
        // Rien de pertinent dans les cours accessibles : le modèle n'est pas appelé, il ne peut pas inventer.
        if (passages.length === 0) {
          return {
            answer: '',
            sources: [],
            sufficient: false,
            model: null,
            inputTokens,
            outputTokens: 0,
          };
        }
        const result = await this.client.answer({
          mode: dto.mode.toLowerCase() as AnswerInput['mode'],
          question,
          language: dto.language,
          level: dto.level,
          history: history.map((m) => ({
            role: m.role === 'USER' ? ('user' as const) : ('assistant' as const),
            // Les numéros de source d'une réponse précédente ne désignent plus les mêmes extraits.
            content: m.content.replace(/\s?\[\d{1,3}\]/g, '').slice(0, LIMITS.historyChars),
          })),
          passages: passages.map((p) => ({
            title: chunkTitle(`${p.courseTitle} — ${p.lessonTitle}`, p.heading),
            text: p.text,
          })),
        });
        const sources: AiSource[] = result.citations.flatMap((ref) => {
          const p = passages[ref - 1];
          if (!p) return [];
          const { text: _text, ...source } = p;
          return [{ ref, ...source }];
        });
        return {
          answer: stripLinks(result.answer),
          sources,
          sufficient: result.sufficient && result.answer !== '',
          model: result.model,
          inputTokens: inputTokens + result.input_tokens,
          outputTokens: result.output_tokens,
        };
      },
    );

    const title = (question || scope?.lesson?.title || scope?.snapshot.course.title || dto.mode)
      .replace(/\s+/g, ' ')
      .slice(0, 160);
    const exchange = (start: number) => [
      { position: start, role: 'USER' as const, mode: dto.mode, content: question },
      {
        position: start + 1,
        role: 'ASSISTANT' as const,
        mode: dto.mode,
        content: outcome.answer,
        sources: outcome.sources as unknown as Prisma.InputJsonValue,
        sufficient: outcome.sufficient,
        partial: direct?.partial ?? false,
        model: outcome.model,
      },
    ];
    const saved = previous
      ? await this.db.aiConversation.update({
          where: { id: previous.id },
          data: {
            updatedAt: new Date(),
            messages: { create: exchange((previous.messages.at(-1)?.position ?? -1) + 1) },
          },
        })
      : await this.db.aiConversation.create({
          data: {
            userId: auth.userId,
            title,
            courseSlug: scope?.snapshot.course.slug ?? null,
            lessonSlug: scope?.lesson?.slug ?? null,
            courseTitle: scope?.snapshot.course.title ?? null,
            messages: { create: exchange(0) },
          },
        });
    return this.get(auth, saved.id);
  }

  /** Portée revérifiée à chaque question : un accès retiré entre-temps coupe aussi la conversation. */
  private async resolveScope(
    auth: AuthContext,
    courseSlug: string | null,
    lessonSlug: string | null,
  ): Promise<Scope | null> {
    if (!courseSlug) return null;
    if (!isSlugParam(courseSlug)) throw notFound();
    const live = await this.catalog.resolveLive(courseSlug, auth);
    this.catalog.assertCanReadLessons(auth, live);
    const lesson = lessonSlug
      ? live.snapshot.modules.flatMap((m) => m.lessons).find((l) => l.slug === lessonSlug)
      : null;
    if (lesson === undefined) throw notFound();
    return { courseId: live.courseId, snapshot: live.snapshot, lesson };
  }

  /** Modes qui portent sur des leçons connues : leur contenu est pris dans l'instantané, sans recherche. */
  private async directPassages(
    auth: AuthContext,
    mode: AiMode,
    scope: Scope | null,
  ): Promise<{ passages: Passage[]; partial: boolean } | null> {
    if (mode === 'ASK' || mode === 'EXPLAIN_ERROR') return null;
    const of = (lesson: NonNullable<Scope['lesson']>, course: CourseSnapshot['course']) =>
      chunkLesson(lesson.content, LESSON_CHUNK_CHARS).map((c) => ({
        courseSlug: course.slug,
        courseTitle: course.title,
        lessonSlug: lesson.slug,
        lessonTitle: lesson.title,
        heading: c.heading,
        blockId: c.blockId,
        text: c.text,
      }));
    if (mode === 'REVISION_PLAN') {
      if (!scope) throw badRequest('ai_course_required', 'Choisissez un cours.');
      const ids = await this.quizzes.lessonsToReview(auth, scope.courseId);
      const lessons = new Map(
        scope.snapshot.modules.flatMap((m) => m.lessons.map((l) => [l.id, l] as const)),
      );
      const found = ids.flatMap((id) => lessons.get(id) ?? []);
      const passages = found.slice(0, PLAN_LESSONS).flatMap((l) => {
        const first = of(l, scope.snapshot.course)[0];
        return first ? [first] : [];
      });
      if (passages.length === 0) {
        throw new ConflictException({
          message: 'Aucune notion à revoir : passez d’abord un quiz de ce cours.',
          code: 'ai_nothing_to_review',
        });
      }
      return { passages, partial: found.length > PLAN_LESSONS };
    }
    if (!scope?.lesson) throw badRequest('ai_lesson_required', 'Choisissez une leçon.');
    const all = of(scope.lesson, scope.snapshot.course);
    if (all.length === 0) throw badRequest('ai_lesson_empty', 'Cette leçon n’a pas de texte.');
    const passages: Passage[] = [];
    let size = 0;
    for (const p of all) {
      if (passages.length >= 12 || size + p.text.length > CONTEXT_CHARS) break;
      passages.push(p);
      size += p.text.length;
    }
    return { passages, partial: passages.length < all.length };
  }

  /**
   * Passages les plus proches parmi ceux que l'utilisateur peut lire (mêmes règles que CatalogService) : le filtre
   * est dans la requête, avant tout envoi au modèle. Un cours UNLISTED n'est cherché que s'il est demandé
   * explicitement ou si l'utilisateur y est inscrit.
   */
  private async retrieve(
    auth: AuthContext,
    courseId: string | null,
    vector: number[],
    model: string,
  ): Promise<Passage[]> {
    if (!auth.permissions.has('course:read')) return [];
    const literal = toVector(vector);
    const rows = await this.db.$transaction(async (tx) => {
      // Le filtre de droits s'applique après l'index HNSW : le parcours continue jusqu'à trouver assez de passages.
      await tx.$executeRaw`SELECT set_config('hnsw.iterative_scan', 'strict_order', true)`;
      return tx.$queryRaw<RetrievedRow[]>`
        WITH hits AS MATERIALIZED (
          SELECT a.text, a.heading, a.block_id, a.lesson_id, a.publication_id,
                 a.embedding::vector(768) <=> ${literal}::vector(768) AS distance
          FROM ai_chunks a
          JOIN course_publications p ON p.id = a.publication_id AND p.live_from <= now()
          JOIN courses c ON c.id = a.course_id AND c.withdrawn_at IS NULL
          WHERE a.embedding_model = ${model}
            AND (${courseId}::uuid IS NULL OR a.course_id = ${courseId}::uuid)
            AND p.number = (
              SELECT MAX(p2.number) FROM course_publications p2
              WHERE p2.course_id = a.course_id AND p2.live_from <= now()
            )
            AND (
              c.visibility = 'PUBLIC'
              OR (c.visibility = 'UNLISTED' AND a.course_id = ${courseId}::uuid)
              OR EXISTS (
                SELECT 1 FROM enrollments e
                WHERE e.course_id = a.course_id AND e.user_id = ${auth.userId}::uuid
                  AND e.status <> 'WITHDRAWN'
              )
            )
          ORDER BY a.embedding::vector(768) <=> ${literal}::vector(768)
          LIMIT ${RETRIEVED}
        )
        SELECT h.text, h.heading, h.block_id,
               d.slug AS lesson_slug, d.title AS lesson_title,
               p.snapshot #>> '{course,slug}' AS course_slug,
               p.snapshot #>> '{course,title}' AS course_title
        FROM hits h
        JOIN course_publications p ON p.id = h.publication_id
        JOIN search_documents d ON d.publication_id = h.publication_id AND d.lesson_id = h.lesson_id
        WHERE h.distance <= ${this.config.AI_MAX_DISTANCE}
        ORDER BY h.distance`;
    });
    return rows.map((r) => ({
      text: r.text,
      heading: r.heading,
      blockId: r.block_id,
      courseSlug: r.course_slug,
      courseTitle: r.course_title,
      lessonSlug: r.lesson_slug,
      lessonTitle: r.lesson_title,
    }));
  }
}
