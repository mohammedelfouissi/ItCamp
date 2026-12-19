import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  aiFlashcardSchema,
  aiQuestionToDraft,
  blocksToPlainText,
  type ContentBlock,
  type Difficulty,
  type QuestionDraft,
} from '@itcamp/content';
import type { AiDraftKind } from '@itcamp/database';
import { AssessmentAccess } from '../assessment/access';
import { FlashcardService } from '../assessment/flashcard.service';
import { QuizService, limitReached } from '../assessment/quiz.service';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import type { RequestContext } from '../common/request-context';
import { CatalogService } from '../courses/catalog.service';
import { notFound } from '../courses/course-access';
import { isSlugParam } from '../courses/courses.controller';
import { PrismaService } from '../database/prisma.service';
import { AiClient, type GenerateInput } from './ai-client.service';
import { AiUsageService } from './ai-usage.service';
import type { AcceptDraftDto, GenerateFlashcardsDto, GenerateQuestionsDto } from './dto';

const MAX_PENDING = 100;
const MAX_LESSON_CHARS = 14_000;

type QuestionPayload = QuestionDraft & { difficulty: Difficulty };
interface FlashcardPayload {
  front: string;
  back: string;
}

/**
 * Génération de questions et de flashcards (FR-AI-2) : le modèle ne produit que des brouillons privés à leur
 * demandeur. Rien n'entre dans la banque de questions ou un deck sans une décision humaine, et l'acceptation passe
 * par les mêmes contrôles de droits et de format qu'une saisie manuelle.
 */
