'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link, useRouter } from '@/i18n/navigation';
import { apiRequest, type ApiError } from '@/lib/client-api';
import type { CourseProgress } from '@/lib/learning';

/** Inscription et progression d'un cours (FR-LRN-1) ; l'accès des cours fermés est accordé par l'équipe. */
export function EnrollPanel({
  courseSlug,
  canEnroll,
  canRead,
  progress,
  firstLessonSlug,
  startLabel,
}: {
  courseSlug: string;
  canEnroll: boolean;
  canRead: boolean;
  progress: CourseProgress | null;
  firstLessonSlug: string | null;
  /** Libellé du lien vers la première leçon (lecture possible sans inscription pour un cours ouvert). */
  startLabel: string;
}) {
  const t = useTranslations('Learning');
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const enrolled = progress?.enrolled === true;

  const act = async (method: 'POST' | 'DELETE') => {
    setBusy(true);
    const result =
      method === 'POST'
        ? await apiRequest('POST', '/learning/enrollments', { courseSlug })
        : await apiRequest('DELETE', `/learning/enrollments/${courseSlug}`);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setError(null);
    router.refresh();
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
      {enrolled && progress ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">
              {progress.status === 'COMPLETED' ? t('courseCompleted') : t('enrolled')}
            </span>
            <span>{t('percentDone', { percent: progress.percent })}</span>
          </div>
          <progress
            value={progress.percent}
            max={100}
            className="h-2 w-full"
            aria-label={t('courseProgress')}
          />
          <div className="flex flex-wrap gap-3">
            {progress.resume ? (
              <Link
                href={`/catalog/${courseSlug}/${progress.resume.slug}`}
                className="inline-flex min-h-10 items-center rounded-md bg-button px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-button-hover"
              >
                {t('resumeLesson', { title: progress.resume.title })}
              </Link>
            ) : null}
            <Button
              variant="secondary"
              busy={busy}
              onClick={() => {
                if (window.confirm(t('confirmWithdraw'))) void act('DELETE');
              }}
            >
              {t('withdraw')}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {canEnroll ? (
            <Button busy={busy} onClick={() => void act('POST')}>
              {t('enroll')}
            </Button>
          ) : null}
          {canRead && firstLessonSlug ? (
            <Link
              href={`/catalog/${courseSlug}/${firstLessonSlug}`}
              className="inline-flex min-h-10 items-center rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-bg"
            >
              {startLabel}
            </Link>
          ) : null}
          {canEnroll ? <p className="text-sm text-muted">{t('enrollHint')}</p> : null}
          {!canRead ? <p className="text-sm">{t('invitationOnly')}</p> : null}
        </div>
      )}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
    </div>
  );
}
