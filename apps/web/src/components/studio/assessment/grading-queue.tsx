'use client';

import type { PublicQuestionView, QuestionType } from '@itcamp/content';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { QuestionInput } from '@/components/assessment/question-input';
import { ReviewList, SubmissionContent } from '@/components/assessment/assignment-view';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import type { RubricCriterion, SubmissionView } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';
import type { TeamQuiz } from './quiz-builder';

interface QueueAttempt {
  id: string;
  number: number;
  status: string;
  submittedAt: string | null;
  learner: { email: string; displayName: string | null };
}

interface GraderItem {
  key: string;
  type: QuestionType;
  prompt: string;
  maxPoints: number;
  manual: boolean;
  view: PublicQuestionView;
  spec: Record<string, unknown>;
  answer: Record<string, unknown> | null;
  points: number | null;
  feedback: string | null;
}

interface GraderAttempt {
  id: string;
  number: number;
  status: string;
  learner: { email: string; displayName: string | null };
  items: GraderItem[];
}

interface QueueSubmission {
  id: string;
  number: number;
  status: string;
  submittedAt: string;
  learner: { email: string; displayName: string | null };
}

const learnerName = (l: { email: string; displayName: string | null }) => l.displayName ?? l.email;

/** Correction : réponses ouvertes des quiz en attente et soumissions d'exercices à évaluer selon la grille. */
export function GradingQueue({ courseId }: { courseId: string }) {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const [quizzes, setQuizzes] = useState<TeamQuiz[]>([]);
  const [attempts, setAttempts] = useState<(QueueAttempt & { quizTitle: string })[] | null>(null);
  const [submissions, setSubmissions] = useState<
    (QueueSubmission & { assignmentTitle: string })[] | null
  >(null);
  const [openAttempt, setOpenAttempt] = useState<string | null>(null);
  const [openSubmission, setOpenSubmission] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [q, a] = await Promise.all([
        apiRequest<{ items: TeamQuiz[] }>('GET', `/authoring/courses/${courseId}/quizzes`),
        apiRequest<{ items: { id: string; title: string; toReview: number }[] }>(
          'GET',
          `/authoring/courses/${courseId}/assignments`,
        ),
      ]);
      if (!q.ok || !a.ok) {
        if (alive) setError(!q.ok ? q.error : !a.ok ? a.error : null);
        return;
      }
      const pendingQuizzes = q.data.items.filter((x) => (x.pendingReview ?? 0) > 0);
      const attemptLists = await Promise.all(
        pendingQuizzes.map(async (quiz) => {
          const r = await apiRequest<{ items: QueueAttempt[] }>(
            'GET',
            `/authoring/quizzes/${quiz.id}/attempts?status=PENDING_REVIEW`,
          );
          return r.ok ? r.data.items.map((x) => ({ ...x, quizTitle: quiz.title })) : [];
        }),
      );
      const subLists = await Promise.all(
        a.data.items
          .filter((x) => x.toReview > 0)
          .map(async (assignment) => {
            const r = await apiRequest<{ items: QueueSubmission[] }>(
              'GET',
              `/authoring/assignments/${assignment.id}/submissions`,
            );
            return r.ok
              ? r.data.items
                  .filter((s) => s.status === 'SUBMITTED')
                  .map((s) => ({ ...s, assignmentTitle: assignment.title }))
              : [];
          }),
      );
      if (!alive) return;
      setQuizzes(q.data.items);
      setAttempts(attemptLists.flat());
      setSubmissions(subLists.flat());
    })();
    return () => {
      alive = false;
    };
  }, [courseId, version]);

  const close = () => {
    setOpenAttempt(null);
    setOpenSubmission(null);
    setVersion((v) => v + 1);
  };

  if (openAttempt) return <AttemptGrader attemptId={openAttempt} onDone={close} />;
  if (openSubmission) return <SubmissionGrader submissionId={openSubmission} onDone={close} />;

  return (
    <div className="space-y-6">
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      <section aria-labelledby="grade-quizzes" className="space-y-2">
        <h3 id="grade-quizzes" className="font-semibold">
          {t('quizAnswersToGrade')}
        </h3>
        {attempts === null ? (
          <p role="status">{t('loading')}</p>
        ) : attempts.length === 0 ? (
          <p className="text-muted">{quizzes.length === 0 ? t('noQuiz') : t('nothingToGrade')}</p>
        ) : (
          <ul className="space-y-2">
            {attempts.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-sm"
              >
                <span>
                  {a.quizTitle} · {learnerName(a.learner)} · {t('attemptN', { n: a.number })}
                  {a.submittedAt
                    ? ` · ${format.dateTime(new Date(a.submittedAt), { dateStyle: 'medium' })}`
                    : ''}
                </span>
                <Button variant="secondary" onClick={() => setOpenAttempt(a.id)}>
                  {t('grade')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="grade-submissions" className="space-y-2">
        <h3 id="grade-submissions" className="font-semibold">
          {t('submissionsToGrade')}
        </h3>
        {submissions === null ? (
          <p role="status">{t('loading')}</p>
        ) : submissions.length === 0 ? (
          <p className="text-muted">{t('nothingToGrade')}</p>
        ) : (
          <ul className="space-y-2">
            {submissions.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-sm"
              >
                <span>
                  {s.assignmentTitle} · {learnerName(s.learner)} ·{' '}
                  {t('submissionN', { n: s.number })} ·{' '}
                  {format.dateTime(new Date(s.submittedAt), { dateStyle: 'medium' })}
                </span>
                <Button variant="secondary" onClick={() => setOpenSubmission(s.id)}>
                  {t('grade')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AttemptGrader({ attemptId, onDone }: { attemptId: string; onDone: () => void }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const [attempt, setAttempt] = useState<GraderAttempt | null>(null);
  const [grades, setGrades] = useState<Record<string, { points: string; feedback: string }>>({});
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    void apiRequest<GraderAttempt>('GET', `/authoring/attempts/${attemptId}`).then((r) => {
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      setAttempt(r.data);
      setGrades(
        Object.fromEntries(
          r.data.items
            .filter((i) => i.manual)
            .map((i) => [
              i.key,
              { points: i.points === null ? '' : String(i.points), feedback: i.feedback ?? '' },
            ]),
        ),
      );
    });
    return () => {
      alive = false;
    };
  }, [attemptId]);

  if (!attempt)
    return error ? (
      <Alert tone="error">{errorMessage(error)}</Alert>
    ) : (
      <p role="status">{t('loading')}</p>
    );

  return (
    <form
      method="post"
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const payload = Object.entries(grades)
          .filter(([, g]) => g.points.trim() !== '')
          .map(([itemKey, g]) => ({
            itemKey,
            points: Number(g.points),
            ...(g.feedback.trim() ? { feedback: g.feedback.trim() } : {}),
          }));
        const r = await apiRequest('PUT', `/authoring/attempts/${attemptId}/grades`, {
          grades: payload,
        });
        if (!r.ok) return setError(r.error);
        onDone();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {learnerName(attempt.learner)} · {t('attemptN', { n: attempt.number })}
        </h3>
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('backToList')}
        </Button>
      </div>
      <ol className="space-y-4">
        {attempt.items.map((item, index) => (
          <li key={item.key} className="space-y-2 rounded-lg border border-border bg-surface p-4">
            <p className="font-medium">
              <span className="text-muted">{t('questionN', { n: index + 1 })} · </span>
              <span className="whitespace-pre-line">{item.prompt}</span>
            </p>
            <QuestionInput
              item={{
                key: item.key,
                type: item.type,
                prompt: item.prompt,
                view: item.view,
                answer: item.answer,
              }}
              value={item.answer}
              onChange={() => undefined}
              disabled
            />
            {item.manual ? (
              <GradeFields
                max={item.maxPoints}
                notes={typeof item.spec.graderNotes === 'string' ? item.spec.graderNotes : ''}
                value={grades[item.key] ?? { points: '', feedback: '' }}
                onChange={(v) => setGrades({ ...grades, [item.key]: v })}
              />
            ) : (
              <p className="text-sm text-muted">
                {t('autoGraded', { points: item.points ?? 0, max: item.maxPoints })}
              </p>
            )}
          </li>
        ))}
      </ol>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      <Button type="submit">{t('saveGrades')}</Button>
    </form>
  );
}

function GradeFields({
  max,
  notes,
  value,
  onChange,
}: {
  max: number;
  notes: string;
  value: { points: string; feedback: string };
  onChange: (v: { points: string; feedback: string }) => void;
}) {
  const t = useTranslations('Assessment');
  const pointsId = useId();
  const feedbackId = useId();
  return (
    <div className="space-y-2 rounded-md border border-border bg-bg p-3">
      {notes ? (
        <p className="whitespace-pre-line text-sm text-muted">
          {t('graderNotes')} : {notes}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={pointsId} className="block text-sm font-medium">
            {t('pointsOutOf', { max })}
          </label>
          <input
            id={pointsId}
            type="number"
            min={0}
            max={max}
            step="0.25"
            value={value.points}
            onChange={(e) => onChange({ ...value, points: e.target.value })}
            className="mt-1 w-28 rounded-md border border-border bg-surface px-3 py-2"
          />
        </div>
        <div className="min-w-60 flex-1">
          <label htmlFor={feedbackId} className="block text-sm font-medium">
            {t('feedback')}
          </label>
          <textarea
            id={feedbackId}
            rows={2}
            maxLength={5000}
            value={value.feedback}
            onChange={(e) => onChange({ ...value, feedback: e.target.value })}
            className="mt-1 block w-full rounded-md border border-border bg-surface px-3 py-2"
          />
        </div>
      </div>
    </div>
  );
}

function SubmissionGrader({ submissionId, onDone }: { submissionId: string; onDone: () => void }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const feedbackId = useId();
  const [sub, setSub] = useState<
    (SubmissionView & { rubric: RubricCriterion[]; assignmentTitle: string }) | null
  >(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    void apiRequest<SubmissionView & { rubric: RubricCriterion[]; assignmentTitle: string }>(
      'GET',
      `/authoring/submissions/${submissionId}`,
    ).then((r) => {
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      setSub(r.data);
      setScores(Object.fromEntries(r.data.rubric.map((c) => [c.id, 0])));
    });
    return () => {
      alive = false;
    };
  }, [submissionId]);

  if (!sub)
    return error ? (
      <Alert tone="error">{errorMessage(error)}</Alert>
    ) : (
      <p role="status">{t('loading')}</p>
    );
  const maxTotal = sub.rubric.reduce((s, c) => s + c.maxPoints, 0);
  const total = Object.values(scores).reduce((a, b) => a + b, 0);

  const send = async (decision: 'ACCEPTED' | 'CHANGES_REQUESTED') => {
    const r = await apiRequest('POST', `/authoring/submissions/${submissionId}/reviews`, {
      decision,
      scores,
      feedback: feedback.trim(),
    });
    if (!r.ok) return setError(r.error);
    onDone();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {sub.assignmentTitle} · {learnerName(sub.learner)} · {t('submissionN', { n: sub.number })}
        </h3>
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('backToList')}
        </Button>
      </div>
      <SubmissionContent submission={sub} />
      <p className="text-xs text-muted">{t('codeNotExecutedReview')}</p>
      <ReviewList reviews={sub.reviews} rubric={sub.rubric} maxTotal={maxTotal} />
      <fieldset className="space-y-2 rounded-lg border border-border bg-surface p-4">
        <legend className="font-semibold">{t('rubric')}</legend>
        {sub.rubric.map((c) => (
          <label key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              <span className="font-medium">{c.title}</span>
              {c.description ? <span className="block text-muted">{c.description}</span> : null}
            </span>
            <span className="flex items-center gap-1">
              <input
                type="number"
                min={0}
                max={c.maxPoints}
                step={1}
                value={scores[c.id] ?? 0}
                onChange={(e) =>
                  setScores({
                    ...scores,
                    [c.id]: Math.max(
                      0,
                      Math.min(c.maxPoints, Math.round(e.target.valueAsNumber || 0)),
                    ),
                  })
                }
                className="w-20 rounded-md border border-border bg-bg px-2 py-1"
              />
              / {c.maxPoints}
            </span>
          </label>
        ))}
        <p className="text-sm font-medium" role="status">
          {t('total', { total, max: maxTotal })}
        </p>
      </fieldset>
      <div>
        <label htmlFor={feedbackId} className="block text-sm font-medium">
          {t('feedback')}
        </label>
        <textarea
          id={feedbackId}
          required
          rows={4}
          maxLength={10_000}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2"
        />
      </div>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!feedback.trim()} onClick={() => void send('ACCEPTED')}>
          {t('accept')}
        </Button>
        <Button
          variant="secondary"
          disabled={!feedback.trim()}
          onClick={() => void send('CHANGES_REQUESTED')}
        >
          {t('requestChanges')}
        </Button>
      </div>
    </div>
  );
}
