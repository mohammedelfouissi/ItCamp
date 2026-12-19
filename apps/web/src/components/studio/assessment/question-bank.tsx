'use client';

import { DIFFICULTIES, QUESTION_TYPES, type Difficulty, type QuestionType } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { QuestionDrafts } from '@/components/ai/question-drafts';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { SPEC_TEMPLATES } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';

export interface BankQuestion {
  id: string;
  type: QuestionType;
  difficulty: Difficulty;
  prompt: string;
  explanation: string;
  points: number;
  spec: Record<string, unknown>;
  lessonId: string | null;
  archivedAt: string | null;
  usedInQuizzes: number;
}

export interface LessonOption {
  id: string;
  title: string;
}

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2';

interface Draft {
  id: string | null;
  type: QuestionType;
  difficulty: Difficulty;
  points: number;
  prompt: string;
  explanation: string;
  lessonId: string;
  spec: string;
  archived: boolean;
}

const emptyDraft = (type: QuestionType = 'SINGLE_CHOICE'): Draft => ({
  id: null,
  type,
  difficulty: 'MEDIUM',
  points: 1,
  prompt: '',
  explanation: '',
  lessonId: '',
  spec: JSON.stringify(SPEC_TEMPLATES[type], null, 2),
  archived: false,
});

/** Retire le champ `type` (redondant) de la spécification renvoyée par l'API, pour l'édition. */
function specText(spec: Record<string, unknown>): string {
  const { type: _type, ...rest } = spec;
  return JSON.stringify(rest, null, 2);
}

/**
 * Banque de questions du cours (FR-ASM-1) : 11 types, difficulté, barème, leçon liée (recommandations).
 * La spécification (options, bonnes réponses…) est saisie en JSON à partir d'un modèle par type et validée
 * strictement par le serveur ; une question utilisée par un quiz s'archive au lieu d'être supprimée.
 */