@Injectable()
export class AiDraftService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AssessmentAccess,
    private readonly catalog: CatalogService,
    private readonly quizzes: QuizService,
    private readonly flashcards: FlashcardService,
    private readonly client: AiClient,
    private readonly usage: AiUsageService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  async generateQuestions(auth: AuthContext, courseId: string, dto: GenerateQuestionsDto) {
    await this.client.assertEnabled();
    await this.access.team(auth, courseId);
    const lesson = await this.db.lesson.findFirst({
      where: { id: dto.lessonId, courseId },
      select: { id: true, title: true, content: true },
    });
    if (!lesson) throw notFound();
    const difficulty = dto.difficulty ?? 'MEDIUM';
    return this.generate(
      auth,
      'QUESTION',
      courseId,
      { ...lesson, content: lesson.content as unknown as ContentBlock[] },
      { kind: 'questions', count: dto.count, language: dto.language, difficulty },
      (raw) => {
        const draft = aiQuestionToDraft(raw);
        return draft ? ({ ...draft, difficulty } satisfies QuestionPayload) : null;
      },
    );
  }

  async generateFlashcards(auth: AuthContext, dto: GenerateFlashcardsDto) {
    await this.client.assertEnabled();
    if (!isSlugParam(dto.courseSlug)) throw notFound();
    const live = await this.catalog.resolveLive(dto.courseSlug, auth);
    this.catalog.assertCanReadLessons(auth, live);
    const lesson = live.snapshot.modules
      .flatMap((m) => m.lessons)
      .find((l) => l.slug === dto.lessonSlug);
    if (!lesson) throw notFound();
    return this.generate(
      auth,
      'FLASHCARD',
      live.courseId,
      lesson,
      { kind: 'flashcards', count: dto.count, language: dto.language, difficulty: 'MEDIUM' },
      (raw) => aiFlashcardSchema.safeParse(raw).data ?? null,
    );
  }

  private async generate(
    auth: AuthContext,
    kind: AiDraftKind,
    courseId: string,
    lesson: { id: string; title: string; content: ContentBlock[] },
    options: Omit<GenerateInput, 'title' | 'text'>,
    convert: (raw: unknown) => object | null,
  ) {
    const pending = await this.db.aiDraft.count({
      where: { ownerId: auth.userId, status: 'PENDING' },
    });
    if (pending + options.count > MAX_PENDING) throw limitReached();
    const text = blocksToPlainText(lesson.content);
    if (!text.trim()) {
      throw new BadRequestException({
        message: 'Cette leçon n’a pas de texte.',
        code: 'ai_lesson_empty',
      });
    }
    const info = await this.client.requireInfo();
    const excerpt = text.slice(0, MAX_LESSON_CHARS);
    const result = await this.usage.track(auth.userId, 'GENERATE', info, excerpt, async () => {
      const res = await this.client.generate({ ...options, title: lesson.title, text: excerpt });
      return { ...res, inputTokens: res.input_tokens, outputTokens: res.output_tokens };
    });
    const raw = kind === 'QUESTION' ? result.questions : result.flashcards;
    const payloads = raw.flatMap((item) => convert(item) ?? []);
    if (payloads.length === 0) {
      throw new BadGatewayException({
        message: 'Aucune proposition exploitable.',
        code: 'ai_no_result',
      });
    }
    await this.db.aiDraft.createMany({
      data: payloads.map((payload) => ({
        ownerId: auth.userId,
        courseId,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        kind,
        payload: payload,
        model: result.model,
      })),
    });
    return {
      created: payloads.length,
      rejected: result.rejected + raw.length - payloads.length,
      partial: text.length > excerpt.length,
    };
  }

  async list(auth: AuthContext, kind: AiDraftKind, courseId?: string) {
    const items = await this.db.aiDraft.findMany({
      where: {
        ownerId: auth.userId,
        kind,
        status: 'PENDING',
        ...(courseId ? { courseId } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_PENDING,
      select: {
        id: true,
        kind: true,
        lessonTitle: true,
        payload: true,
        model: true,
        createdAt: true,
        course: { select: { title: true } },
      },
    });
    return { items: items.map(({ course, ...d }) => ({ ...d, courseTitle: course.title })) };
  }

  private async own(auth: AuthContext, id: string) {
    const draft = await this.db.aiDraft.findUnique({ where: { id } });
    if (!draft || draft.ownerId !== auth.userId) throw notFound();
    return draft;
  }

  /** Passe le brouillon à `status` une seule fois : deux clics ne créent pas deux questions. */
  private async decide(id: string, status: 'ACCEPTED' | 'REJECTED') {
    const { count } = await this.db.aiDraft.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, decidedAt: new Date() },
    });
    if (count === 0) {
      throw new ConflictException({ message: 'Brouillon déjà traité.', code: 'ai_draft_decided' });
    }
  }

  async accept(auth: AuthContext, id: string, dto: AcceptDraftDto, ctx: RequestContext) {
    const draft = await this.own(auth, id);
    if (draft.kind === 'FLASHCARD' && !dto.deckId) {
      throw new BadRequestException({ message: 'Choisissez un deck.', code: 'ai_deck_required' });
    }
    await this.decide(id, 'ACCEPTED');
    try {
      if (draft.kind === 'FLASHCARD') {
        const payload = draft.payload as unknown as FlashcardPayload;
        const card = await this.flashcards.createCard(auth, dto.deckId ?? '', {
          front: dto.front ?? payload.front,
          back: dto.back ?? payload.back,
        });
        return { id: card.id };
      }
      const payload = draft.payload as unknown as QuestionPayload;
      const lesson = await this.db.lesson.count({
        where: { id: draft.lessonId, courseId: draft.courseId },
      });
      const question = await this.quizzes.createQuestion(auth, draft.courseId, {
        type: payload.type,
        prompt: payload.prompt,
        explanation: payload.explanation,
        difficulty: payload.difficulty,
        spec: payload.spec,
        lessonId: lesson ? draft.lessonId : null,
      });
      await this.audit.record(
        {
          actorId: auth.userId,
          action: 'ai.question_accepted',
          targetType: 'question',
          targetId: question.id,
          metadata: { courseId: draft.courseId, draftId: draft.id, model: draft.model },
        },
        ctx,
      );
      return { id: question.id };
    } catch (error) {
      await this.db.aiDraft.update({
        where: { id },
        data: { status: 'PENDING', decidedAt: null },
      });
      throw error;
    }
  }

  async reject(auth: AuthContext, id: string) {
    await this.own(auth, id);
    await this.decide(id, 'REJECTED');
  }
}
