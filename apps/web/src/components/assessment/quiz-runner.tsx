'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import {
  type Answer,
  type AttemptView,
  type LearnerQuiz,
  describeCorrect,
  formatRemaining,
  isAnswered,
} from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { QuestionInput } from './question-input';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Passage d'un quiz : présentation, démarrage ou reprise, enregistrement automatique de chaque réponse, minuteur
 * aligné sur l'horloge du serveur (seule l'échéance du serveur fait foi), soumission, puis résultat.
 */
export function QuizRunner({ initial }: { initial: LearnerQuiz }) {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const [quiz, setQuiz] = useState(initial);
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer | null>>({});
  const [saving, setSaving] = useState<Record<string, SaveState>>({});
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);
  const submitRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const timers = useRef(new Map<string, number>());
  const submitting = useRef(false);

  const refreshQuiz = useCallback(async () => {
    const result = await apiRequest<LearnerQuiz>('GET', `/learning/quizzes/${initial.id}`);
    if (result.ok) setQuiz(result.data);
  }, [initial.id]);

  const show = useCallback((view: AttemptView) => {
    if (view.serverNow) setOffset(new Date(view.serverNow).getTime() - Date.now());
    setAttempt(view);
    setAnswers(Object.fromEntries(view.items.map((i) => [i.key, i.answer])));
    setSaving({});
  }, []);

  const open = async (attemptId: string) => {
    setError(null);
    const result = await apiRequest<AttemptView>('GET', `/learning/attempts/${attemptId}`);
    if (!result.ok) return setError(result.error);
    show(result.data);
  };

  const start = async () => {
    setBusy(true);
    setError(null);
    const result = await apiRequest<AttemptView>('POST', `/learning/quizzes/${quiz.id}/attempts`);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    show(result.data);
  };

  const submit = useCallback(async () => {
    if (!attempt || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    for (const timer of timers.current.values()) window.clearTimeout(timer);
    timers.current.clear();
    // Les réponses en attente sont envoyées avant la soumission.
    for (const [key, answer] of Object.entries(answers)) {
      if (saving[key] === 'saving' && answer) {
        await apiRequest('PUT', `/learning/attempts/${attempt.id}/answers/${key}`, { answer });
      }
    }
    const result = await apiRequest<AttemptView>('POST', `/learning/attempts/${attempt.id}/submit`);
    submitting.current = false;
    setBusy(false);
    if (!result.ok) return setError(result.error);
    show(result.data);
    void refreshQuiz();
  }, [answers, attempt, refreshQuiz, saving, show]);

  const save = (key: string, answer: Answer) => {
    if (!attempt) return;
    setAnswers((a) => ({ ...a, [key]: answer }));
    setSaving((s) => ({ ...s, [key]: 'saving' }));
    const previous = timers.current.get(key);
    if (previous) window.clearTimeout(previous);
    const attemptId = attempt.id;
    timers.current.set(
      key,
      window.setTimeout(() => {
        timers.current.delete(key);
        void apiRequest('PUT', `/learning/attempts/${attemptId}/answers/${key}`, { answer }).then(
          (result) => {
            if (!result.ok) {
              setSaving((s) => ({ ...s, [key]: 'error' }));
              setError(result.error);
              // Échéance dépassée côté serveur : on affiche le résultat clôturé par le serveur.
              if (result.error.code === 'attempt_expired') void open(attemptId);
              return;
            }
            setSaving((s) => ({ ...s, [key]: 'saved' }));
          },
        );
      }, 600),
    );
  };

  const inProgress = attempt?.status === 'IN_PROGRESS';
  const deadline = inProgress && attempt.deadlineAt ? new Date(attempt.deadlineAt).getTime() : null;
  const remaining = deadline === null ? null : deadline - (now + offset);

  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  // Minuteur : à l'échéance (horloge du serveur), les réponses enregistrées sont soumises automatiquement.
  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (deadline - (current + offset) <= 0) void submitRef.current();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, offset]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) window.clearTimeout(timer);
    };
  }, []);

  if (attempt && inProgress) {
    const answered = attempt.items.filter((i) => isAnswered(answers[i.key] ?? null)).length;
    return (
      <div className="space-y-6">
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
          <p role="status" className="text-sm">
            {t('answeredCount', { answered, total: attempt.items.length })}
          </p>
          {remaining !== null ? (
            <p className="font-mono text-sm" dir="ltr">
              <span className="sr-only">{t('timeLeft')} </span>
              <span aria-hidden="true">⏱ </span>
              {formatRemaining(remaining)}
            </p>
          ) : null}
        </div>
        {remaining !== null && remaining < 60_000 && remaining > 0 ? (
          <Alert tone="info">{t('lastMinute')}</Alert>
        ) : null}
        {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
        <ol className="space-y-6">
          {attempt.items.map((item, index) => (
            <li key={item.key} className="space-y-3 rounded-lg border border-border bg-surface p-4">
              <h2 className="font-semibold">
                <span className="text-muted">{t('questionN', { n: index + 1 })} · </span>
                <span className="whitespace-pre-line">{item.prompt}</span>
              </h2>
              <QuestionInput
                item={item}
                value={answers[item.key] ?? null}
                onChange={(answer) => save(item.key, answer)}
              />
              <p className="text-xs text-muted" aria-live="polite">
                {saving[item.key] === 'saving'
                  ? t('saving')
                  : saving[item.key] === 'saved'
                    ? t('saved')
                    : saving[item.key] === 'error'
                      ? t('saveFailed')
                      : null}
              </p>
            </li>
          ))}
        </ol>
        <Button
          busy={busy}
          onClick={() => {
            if (answered < attempt.items.length && !window.confirm(t('confirmIncomplete'))) return;
            void submit();
          }}
        >
          {t('submit')}
        </Button>
      </div>
    );
  }

  if (attempt) return <AttemptResult attempt={attempt} onBack={() => setAttempt(null)} />;

  return (
    <div className="space-y-6">
      {quiz.description ? <p className="whitespace-pre-line">{quiz.description}</p> : null}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">{t('questions')}</dt>
          <dd>{quiz.questionCount}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('timeLimit')}</dt>
          <dd>
            {quiz.timeLimitMinutes ? t('minutes', { m: quiz.timeLimitMinutes }) : t('noLimit')}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('attemptsAllowed')}</dt>
          <dd>
            {quiz.maxAttempts
              ? t('attemptsUsed', { used: quiz.attemptsUsed, max: quiz.maxAttempts })
              : t('unlimited')}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('passThreshold')}</dt>
          <dd>{quiz.passPercent} %</dd>
        </div>
      </dl>
      {quiz.requiredForCertificate ? (
        <p className="text-sm">{t('requiredForCertificate')}</p>
      ) : null}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {quiz.canStart ? (
        <Button busy={busy} onClick={() => void start()}>
          {quiz.attempts.some((a) => a.status === 'IN_PROGRESS') ? t('resume') : t('start')}
        </Button>
      ) : (
        <Alert tone="info">{t('noAttemptLeft')}</Alert>
      )}
      {quiz.attempts.length > 0 ? (
        <section aria-labelledby="history" className="space-y-2">
          <h2 id="history" className="text-xl font-semibold">
            {t('history')}
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {quiz.attempts.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span>
                  {t('attemptN', { n: a.number })} ·{' '}
                  {format.dateTime(new Date(a.startedAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
                <span>
                  {a.status === 'GRADED'
                    ? `${a.percent ?? 0} % · ${a.passed ? t('passed') : t('failed')}`
                    : t(`status.${a.status}`)}
                </span>
                {a.status !== 'IN_PROGRESS' ? (
                  <button
                    type="button"
                    className="text-primary underline"
                    onClick={() => void open(a.id)}
                  >
                    {t('viewResult')}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function AttemptResult({ attempt, onBack }: { attempt: AttemptView; onBack: () => void }) {
  const t = useTranslations('Assessment');
  const pending = attempt.status === 'PENDING_REVIEW';
  return (
    <div className="space-y-6">
      <section
        aria-labelledby="result"
        className="space-y-2 rounded-lg border border-border bg-surface p-4"
      >
        <h2 id="result" className="text-xl font-semibold">
          {t('resultTitle', { n: attempt.number })}
        </h2>
        {pending ? (
          <p role="status">{t('pendingReview')}</p>
        ) : (
          <p role="status" className="text-lg">
            {t('score', {
              score: attempt.score ?? 0,
              max: attempt.maxScore,
              percent: attempt.percent ?? 0,
            })}{' '}
            <strong className={attempt.passed ? 'text-success-text' : 'text-error-text'}>
              {attempt.passed ? t('passed') : t('failed')}
            </strong>
          </p>
        )}
        {attempt.reveal === false ? (
          <p className="text-sm text-muted">{t('answersHidden')}</p>
        ) : null}
      </section>

      {attempt.analysis ? (
        <section aria-labelledby="analysis" className="space-y-2">
          <h2 id="analysis" className="text-xl font-semibold">
            {t('analysis')}
          </h2>
          <ul className="flex flex-wrap gap-3 text-sm">
            {Object.entries(attempt.analysis.byDifficulty).map(([level, v]) => (
              <li key={level} className="rounded-md border border-border px-3 py-1">
                {t(`difficulty.${level}`)} : {v.earned} / {v.max}
              </li>
            ))}
          </ul>
          {attempt.analysis.recommendations.length > 0 ? (
            <div className="space-y-1">
              <p className="font-medium">{t('reviewLessons')}</p>
              <ul className="list-disc ps-6">
                {attempt.analysis.recommendations.map((r) => (
                  <li key={r.lessonSlug}>
                    <Link
                      href={`/catalog/${r.courseSlug}/${r.lessonSlug}`}
                      className="text-primary underline"
                    >
                      {r.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <ol className="space-y-4">
        {attempt.items.map((item, index) => (
          <li key={item.key} className="space-y-3 rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h3 className="font-semibold">
                <span className="text-muted">{t('questionN', { n: index + 1 })} · </span>
                <span className="whitespace-pre-line">{item.prompt}</span>
              </h3>
              <span className="text-sm">
                {item.status ? t(`itemStatus.${item.status}`) : null}
                {item.points !== null && item.points !== undefined
                  ? ` · ${item.points} / ${item.maxPoints}`
                  : null}
              </span>
            </div>
            <QuestionInput item={item} value={item.answer} onChange={() => undefined} disabled />
            {item.feedback ? (
              <p className="rounded-md border border-border bg-bg p-2 text-sm">
                <span className="font-medium">{t('feedback')} : </span>
                {item.feedback}
              </p>
            ) : null}
            {item.correct !== undefined && item.correct !== null ? (
              <p className="text-sm">
                <span className="font-medium">{t('correctAnswer')} : </span>
                {item.view.type === 'TRUE_FALSE'
                  ? (item.correct as { value: boolean }).value
                    ? t('true')
                    : t('false')
                  : describeCorrect(item)}
              </p>
            ) : null}
            {item.explanation ? (
              <p className="whitespace-pre-line text-sm text-muted">
                <span className="font-medium">{t('explanation')} : </span>
                {item.explanation}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      <Button variant="secondary" onClick={onBack}>
        {t('backToQuiz')}
      </Button>
    </div>
  );
}