export function QuestionBank({ courseId, lessons }: { courseId: string; lessons: LessonOption[] }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const ids = {
    type: useId(),
    diff: useId(),
    pts: useId(),
    prompt: useId(),
    expl: useId(),
    lesson: useId(),
    spec: useId(),
  };
  const [items, setItems] = useState<BankQuestion[] | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [specError, setSpecError] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: BankQuestion[] }>(
      'GET',
      `/authoring/courses/${courseId}/questions?archived=${showArchived ? 'true' : 'false'}`,
    ).then((r) => {
      if (!alive) return;
      if (r.ok) setItems(r.data.items);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [courseId, showArchived, version]);

  const save = async () => {
    if (!draft) return;
    let spec: unknown;
    try {
      spec = JSON.parse(draft.spec);
    } catch {
      return setSpecError(true);
    }
    setSpecError(false);
    const body = {
      type: draft.type,
      difficulty: draft.difficulty,
      points: draft.points,
      prompt: draft.prompt,
      explanation: draft.explanation,
      lessonId: draft.lessonId || null,
      spec,
      ...(draft.id ? { archived: draft.archived } : {}),
    };
    const r = draft.id
      ? await apiRequest('PUT', `/authoring/questions/${draft.id}`, body)
      : await apiRequest('POST', `/authoring/courses/${courseId}/questions`, body);
    if (!r.ok) return setError(r.error);
    setError(null);
    setDraft(null);
    setVersion((v) => v + 1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setDraft(emptyDraft())}>{t('newQuestion')}</Button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          {t('showArchived')}
        </label>
      </div>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      <QuestionDrafts
        courseId={courseId}
        lessons={lessons}
        onAccepted={() => setVersion((v) => v + 1)}
      />

      {draft ? (
        <form
          method="post"
          className="space-y-3 rounded-lg border border-border bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h3 className="font-semibold">{draft.id ? t('editQuestion') : t('newQuestion')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={ids.type} className="block text-sm font-medium">
                {t('questionType')}
              </label>
              <select
                id={ids.type}
                className={INPUT}
                value={draft.type}
                disabled={draft.id !== null}
                onChange={(e) => {
                  const type = e.target.value as QuestionType;
                  setDraft({ ...draft, type, spec: JSON.stringify(SPEC_TEMPLATES[type], null, 2) });
                }}
              >
                {QUESTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`type.${type}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={ids.diff} className="block text-sm font-medium">
                {t('difficultyLabel')}
              </label>
              <select
                id={ids.diff}
                className={INPUT}
                value={draft.difficulty}
                onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as Difficulty })}
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {t(`difficulty.${d}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={ids.pts} className="block text-sm font-medium">
                {t('points')}
              </label>
              <input
                id={ids.pts}
                type="number"
                min={1}
                max={100}
                className={INPUT}
                value={draft.points}
                onChange={(e) => setDraft({ ...draft, points: e.target.valueAsNumber || 1 })}
              />
            </div>
          </div>
          <div>
            <label htmlFor={ids.prompt} className="block text-sm font-medium">
              {t('prompt')}
            </label>
            <textarea
              id={ids.prompt}
              required
              rows={3}
              maxLength={5000}
              className={INPUT}
              value={draft.prompt}
              onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor={ids.spec} className="block text-sm font-medium">
              {t('specLabel')}
            </label>
            <textarea
              id={ids.spec}
              dir="ltr"
              rows={10}
              spellCheck={false}
              aria-describedby={`${ids.spec}-hint`}
              aria-invalid={specError || undefined}
              className={`${INPUT} font-mono text-sm`}
              value={draft.spec}
              onChange={(e) => setDraft({ ...draft, spec: e.target.value })}
            />
            <p id={`${ids.spec}-hint`} className="mt-1 text-sm text-muted">
              {t(`specHint.${draft.type}`)}
            </p>
            {specError ? <Alert tone="error">{t('specInvalidJson')}</Alert> : null}
          </div>
          <div>
            <label htmlFor={ids.expl} className="block text-sm font-medium">
              {t('explanation')}
            </label>
            <textarea
              id={ids.expl}
              rows={2}
              maxLength={5000}
              className={INPUT}
              value={draft.explanation}
              onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor={ids.lesson} className="block text-sm font-medium">
              {t('linkedLesson')}
            </label>
            <select
              id={ids.lesson}
              className={INPUT}
              value={draft.lessonId}
              onChange={(e) => setDraft({ ...draft, lessonId: e.target.value })}
            >
              <option value="">{t('noLesson')}</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </div>
          {draft.id ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.archived}
                onChange={(e) => setDraft({ ...draft, archived: e.target.checked })}
              />
              {t('archived')}
            </label>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit">{t('save')}</Button>
            <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : null}

      {items === null ? (
        <p role="status">{t('loading')}</p>
      ) : items.length === 0 ? (
        <p className="text-muted">{t('noQuestion')}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((q) => (
            <li
              key={q.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-surface p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">
                  {t(`type.${q.type}`)} · {t(`difficulty.${q.difficulty}`)} ·{' '}
                  {t('pointsN', { n: q.points })}
                  {q.usedInQuizzes > 0 ? ` · ${t('usedIn', { count: q.usedInQuizzes })}` : ''}
                </p>
                <p className="line-clamp-2 whitespace-pre-line">{q.prompt}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    setDraft({
                      id: q.id,
                      type: q.type,
                      difficulty: q.difficulty,
                      points: q.points,
                      prompt: q.prompt,
                      explanation: q.explanation,
                      lessonId: q.lessonId ?? '',
                      spec: specText(q.spec),
                      archived: q.archivedAt !== null,
                    })
                  }
                >
                  {t('edit')}
                </Button>
                {q.usedInQuizzes === 0 ? (
                  <Button
                    variant="danger"
                    onClick={async () => {
                      if (!window.confirm(t('confirmDeleteQuestion'))) return;
                      const r = await apiRequest('DELETE', `/authoring/questions/${q.id}`);
                      if (!r.ok) return setError(r.error);
                      setVersion((v) => v + 1);
                    }}
                  >
                    {t('delete')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
