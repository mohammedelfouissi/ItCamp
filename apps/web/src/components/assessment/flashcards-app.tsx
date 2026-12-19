'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { FlashcardDrafts } from '@/components/ai/flashcard-drafts';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import type { Card, Deck, ReviewStats } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';

/** Échéance dans les `minutes` prochaines (carte à revoir dans la même session). */
function dueWithinMinutes(due: string, minutes: number): boolean {
  return new Date(due).getTime() <= Date.now() + minutes * 60_000;
}

const RATINGS = [
  { rating: 1, key: 'again' },
  { rating: 2, key: 'hard' },
  { rating: 3, key: 'good' },
  { rating: 4, key: 'easy' },
] as const;

/**
 * Flashcards et répétition espacée (FR-RET-1) : decks personnels, cartes, session de révision notée
 * « À revoir / Difficile / Correct / Facile » ; la prochaine échéance est calculée par le serveur (FSRS).
 */
export function FlashcardsApp() {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [openDeck, setOpenDeck] = useState<Deck | null>(null);
  const [session, setSession] = useState<{ deckId: string | null } | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      apiRequest<{ items: Deck[] }>('GET', '/learning/decks'),
      apiRequest<ReviewStats>('GET', '/learning/review/stats'),
    ]).then(([d, s]) => {
      if (!alive) return;
      if (d.ok) setDecks(d.data.items);
      else setError(d.error);
      if (s.ok) setStats(s.data);
    });
    return () => {
      alive = false;
    };
  }, [version]);

  const reload = () => setVersion((v) => v + 1);

  if (session) {
    return (
      <ReviewSession
        deckId={session.deckId}
        onDone={() => {
          setSession(null);
          reload();
        }}
      />
    );
  }
  if (openDeck) {
    return (
      <DeckEditor
        deck={openDeck}
        onBack={() => {
          setOpenDeck(null);
          reload();
        }}
      />
    );
  }

  return (
    <div className="space-y-8">
      {stats ? (
        <section aria-labelledby="memo-stats" className="space-y-2">
          <h2 id="memo-stats" className="text-xl font-semibold">
            {t('memoryStats')}
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['cardsTotal', stats.total],
              ['cardsDue', stats.due],
              ['cardsMastered', stats.mastered],
              ['reviewsToday', stats.reviewsToday],
              ['retention', stats.retention30d ? `${stats.retention30d.percent} %` : '—'],
            ].map(([key, value]) => (
              <div key={key} className="rounded-lg border border-border bg-surface p-3">
                <dt className="text-xs text-muted">{t(key as 'cardsTotal')}</dt>
                <dd className="text-2xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {stats.retention30d ? (
            <p className="text-xs text-muted">
              {t('retentionHint', { reviews: stats.retention30d.reviews })}
            </p>
          ) : null}
          {stats.due > 0 ? (
            <Button onClick={() => setSession({ deckId: null })}>
              {t('reviewAll', { count: stats.due })}
            </Button>
          ) : null}
        </section>
      ) : null}

      {decks ? <FlashcardDrafts decks={decks} onAccepted={reload} /> : null}

      <section aria-labelledby="decks" className="space-y-3">
        <h2 id="decks" className="text-xl font-semibold">
          {t('decks')}
        </h2>
        {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
        <form
          method="post"
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await apiRequest('POST', '/learning/decks', { name: name.trim() });
            if (!result.ok) return setError(result.error);
            setName('');
            setError(null);
            reload();
          }}
        >
          <Field
            label={t('newDeck')}
            value={name}
            required
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" disabled={!name.trim()}>
            {t('create')}
          </Button>
        </form>
        {decks === null ? (
          <p role="status">{t('loading')}</p>
        ) : decks.length === 0 ? (
          <p className="text-muted">{t('noDeck')}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {decks.map((deck) => (
              <li
                key={deck.id}
                className="space-y-2 rounded-lg border border-border bg-surface p-4"
              >
                <h3 className="font-semibold">{deck.name}</h3>
                {deck.course ? <p className="text-sm text-muted">{deck.course.title}</p> : null}
                <p className="text-sm">
                  {t('deckCounts', { cards: deck.cardCount, due: deck.due })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setOpenDeck(deck)}>
                    {t('editCards')}
                  </Button>
                  {deck.due > 0 ? (
                    <Button onClick={() => setSession({ deckId: deck.id })}>{t('review')}</Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function DeckEditor({ deck, onBack }: { deck: Deck; onBack: () => void }) {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const frontId = useId();
  const backId = useId();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    const result = await apiRequest<{ items: Card[] }>('GET', `/learning/decks/${deck.id}/cards`);
    if (!result.ok) return setError(result.error);
    setCards(result.data.items);
  }, [deck.id]);

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: Card[] }>('GET', `/learning/decks/${deck.id}/cards`).then((r) => {
      if (!alive) return;
      if (r.ok) setCards(r.data.items);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [deck.id]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold">{deck.name}</h2>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onBack}>
            {t('backToDecks')}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!window.confirm(t('confirmDeleteDeck'))) return;
              const r = await apiRequest('DELETE', `/learning/decks/${deck.id}`);
              if (!r.ok) return setError(r.error);
              onBack();
            }}
          >
            {t('deleteDeck')}
          </Button>
        </div>
      </div>
      <form
        method="post"
        className="space-y-3 rounded-lg border border-border bg-surface p-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const r = await apiRequest('POST', `/learning/decks/${deck.id}/cards`, {
            front: front.trim(),
            back: back.trim(),
          });
          if (!r.ok) return setError(r.error);
          setFront('');
          setBack('');
          setError(null);
          await load();
        }}
      >
        <h3 className="font-semibold">{t('newCard')}</h3>
        <div>
          <label htmlFor={frontId} className="block text-sm font-medium">
            {t('front')}
          </label>
          <textarea
            id={frontId}
            required
            rows={2}
            maxLength={2000}
            value={front}
            onChange={(e) => setFront(e.target.value)}
            className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor={backId} className="block text-sm font-medium">
            {t('back')}
          </label>
          <textarea
            id={backId}
            required
            rows={3}
            maxLength={5000}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </div>
        <Button type="submit" disabled={!front.trim() || !back.trim()}>
          {t('addCard')}
        </Button>
      </form>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {cards === null ? (
        <p role="status">{t('loading')}</p>
      ) : (
        <ul className="space-y-2">
          {cards.map((card) => (
            <li
              key={card.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-surface p-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="whitespace-pre-line font-medium">{card.front}</p>
                <p className="whitespace-pre-line text-sm text-muted">{card.back}</p>
                <p className="text-xs text-muted">
                  {t(`cardState.${card.state}`)}
                  {card.mastered ? ` · ${t('mastered')}` : ''} ·{' '}
                  {t('nextReview', {
                    date: format.dateTime(new Date(card.due), { dateStyle: 'medium' }),
                  })}
                </p>
              </div>
              <Button
                variant="danger"
                onClick={async () => {
                  const r = await apiRequest('DELETE', `/learning/cards/${card.id}`);
                  if (!r.ok) return setError(r.error);
                  setCards((list) => (list ?? []).filter((c) => c.id !== card.id));
                }}
                aria-label={t('deleteCard', { front: card.front.slice(0, 40) })}
              >
                {t('delete')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewSession({ deckId, onDone }: { deckId: string | null; onDone: () => void }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    const query = deckId ? `?deck=${deckId}&limit=50` : '?limit=50';
    void apiRequest<{ items: Card[] }>('GET', `/learning/review/queue${query}`).then((r) => {
      if (!alive) return;
      if (r.ok) setQueue(r.data.items);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [deckId]);

  const card = queue?.[0];
  const rate = async (rating: number) => {
    if (!card) return;
    const r = await apiRequest<Card>('POST', `/learning/cards/${card.id}/review`, { rating });
    if (!r.ok) return setError(r.error);
    setReviewed((n) => n + 1);
    setRevealed(false);
    // Une carte encore due dans la session (« À revoir ») repasse en fin de file.
    const again = dueWithinMinutes(r.data.due, 10);
    setQueue((q) => [...(q ?? []).slice(1), ...(again ? [r.data] : [])]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">{t('sessionProgress', { reviewed, left: queue?.length ?? 0 })}</p>
        <Button variant="secondary" onClick={onDone}>
          {t('endSession')}
        </Button>
      </div>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {queue === null ? (
        <p role="status">{t('loading')}</p>
      ) : !card ? (
        <Alert tone="success">{t('sessionDone')}</Alert>
      ) : (
        <section
          aria-live="polite"
          className="space-y-4 rounded-lg border border-border bg-surface p-6"
        >
          <p className="whitespace-pre-line text-lg font-medium">{card.front}</p>
          {revealed ? (
            <>
              <hr className="border-border" />
              <p className="whitespace-pre-line">{card.back}</p>
              <fieldset>
                <legend className="mb-2 text-sm text-muted">{t('howWell')}</legend>
                <div className="flex flex-wrap gap-2">
                  {RATINGS.map(({ rating, key }) => (
                    <Button
                      key={rating}
                      variant={rating === 1 ? 'danger' : 'secondary'}
                      onClick={() => void rate(rating)}
                    >
                      {t(`rating.${key}`)}
                    </Button>
                  ))}
                </div>
              </fieldset>
            </>
          ) : (
            <Button onClick={() => setRevealed(true)}>{t('showAnswer')}</Button>
          )}
        </section>
      )}
    </div>
  );
}
