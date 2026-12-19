import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { CardState, Flashcard } from '@itcamp/database';
import { createEmptyCard, fsrs, Rating, State, type Card } from 'ts-fsrs';
import type { AuthContext } from '../auth/auth.types';
import { CatalogService, isActiveEnrollment } from '../courses/catalog.service';
import { isUniqueViolation, notFound } from '../courses/course-access';
import { isSlugParam } from '../courses/courses.controller';
import { PrismaService } from '../database/prisma.service';
import type { CardDto, DeckDto, UpdateDeckDto } from './dto';
import { limitReached } from './quiz.service';

const LIMITS = { decks: 100, cardsPerUser: 5000 };
/** Carte « maîtrisée » : en révision avec une stabilité d'au moins 21 jours (usage courant des outils FSRS). */
export const MASTERED_STABILITY_DAYS = 21;

const STATE_TO_DB: Record<State, CardState> = {
  [State.New]: 'NEW',
  [State.Learning]: 'LEARNING',
  [State.Review]: 'REVIEW',
  [State.Relearning]: 'RELEARNING',
};
const DB_TO_STATE: Record<CardState, State> = {
  NEW: State.New,
  LEARNING: State.Learning,
  REVIEW: State.Review,
  RELEARNING: State.Relearning,
};

/** Paramètres FSRS par défaut de ts-fsrs (rétention visée 90 %), avec léger brouillage des intervalles. */
const scheduler = fsrs({ enable_fuzz: true });

export function toFsrsCard(c: Flashcard): Card {
  return {
    ...createEmptyCard(c.createdAt),
    due: c.due,
    stability: c.stability,
    difficulty: c.difficulty,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    state: DB_TO_STATE[c.state],
    ...(c.lastReview ? { last_review: c.lastReview } : {}),
  };
}

const deckNameTaken = () =>
  new ConflictException({ message: 'Vous avez déjà un deck de ce nom.', code: 'name_taken' });

/**
 * Flashcards et répétition espacée (FR-RET-1, US-RET-01) avec l'algorithme FSRS (bibliothèque ts-fsrs, MIT).
 * Decks et cartes privés à leur propriétaire (404 sinon) ; planification calculée côté serveur ; historique des
 * révisions conservé pour les statistiques de mémorisation.
 */
