'use client';

import { DIFFICULTIES, type Difficulty, type QuestionSpec } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import { useAiLanguage, useAiStatus } from '@/lib/ai';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { AiNotice } from './assistant-chat';

interface Draft {
  id: string;
  lessonTitle: string;
  payload: { prompt: string; explanation: string; difficulty: Difficulty; spec: QuestionSpec };
}

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2';

/** Options proposées, bonnes réponses signalées par du texte (pas seulement par la couleur). */
function Options({ spec }: { spec: QuestionSpec }) {
  const t = useTranslations('Ai');
  if (spec.type === 'TRUE_FALSE') return <p>{spec.correct ? t('true') : t('false')}</p>;
  if (spec.type !== 'SINGLE_CHOICE' && spec.type !== 'MULTIPLE_CHOICE') return null;
  const correct = new Set<string>(Array.isArray(spec.correct) ? spec.correct : [spec.correct]);
  return (
    <ul className="list-disc ps-5">
      {spec.options.map((o) => (
        <li key={o.id}>
          {o.text} {correct.has(o.id) ? <strong>({t('correct')})</strong> : null}
        </li>
      ))}
    </ul>
  );
}

/** Questions proposées par l'assistant : chacune est relue puis ajoutée à la banque, ou écartée (FR-AI-2). */
export function QuestionDrafts({
  courseId,
  lessons,
  onAccepted,
}: {
  courseId: string;
  lessons: { id: string; title: string }[];
  onAccepted: () => void;
}) {
  const t = useTranslations('Ai');
  const tAssessment = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const language = useAiLanguage();
  const ids = { lesson: useId(), difficulty: useId() };
  const [version, setVersion] = useState(0);
  const status = useAiStatus(version);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [lessonId, setLessonId] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('MEDIUM');
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: Draft[] }>(
      'GET',
      `/ai/drafts?kind=QUESTION&courseId=${courseId}`,
    ).then((r) => {
      if (alive && r.ok) setDrafts(r.data.items);
    });
    return () => {
      alive = false;
    };
  }, [courseId, version]);

  const reload = () => setVersion((v) => v + 1);
  if (!status?.enabled && drafts.length === 0) return null;

  const generate = async () => {
    setBusy(true);
    setError(null);
    const r = await apiRequest('POST', `/ai/courses/${courseId}/questions`, {
      lessonId,
      difficulty,
      count,
      language,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    reload();
  };

  const decide = async (id: string, decision: 'accept' | 'reject') => {
    const r = await apiRequest('POST', `/ai/drafts/${id}/${decision}`, {});
    if (!r.ok) return setError(r.error);
    setError(null);
    reload();
    if (decision === 'accept') onAccepted();
  };

  return (
    <section
      aria-labelledby="ai-questions"
      className="space-y-4 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id="ai-questions" className="font-semibold">
        {t('questionsTitle')}
      </h3>
      {status?.enabled ? (
        <>
          <AiNotice status={status} />
          <form
            method="post"
            className="grid items-end gap-3 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              void generate();
            }}
          >
            <div className="sm:col-span-2">
              <label htmlFor={ids.lesson} className="text-sm font-medium">
                {t('lesson')}
              </label>
              <select
                id={ids.lesson}
                required
                className={INPUT}
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
              >
                <option value="">—</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={ids.difficulty} className="text-sm font-medium">
                {t('difficulty')}
              </label>
              <select
                id={ids.difficulty}
                className={INPUT}
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {tAssessment(`difficulty.${d}`)}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label={t('count')}
              type="number"
              min={1}
              max={10}
              required
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
            <Button type="submit" busy={busy} disabled={!status.available || !lessonId}>
              {t('generateQuestions')}
            </Button>
          </form>
          <p role="status" className="text-sm text-muted">
            {busy ? t('thinking') : ''}
          </p>
        </>
      ) : null}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {drafts.length > 0 ? (
        <>
          <p className="text-sm">{t('draftsHint', { count: drafts.length })}</p>
          <ul className="space-y-3">
            {drafts.map((d) => (
              <li key={d.id} className="space-y-2 rounded-md border border-border bg-bg p-3">
                <p className="text-xs text-muted">
                  {d.lessonTitle} · {tAssessment(`difficulty.${d.payload.difficulty}`)}
                </p>
                <p className="font-medium">{d.payload.prompt}</p>
                <Options spec={d.payload.spec} />
                {d.payload.explanation ? (
                  <p className="text-sm text-muted">{d.payload.explanation}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    aria-label={`${t('accept')} : ${d.payload.prompt}`}
                    onClick={() => void decide(d.id, 'accept')}
                  >
                    {t('accept')}
                  </Button>
                  <Button
                    variant="secondary"
                    aria-label={`${t('reject')} : ${d.payload.prompt}`}
                    onClick={() => void decide(d.id, 'reject')}
                  >
                    {t('reject')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
