'use client';

import { isCertificateName } from '@itcamp/content';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import type { CourseActivities as Activities, MyCertificate } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';

/** Activités d'un cours pour l'apprenant inscrit : quiz, exercices et projets, deck de révision, certificat. */
export function CourseActivities({
  courseSlug,
  courseTitle,
}: {
  courseSlug: string;
  courseTitle: string;
}) {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const [data, setData] = useState<Activities | null>(null);
  const [holderName, setHolderName] = useState('');
  const [nameInvalid, setNameInvalid] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [deckCreated, setDeckCreated] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void apiRequest<Activities>('GET', `/learning/courses/${courseSlug}/activities`).then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [courseSlug, version]);

  if (!data?.enrolled) return error ? <Alert tone="error">{errorMessage(error)}</Alert> : null;
  const cert = data.certificate;

  return (
    <section aria-labelledby="activities" className="space-y-6">
      <h2 id="activities" className="text-xl font-semibold">
        {t('activities')}
      </h2>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}

      {data.quizzes.length > 0 ? (
        <div className="space-y-2">
          <h3 className="font-semibold">{t('quizzes')}</h3>
          <ul className="space-y-2">
            {data.quizzes.map((q) => (
              <li
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3"
              >
                <span>
                  <Link href={`/quiz/${q.id}`} className="font-medium text-primary underline">
                    {q.title}
                  </Link>
                  {q.requiredForCertificate ? (
                    <span className="ms-2 rounded-full border border-border px-2 py-0.5 text-xs">
                      {t('required')}
                    </span>
                  ) : null}
                </span>
                <span className="text-sm text-muted">
                  {q.passed
                    ? t('passedBest', { percent: q.bestPercent ?? 0 })
                    : q.pendingReview
                      ? t('status.PENDING_REVIEW')
                      : q.inProgress
                        ? t('status.IN_PROGRESS')
                        : q.attemptsUsed > 0
                          ? t('bestScore', { percent: q.bestPercent ?? 0 })
                          : t('questionCount', { count: q.questionCount })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.assignments.length > 0 ? (
        <div className="space-y-2">
          <h3 className="font-semibold">{t('assignments')}</h3>
          <ul className="space-y-2">
            {data.assignments.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3"
              >
                <span>
                  <Link
                    href={`/assignments/${a.id}`}
                    className="font-medium text-primary underline"
                  >
                    {a.title}
                  </Link>
                  <span className="ms-2 text-xs text-muted">{t(`kind.${a.kind}`)}</span>
                </span>
                <span className="text-sm text-muted">
                  {a.status
                    ? t(`submissionStatus.${a.status}`)
                    : a.dueAt
                      ? t('dueOn', {
                          date: format.dateTime(new Date(a.dueAt), { dateStyle: 'medium' }),
                        })
                      : t('notSubmitted')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={async () => {
            const r = await apiRequest('POST', '/learning/decks', {
              name: courseTitle.slice(0, 80),
              courseSlug,
            });
            if (!r.ok && r.error.code !== 'name_taken') return setError(r.error);
            setDeckCreated(true);
          }}
        >
          {t('createCourseDeck')}
        </Button>
        {deckCreated ? (
          <p role="status" className="text-sm">
            <Link href="/flashcards" className="text-primary underline">
              {t('deckReady')}
            </Link>
          </p>
        ) : null}
      </div>

      {cert ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface p-4">
          <h3 className="font-semibold">{t('certificate')}</h3>
          <p className="text-xs text-muted">{t('notAccredited')}</p>
          {cert.code ? (
            <p className="flex flex-wrap gap-4 text-sm">
              {cert.revoked ? (
                <span className="text-error-text">{t('certificateRevoked')}</span>
              ) : null}
              <a
                href={`/api/v1/learning/certificates/${cert.code}/pdf`}
                className="text-primary underline"
                download
              >
                {t('downloadPdf')}
              </a>
              <Link href={`/verify/${cert.code}`} className="text-primary underline">
                {t('verifyLink')}
              </Link>
            </p>
          ) : cert.eligible ? (
            <form
              method="post"
              className="flex flex-wrap items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                const name = holderName.trim().replace(/\s+/g, ' ');
                if (!isCertificateName(name)) return setNameInvalid(true);
                setNameInvalid(false);
                const r = await apiRequest<MyCertificate>('POST', '/learning/certificates', {
                  courseSlug,
                  holderName: name,
                });
                if (!r.ok) return setError(r.error);
                setVersion((v) => v + 1);
              }}
            >
              <Field
                label={t('holderName')}
                hint={t('holderNameHint')}
                value={holderName}
                required
                minLength={2}
                maxLength={120}
                aria-invalid={nameInvalid || undefined}
                onChange={(e) => setHolderName(e.target.value)}
              />
              <Button type="submit">{t('getCertificate')}</Button>
              {nameInvalid ? <Alert tone="error">{t('holderNameInvalid')}</Alert> : null}
            </form>
          ) : (
            <ul className="list-disc space-y-1 ps-6 text-sm">
              {!cert.courseCompleted ? <li>{t('conditionComplete')}</li> : null}
              {cert.missingQuizzes.map((q) => (
                <li key={q.id}>
                  {t('conditionQuiz')}{' '}
                  <Link href={`/quiz/${q.id}`} className="text-primary underline">
                    {q.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
