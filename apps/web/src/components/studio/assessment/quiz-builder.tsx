'use client';

import { REVEAL_POLICIES, type RevealPolicy } from '@itcamp/content';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';
import type { BankQuestion } from './question-bank';

export interface TeamQuiz {
  id: string;
  title: string;
  description: string;
  timeLimitMinutes: number | null;
  maxAttempts: number | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  passPercent: number;
  revealPolicy: RevealPolicy;
  requiredForCertificate: boolean;
  isPublished: boolean;
  questionCount?: number;
  attemptCount?: number;
  pendingReview?: number;
  questions?: BankQuestion[];
}

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2';

/** Quiz du cours (FR-ASM-3) : réglages (temps, tentatives, mélange, seuil, corrigés) et questions ordonnées. */
export function QuizBuilder({ courseId }: { courseId: string }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const [quizzes, setQuizzes] = useState<TeamQuiz[] | null>(null);
  const [title, setTitle] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: TeamQuiz[] }>('GET', `/authoring/courses/${courseId}/quizzes`).then(
      (r) => {
        if (!alive) return;
        if (r.ok) setQuizzes(r.data.items);
        else setError(r.error);
      },
    );
    return () => {
      alive = false;
    };
  }, [courseId, version]);

  if (editing) {
    return (
      <QuizSettings
        quizId={editing}
        courseId={courseId}
        onBack={() => {
          setEditing(null);
          setVersion((v) => v + 1);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <form
        method="post"
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await apiRequest<TeamQuiz>('POST', `/authoring/courses/${courseId}/quizzes`, {
            title: title.trim(),
          });
          if (!r.ok) return setError(r.error);
          setTitle('');
          setEditing(r.data.id);
        }}
      >
        <Field
          label={t('newQuiz')}
          value={title}
          required
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" disabled={!title.trim()}>
          {t('create')}
        </Button>
      </form>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {quizzes === null ? (
        <p role="status">{t('loading')}</p>
      ) : quizzes.length === 0 ? (
        <p className="text-muted">{t('noQuiz')}</p>
      ) : (
        <ul className="space-y-2">
          {quizzes.map((q) => (
            <li
              key={q.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3"
            >
              <div>
                <p className="font-medium">{q.title}</p>
                <p className="text-xs text-muted">
                  {q.isPublished ? t('published') : t('draft')} ·{' '}
                  {t('questionCount', { count: q.questionCount ?? 0 })} ·{' '}
                  {t('attemptCount', { count: q.attemptCount ?? 0 })}
                  {q.pendingReview ? ` · ${t('toGrade', { count: q.pendingReview })}` : ''}
                </p>
              </div>
              <Button variant="secondary" onClick={() => setEditing(q.id)}>
                {t('edit')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function QuizSettings({
  quizId,
  courseId,
  onBack,
}: {
  quizId: string;
  courseId: string;
  onBack: () => void;
}) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const ids = { desc: useId(), time: useId(), attempts: useId(), pass: useId(), reveal: useId() };
  const [quiz, setQuiz] = useState<TeamQuiz | null>(null);
  const [bank, setBank] = useState<BankQuestion[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      apiRequest<TeamQuiz>('GET', `/authoring/quizzes/${quizId}`),
      apiRequest<{ items: BankQuestion[] }>('GET', `/authoring/courses/${courseId}/questions`),
    ]).then(([q, b]) => {
      if (!alive) return;
      if (!q.ok) return setError(q.error);
      setQuiz(q.data);
      setSelected((q.data.questions ?? []).map((x) => x.id));
      if (b.ok) setBank(b.data.items);
    });
    return () => {
      alive = false;
    };
  }, [quizId, courseId]);

  if (!quiz)
    return error ? (
      <Alert tone="error">{errorMessage(error)}</Alert>
    ) : (
      <p role="status">{t('loading')}</p>
    );
  const byId = new Map([...bank, ...(quiz.questions ?? [])].map((q) => [q.id, q]));

  const save = async () => {
    setSaved(false);
    const questions = await apiRequest('PUT', `/authoring/quizzes/${quizId}/questions`, {
      questionIds: selected,
    });
    if (!questions.ok) return setError(questions.error);
    const r = await apiRequest<TeamQuiz>('PATCH', `/authoring/quizzes/${quizId}`, {
      title: quiz.title,
      description: quiz.description,
      timeLimitMinutes: quiz.timeLimitMinutes,
      maxAttempts: quiz.maxAttempts,
      shuffleQuestions: quiz.shuffleQuestions,
      shuffleOptions: quiz.shuffleOptions,
      passPercent: quiz.passPercent,
      revealPolicy: quiz.revealPolicy,
      requiredForCertificate: quiz.requiredForCertificate,
      isPublished: quiz.isPublished,
    });
    if (!r.ok) return setError(r.error);
    setError(null);
    setSaved(true);
  };

  const move = (from: number, to: number) => {
    const next = [...selected];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    setSelected(next);
  };
  const optionalNumber = (value: number) => (Number.isFinite(value) && value > 0 ? value : null);

  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{t('quizSettings')}</h3>
        <Button type="button" variant="secondary" onClick={onBack}>
          {t('backToList')}
        </Button>
      </div>
      <Field
        label={t('title')}
        value={quiz.title}
        required
        maxLength={160}
        onChange={(e) => setQuiz({ ...quiz, title: e.target.value })}
      />
      <div>
        <label htmlFor={ids.desc} className="block text-sm font-medium">
          {t('description')}
        </label>
        <textarea
          id={ids.desc}
          rows={2}
          maxLength={5000}
          className={INPUT}
          value={quiz.description}
          onChange={(e) => setQuiz({ ...quiz, description: e.target.value })}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={ids.time} className="block text-sm font-medium">
            {t('timeLimitMinutes')}
          </label>
          <input
            id={ids.time}
            type="number"
            min={1}
            max={600}
            className={INPUT}
            value={quiz.timeLimitMinutes ?? ''}
            onChange={(e) =>
              setQuiz({ ...quiz, timeLimitMinutes: optionalNumber(e.target.valueAsNumber) })
            }
          />
        </div>
        <div>
          <label htmlFor={ids.attempts} className="block text-sm font-medium">
            {t('maxAttempts')}
          </label>
          <input
            id={ids.attempts}
            type="number"
            min={1}
            max={100}
            className={INPUT}
            value={quiz.maxAttempts ?? ''}
            onChange={(e) =>
              setQuiz({ ...quiz, maxAttempts: optionalNumber(e.target.valueAsNumber) })
            }
          />
        </div>
        <div>
          <label htmlFor={ids.pass} className="block text-sm font-medium">
            {t('passPercent')}
          </label>
          <input
            id={ids.pass}
            type="number"
            min={0}
            max={100}
            className={INPUT}
            value={quiz.passPercent}
            onChange={(e) =>
              setQuiz({
                ...quiz,
                passPercent: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 70,
              })
            }
          />
        </div>
      </div>
      <p className="text-xs text-muted">{t('emptyMeansNoLimit')}</p>
      <div>
        <label htmlFor={ids.reveal} className="block text-sm font-medium">
          {t('revealPolicyLabel')}
        </label>
        <select
          id={ids.reveal}
          className={INPUT}
          value={quiz.revealPolicy}
          onChange={(e) => setQuiz({ ...quiz, revealPolicy: e.target.value as RevealPolicy })}
        >
          {REVEAL_POLICIES.map((p) => (
            <option key={p} value={p}>
              {t(`revealPolicy.${p}`)}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="space-y-1">
        <legend className="sr-only">{t('options')}</legend>
        {(
          [
            ['shuffleQuestions', 'shuffleQuestions'],
            ['shuffleOptions', 'shuffleOptions'],
            ['requiredForCertificate', 'requiredForCertificateOption'],
            ['isPublished', 'publishQuiz'],
          ] as const
        ).map(([field, label]) => (
          <label key={field} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={quiz[field]}
              onChange={(e) => setQuiz({ ...quiz, [field]: e.target.checked })}
            />
            {t(label)}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted">{t('publishQuizHint')}</p>

      <section aria-labelledby="quiz-questions" className="space-y-2">
        <h4 id="quiz-questions" className="font-semibold">
          {t('quizQuestions', { count: selected.length })}
        </h4>
        <ol className="space-y-1">
          {selected.map((id, index) => (
            <li
              key={id}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 text-sm"
            >
              <span className="line-clamp-1">
                {index + 1}. {byId.get(id)?.prompt ?? id}
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                  aria-label={t('moveUp', { item: index + 1 })}
                  className="rounded-md border border-border p-1 disabled:opacity-40"
                >
                  <ArrowUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={index === selected.length - 1}
                  onClick={() => move(index, index + 1)}
                  aria-label={t('moveDown', { item: index + 1 })}
                  className="rounded-md border border-border p-1 disabled:opacity-40"
                >
                  <ArrowDown aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(selected.filter((x) => x !== id))}
                  className="rounded-md border border-border px-2 text-xs"
                >
                  {t('remove')}
                </button>
              </span>
            </li>
          ))}
        </ol>
        <details className="rounded-md border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">{t('addFromBank')}</summary>
          <ul className="mt-2 space-y-1">
            {bank
              .filter((q) => !selected.includes(q.id))
              .map((q) => (
                <li key={q.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="line-clamp-1">
                    <span className="text-muted">{t(`type.${q.type}`)} · </span>
                    {q.prompt}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 text-primary underline"
                    onClick={() => setSelected([...selected, q.id])}
                  >
                    {t('add')}
                  </button>
                </li>
              ))}
          </ul>
        </details>
      </section>

      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {saved ? <Alert tone="success">{t('savedQuiz')}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit">{t('save')}</Button>
        {quiz.attemptCount ? null : (
          <Button
            type="button"
            variant="danger"
            onClick={async () => {
              if (!window.confirm(t('confirmDeleteQuiz'))) return;
              const r = await apiRequest('DELETE', `/authoring/quizzes/${quizId}`);
              if (!r.ok) return setError(r.error);
              onBack();
            }}
          >
            {t('deleteQuiz')}
          </Button>
        )}
      </div>
    </form>
  );
}
