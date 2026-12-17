'use client';

import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { Alert, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { AssignmentEditor } from './assignment-editor';
import { GradingQueue } from './grading-queue';
import { type LessonOption, QuestionBank } from './question-bank';
import { QuizBuilder } from './quiz-builder';

const TABS = ['questions', 'quizzes', 'assignments', 'grading', 'stats'] as const;
type Tab = (typeof TABS)[number];

interface CourseStats {
  enrollments: {
    active: number;
    completed: number;
    withdrawn: number;
    completionPercent: number | null;
  };
  quizzes: {
    id: string;
    title: string;
    isPublished: boolean;
    attempts: number;
    learners: number;
    passedLearners: number;
    averagePercent: number | null;
    pendingReview: number;
    questions: { questionId: string; prompt: string; answers: number; successPercent: number }[];
  }[];
  assignments: {
    id: string;
    title: string;
    learners: number;
    toReview: number;
    accepted: number;
  }[];
  certificatesIssued: number;
}

/** Évaluations du cours dans l'atelier : onglets clavier (motif WAI-ARIA « tabs »). */
export function AssessmentStudio({
  courseId,
  lessons,
}: {
  courseId: string;
  lessons: LessonOption[];
}) {
  const t = useTranslations('Assessment');
  const [tab, setTab] = useState<Tab>('questions');

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = TABS[(index + delta + TABS.length) % TABS.length]!;
    setTab(next);
    document.getElementById(`assess-tab-${next}`)?.focus();
  };

  return (
    <section aria-labelledby="assessment-title" className="space-y-4">
      <h2 id="assessment-title" className="text-2xl font-semibold">
        {t('studioTitle')}
      </h2>
      <div
        role="tablist"
        aria-label={t('studioTitle')}
        className="flex flex-wrap gap-1 border-b border-border"
      >
        {TABS.map((key, index) => (
          <button
            key={key}
            id={`assess-tab-${key}`}
            role="tab"
            type="button"
            aria-selected={tab === key}
            aria-controls={`assess-panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            onKeyDown={(e) => onKey(e, index)}
            className={`rounded-t-md px-3 py-2 text-sm ${tab === key ? 'border border-b-0 border-border bg-surface font-semibold' : 'text-muted hover:text-fg'}`}
          >
            {t(`tab.${key}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`assess-panel-${tab}`} aria-labelledby={`assess-tab-${tab}`}>
        {tab === 'questions' ? <QuestionBank courseId={courseId} lessons={lessons} /> : null}
        {tab === 'quizzes' ? <QuizBuilder courseId={courseId} /> : null}
        {tab === 'assignments' ? <AssignmentEditor courseId={courseId} /> : null}
        {tab === 'grading' ? <GradingQueue courseId={courseId} /> : null}
        {tab === 'stats' ? <StatsPanel courseId={courseId} /> : null}
      </div>
    </section>
  );
}

function StatsPanel({ courseId }: { courseId: string }) {
  const t = useTranslations('Assessment');
  const errorMessage = useErrorMessage();
  const [stats, setStats] = useState<CourseStats | null>(null);
  const [certificate, setCertificate] = useState<{ enabled: boolean; issued: number } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      apiRequest<CourseStats>('GET', `/authoring/courses/${courseId}/stats`),
      apiRequest<{ enabled: boolean; issued: number }>(
        'GET',
        `/authoring/courses/${courseId}/certificate`,
      ),
    ]).then(([s, c]) => {
      if (!alive) return;
      if (s.ok) setStats(s.data);
      else setError(s.error);
      if (c.ok) setCertificate(c.data);
    });
    return () => {
      alive = false;
    };
  }, [courseId]);

  if (!stats)
    return error ? (
      <Alert tone="error">{errorMessage(error)}</Alert>
    ) : (
      <p role="status">{t('loading')}</p>
    );
  const tiles = [
    ['statEnrolled', stats.enrollments.active + stats.enrollments.completed],
    ['statCompleted', stats.enrollments.completed],
    [
      'statCompletion',
      stats.enrollments.completionPercent === null
        ? '—'
        : `${stats.enrollments.completionPercent} %`,
    ],
    ['statCertificates', stats.certificatesIssued],
  ] as const;

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([key, value]) => (
          <div key={key} className="rounded-lg border border-border bg-surface p-3">
            <dt className="text-xs text-muted">{t(key)}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {certificate ? (
        <div className="space-y-1 rounded-lg border border-border bg-surface p-4">
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={certificate.enabled}
              onChange={async (e) => {
                const r = await apiRequest<{ enabled: boolean; issued: number }>(
                  'PUT',
                  `/authoring/courses/${courseId}/certificate`,
                  {
                    enabled: e.target.checked,
                  },
                );
                if (!r.ok) return setError(r.error);
                setCertificate(r.data);
              }}
            />
            {t('certificateEnabled')}
          </label>
          <p className="text-sm text-muted">{t('certificateRules')}</p>
        </div>
      ) : null}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {stats.quizzes.map((q) => (
        <section key={q.id} aria-labelledby={`stat-${q.id}`} className="space-y-2">
          <h3 id={`stat-${q.id}`} className="font-semibold">
            {q.title}
          </h3>
          <p className="text-sm text-muted">
            {t('quizStatsLine', {
              attempts: q.attempts,
              learners: q.learners,
              passed: q.passedLearners,
              average: q.averagePercent ?? 0,
            })}
          </p>
          {q.questions.length > 0 ? (
            <table className="w-full text-sm">
              <caption className="sr-only">{t('successByQuestion', { quiz: q.title })}</caption>
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="py-1 text-start">
                    {t('question')}
                  </th>
                  <th scope="col" className="py-1 text-end">
                    {t('answers')}
                  </th>
                  <th scope="col" className="py-1 text-end">
                    {t('successRate')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {q.questions.map((row) => (
                  <tr key={row.questionId} className="border-b border-border">
                    <td className="py-1">{row.prompt}</td>
                    <td className="py-1 text-end">{row.answers}</td>
                    <td className="py-1 text-end">{row.successPercent} %</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted">{t('noAttemptYet')}</p>
          )}
        </section>
      ))}
      {stats.assignments.length > 0 ? (
        <section aria-labelledby="stat-assignments" className="space-y-2">
          <h3 id="stat-assignments" className="font-semibold">
            {t('assignments')}
          </h3>
          <ul className="space-y-1 text-sm">
            {stats.assignments.map((a) => (
              <li key={a.id}>
                {a.title} :{' '}
                {t('assignmentStatsLine', {
                  learners: a.learners,
                  toReview: a.toReview,
                  accepted: a.accepted,
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
