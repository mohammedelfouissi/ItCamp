'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import type { Deck } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';

interface Draft {
  id: string;
  lessonTitle: string;
  courseTitle: string;
  payload: { front: string; back: string };
}

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2';

/** Flashcards proposées par l'assistant : modifiables, puis ajoutées à un deck choisi ou écartées (FR-AI-2). */
export function FlashcardDrafts({ decks, onAccepted }: { decks: Deck[]; onAccepted: () => void }) {
  const t = useTranslations('Ai');
  const errorMessage = useErrorMessage();
  const deckSelect = useId();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const deckId = chosen || decks[0]?.id || '';

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: Draft[] }>('GET', '/ai/drafts?kind=FLASHCARD').then((r) => {
      if (alive && r.ok) setDrafts(r.data.items);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (drafts.length === 0) return null;

  const decide = async (draft: Draft, decision: 'accept' | 'reject') => {
    const r = await apiRequest(
      'POST',
      `/ai/drafts/${draft.id}/${decision}`,
      decision === 'accept' ? { deckId, ...draft.payload } : {},
    );
    if (!r.ok) return setError(r.error);
    setError(null);
    setDrafts((list) => list.filter((d) => d.id !== draft.id));
    if (decision === 'accept') onAccepted();
  };
  const edit = (id: string, field: 'front' | 'back', value: string) =>
    setDrafts((list) =>
      list.map((d) => (d.id === id ? { ...d, payload: { ...d.payload, [field]: value } } : d)),
    );

  return (
    <section aria-labelledby="ai-cards" className="space-y-3">
      <h2 id="ai-cards" className="text-xl font-semibold">
        {t('flashcardsTitle')}
      </h2>
      <p className="text-sm">{t('draftsHint', { count: drafts.length })}</p>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {decks.length === 0 ? (
        <Alert tone="info">{t('needDeck')}</Alert>
      ) : (
        <div>
          <label htmlFor={deckSelect} className="text-sm font-medium">
            {t('deck')}
          </label>
          <select
            id={deckSelect}
            className={INPUT}
            value={deckId}
            onChange={(e) => setChosen(e.target.value)}
          >
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <ul className="space-y-3">
        {drafts.map((d) => (
          <li key={d.id} className="space-y-2 rounded-lg border border-border bg-surface p-4">
            <p className="text-xs text-muted">
              {d.courseTitle} — {d.lessonTitle}
            </p>
            {(['front', 'back'] as const).map((field) => (
              <label key={field} className="block text-sm font-medium">
                {t(field)}
                <textarea
                  dir="auto"
                  rows={2}
                  maxLength={2000}
                  className={INPUT}
                  value={d.payload[field]}
                  onChange={(e) => edit(d.id, field, e.target.value)}
                />
              </label>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!deckId || !d.payload.front.trim() || !d.payload.back.trim()}
                onClick={() => void decide(d, 'accept')}
              >
                {t('accept')}
              </Button>
              <Button variant="secondary" onClick={() => void decide(d, 'reject')}>
                {t('reject')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