@Injectable()
export class FlashcardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  async listDecks(auth: AuthContext) {
    const now = new Date();
    const decks = await this.db.flashcardDeck.findMany({
      where: { ownerId: auth.userId },
      orderBy: { name: 'asc' },
      include: {
        course: { select: { slug: true, title: true } },
        _count: { select: { cards: true } },
      },
    });
    const due = await this.db.flashcard.groupBy({
      by: ['deckId'],
      where: { ownerId: auth.userId, due: { lte: now } },
      _count: { _all: true },
    });
    const dueBy = new Map(due.map((d) => [d.deckId, d._count._all]));
    return {
      items: decks.map(({ _count, ...d }) => ({
        ...d,
        cardCount: _count.cards,
        due: dueBy.get(d.id) ?? 0,
      })),
    };
  }

  /** Association à un cours que l'utilisateur peut suivre (inscription active, ou cours public en ligne). */
  private async resolveCourse(auth: AuthContext, slug: string | null | undefined) {
    if (!slug) return null;
    if (!isSlugParam(slug)) throw notFound();
    const live = await this.catalog.resolveLive(slug, auth);
    if (live.visibility !== 'PUBLIC' && !isActiveEnrollment(live.enrollment)) throw notFound();
    return live.courseId;
  }

  async createDeck(auth: AuthContext, dto: DeckDto) {
    const count = await this.db.flashcardDeck.count({ where: { ownerId: auth.userId } });
    if (count >= LIMITS.decks) throw limitReached();
    const courseId = await this.resolveCourse(auth, dto.courseSlug);
    try {
      return await this.db.flashcardDeck.create({
        data: {
          ownerId: auth.userId,
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
          courseId,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw deckNameTaken();
      throw error;
    }
  }

  private async ownDeck(auth: AuthContext, id: string) {
    const deck = await this.db.flashcardDeck.findUnique({ where: { id } });
    if (!deck || deck.ownerId !== auth.userId) throw notFound();
    return deck;
  }

  async updateDeck(auth: AuthContext, id: string, dto: UpdateDeckDto) {
    await this.ownDeck(auth, id);
    try {
      return await this.db.flashcardDeck.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw deckNameTaken();
      throw error;
    }
  }

  async deleteDeck(auth: AuthContext, id: string) {
    await this.ownDeck(auth, id);
    await this.db.flashcardDeck.delete({ where: { id } });
  }

  async listCards(auth: AuthContext, deckId: string) {
    const deck = await this.ownDeck(auth, deckId);
    const cards = await this.db.flashcard.findMany({
      where: { deckId },
      orderBy: { createdAt: 'asc' },
      take: LIMITS.cardsPerUser,
    });
    return { deck, items: cards.map((c) => this.presentCard(c)) };
  }

  private presentCard(c: Flashcard) {
    return {
      id: c.id,
      deckId: c.deckId,
      front: c.front,
      back: c.back,
      state: c.state,
      due: c.due,
      reps: c.reps,
      lapses: c.lapses,
      stability: c.stability,
      mastered: c.state === 'REVIEW' && c.stability >= MASTERED_STABILITY_DAYS,
    };
  }

  async createCard(auth: AuthContext, deckId: string, dto: CardDto) {
    await this.ownDeck(auth, deckId);
    const count = await this.db.flashcard.count({ where: { ownerId: auth.userId } });
    if (count >= LIMITS.cardsPerUser) throw limitReached();
    const card = await this.db.flashcard.create({
      data: { deckId, ownerId: auth.userId, front: dto.front.trim(), back: dto.back.trim() },
    });
    return this.presentCard(card);
  }

  private async ownCard(auth: AuthContext, id: string) {
    const card = await this.db.flashcard.findUnique({ where: { id } });
    if (!card || card.ownerId !== auth.userId) throw notFound();
    return card;
  }

  async updateCard(auth: AuthContext, id: string, dto: CardDto) {
    await this.ownCard(auth, id);
    const card = await this.db.flashcard.update({
      where: { id },
      data: { front: dto.front.trim(), back: dto.back.trim() },
    });
    return this.presentCard(card);
  }

  async deleteCard(auth: AuthContext, id: string) {
    await this.ownCard(auth, id);
    await this.db.flashcard.delete({ where: { id } });
  }

  /** Cartes à réviser maintenant (les plus en retard d'abord), éventuellement d'un seul deck. */
  async queue(auth: AuthContext, deckId: string | undefined, limit = 20) {
    if (deckId) await this.ownDeck(auth, deckId);
    const now = new Date();
    const where = { ownerId: auth.userId, due: { lte: now }, ...(deckId ? { deckId } : {}) };
    const [cards, total] = await Promise.all([
      this.db.flashcard.findMany({ where, orderBy: { due: 'asc' }, take: limit }),
      this.db.flashcard.count({ where }),
    ]);
    return { total, items: cards.map((c) => this.presentCard(c)) };
  }

  /** Révision : nouvel état FSRS calculé par le serveur et historique conservé. */
  async review(auth: AuthContext, id: string, rating: 1 | 2 | 3 | 4) {
    const card = await this.ownCard(auth, id);
    // Une révision anticipée (avant l'échéance) est acceptée : FSRS en tient compte via le temps écoulé.
    const now = new Date();
    const grade = rating;
    if (![Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].includes(grade)) {
      throw new BadRequestException({ message: 'Note de 1 à 4.', code: 'validation_error' });
    }
    const next = scheduler.next(toFsrsCard(card), now, grade).card;
    const [updated] = await this.db.$transaction([
      this.db.flashcard.update({
        where: { id },
        data: {
          state: STATE_TO_DB[next.state],
          due: next.due,
          stability: next.stability,
          difficulty: next.difficulty,
          elapsedDays: card.lastReview
            ? Math.max(0, Math.floor((now.getTime() - card.lastReview.getTime()) / 86_400_000))
            : 0,
          scheduledDays: Math.max(0, Math.round(next.scheduled_days)),
          learningSteps: next.learning_steps,
          reps: next.reps,
          lapses: next.lapses,
          lastReview: now,
        },
      }),
      this.db.flashcardReview.create({
        data: {
          cardId: id,
          userId: auth.userId,
          rating,
          state: card.state,
          scheduledDays: Math.max(0, Math.round(next.scheduled_days)),
          stability: next.stability,
          difficulty: next.difficulty,
          reviewedAt: now,
        },
      }),
    ]);
    return this.presentCard(updated);
  }

  /** Statistiques de mémorisation, calculées sur les données réelles de l'utilisateur. */
  async stats(auth: AuthContext) {
    const now = new Date();
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const [byState, due, mastered, reviews30, recalled30, reviewsToday] = await Promise.all([
      this.db.flashcard.groupBy({
        by: ['state'],
        where: { ownerId: auth.userId },
        _count: { _all: true },
      }),
      this.db.flashcard.count({ where: { ownerId: auth.userId, due: { lte: now } } }),
      this.db.flashcard.count({
        where: {
          ownerId: auth.userId,
          state: 'REVIEW',
          stability: { gte: MASTERED_STABILITY_DAYS },
        },
      }),
      // Rétention mesurée : part des révisions de cartes déjà apprises (état REVIEW) qui n'ont pas été oubliées.
      this.db.flashcardReview.count({
        where: { userId: auth.userId, state: 'REVIEW', reviewedAt: { gte: since } },
      }),
      this.db.flashcardReview.count({
        where: {
          userId: auth.userId,
          state: 'REVIEW',
          reviewedAt: { gte: since },
          rating: { gt: 1 },
        },
      }),
      this.db.flashcardReview.count({
        where: { userId: auth.userId, reviewedAt: { gte: startOfDay } },
      }),
    ]);
    const counts = Object.fromEntries(byState.map((s) => [s.state, s._count._all])) as Partial<
      Record<CardState, number>
    >;
    const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
    return {
      total,
      byState: {
        NEW: counts.NEW ?? 0,
        LEARNING: counts.LEARNING ?? 0,
        REVIEW: counts.REVIEW ?? 0,
        RELEARNING: counts.RELEARNING ?? 0,
      },
      due,
      mastered,
      reviewsToday,
      retention30d:
        reviews30 > 0
          ? { reviews: reviews30, percent: Math.round((recalled30 / reviews30) * 1000) / 10 }
          : null,
    };
  }
}
