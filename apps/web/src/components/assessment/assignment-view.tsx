'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { isGithubRepoUrl } from '@itcamp/content';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import type { LearnerAssignment, SubmissionReview, SubmissionView } from '@/lib/assessment';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { type MediaItem, uploadSubmissionFile } from '@/lib/media';

/** Exercice ou projet : consignes, grille, dépôt (lien GitHub et/ou PDF analysé) et historique des corrections. */
export function AssignmentPanel({ initial }: { initial: LearnerAssignment }) {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  const errorMessage = useErrorMessage();
  const fileId = useId();
  const commentId = useId();
  const [assignment, setAssignment] = useState(initial);
  const [githubUrl, setGithubUrl] = useState('');
  const [comment, setComment] = useState('');
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // Le fichier est analysé (antivirus, type réel) en arrière-plan : on suit son statut.
  const mediaId = media?.id;
  const analyzing =
    media?.status === 'PENDING' || media?.status === 'ANALYZING' || media?.status === 'PROCESSING';
  useEffect(() => {
    if (!mediaId || !analyzing) return;
    const timer = window.setInterval(() => {
      void apiRequest<MediaItem>('GET', `/media/${mediaId}`).then((r) => {
        if (r.ok) setMedia(r.data);
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [mediaId, analyzing]);

  const accepted = assignment.submissions.some((s) => s.status === 'ACCEPTED');
  const maxTotal = assignment.rubric.reduce((sum, c) => sum + c.maxPoints, 0);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setProgress(0);
    const result = await uploadSubmissionFile(assignment.id, file, setProgress);
    setProgress(null);
    if (!result.ok) return setError(result.error);
    setMedia(result.media);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setDone(false);
    const url = githubUrl.trim();
    if (url && !isGithubRepoUrl(url)) return setLinkInvalid(true);
    setLinkInvalid(false);
    setBusy(true);
    const result = await apiRequest<SubmissionView>(
      'POST',
      `/learning/assignments/${assignment.id}/submissions`,
      {
        ...(url ? { githubUrl: url } : {}),
        ...(media ? { mediaId: media.id } : {}),
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      },
    );
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setAssignment((a) => ({ ...a, submissions: [result.data, ...a.submissions] }));
    setGithubUrl('');
    setComment('');
    setMedia(null);
    setDone(true);
  };

  return (
    <div className="space-y-8">
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
        <div className="flex gap-1">
          <dt>{t('kindLabel')} :</dt>
          <dd>{t(`kind.${assignment.kind}`)}</dd>
        </div>
        {assignment.dueAt ? (
          <div className="flex gap-1">
            <dt>{t('dueAt')} :</dt>
            <dd>
              {format.dateTime(new Date(assignment.dueAt), {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </dd>
          </div>
        ) : null}
        <div className="flex gap-1">
          <dt>{t('passThreshold')} :</dt>
          <dd>{assignment.passPercent} %</dd>
        </div>
      </dl>
      <section aria-labelledby="instructions" className="space-y-2">
        <h2 id="instructions" className="text-xl font-semibold">
          {t('instructions')}
        </h2>
        <p className="whitespace-pre-line">{assignment.instructions}</p>
      </section>
      <section aria-labelledby="rubric" className="space-y-2">
        <h2 id="rubric" className="text-xl font-semibold">
          {t('rubric')}
        </h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-start">
              <th scope="col" className="py-2 text-start">
                {t('criterion')}
              </th>
              <th scope="col" className="py-2 text-end">
                {t('points')}
              </th>
            </tr>
          </thead>
          <tbody>
            {assignment.rubric.map((c) => (
              <tr key={c.id} className="border-b border-border">
                <td className="py-2">
                  <span className="font-medium">{c.title}</span>
                  {c.description ? <span className="block text-muted">{c.description}</span> : null}
                </td>
                <td className="py-2 text-end">{c.maxPoints}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="submit" className="space-y-3">
        <h2 id="submit" className="text-xl font-semibold">
          {t('submitWork')}
        </h2>
        {accepted ? (
          <Alert tone="success">{t('workAccepted')}</Alert>
        ) : (
          <form
            method="post"
            onSubmit={(e) => void submit(e)}
            className="space-y-4 rounded-lg border border-border bg-surface p-4"
          >
            {assignment.allowLink ? (
              <Field
                label={t('githubLink')}
                hint={t('githubHint')}
                type="url"
                dir="ltr"
                maxLength={300}
                value={githubUrl}
                aria-invalid={linkInvalid || undefined}
                onChange={(e) => setGithubUrl(e.target.value)}
              />
            ) : null}
            {linkInvalid ? <Alert tone="error">{t('githubInvalid')}</Alert> : null}
            {assignment.allowFile ? (
              <div>
                <label htmlFor={fileId} className="block text-sm font-medium">
                  {t('pdfFile')}
                </label>
                <input
                  id={fileId}
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => void onFile(e.target.files?.[0])}
                  className="mt-1 block text-sm"
                />
                <p className="mt-1 text-sm text-muted" aria-live="polite">
                  {progress !== null
                    ? t('uploading', { percent: Math.round(progress * 100) })
                    : media
                      ? t(`fileStatus.${media.status}`, { name: media.originalName })
                      : t('pdfHint')}
                </p>
              </div>
            ) : null}
            <div>
              <label htmlFor={commentId} className="block text-sm font-medium">
                {t('comment')}
              </label>
              <textarea
                id={commentId}
                rows={3}
                maxLength={2000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2"
              />
            </div>
            {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
            {done ? <Alert tone="success">{t('submitted')}</Alert> : null}
            <Button
              type="submit"
              busy={busy}
              disabled={analyzing || (!githubUrl.trim() && media?.status !== 'AVAILABLE')}
            >
              {t('send')}
            </Button>
          </form>
        )}
      </section>

      <section aria-labelledby="submissions" className="space-y-3">
        <h2 id="submissions" className="text-xl font-semibold">
          {t('mySubmissions')}
        </h2>
        {assignment.submissions.length === 0 ? (
          <p className="text-muted">{t('noSubmission')}</p>
        ) : (
          <ul className="space-y-3">
            {assignment.submissions.map((s) => (
              <li key={s.id} className="space-y-2 rounded-lg border border-border bg-surface p-4">
                <p className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">
                    {t('submissionN', { n: s.number })} ·{' '}
                    {format.dateTime(new Date(s.submittedAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                  <span>{t(`submissionStatus.${s.status}`)}</span>
                </p>
                <SubmissionContent submission={s} />
                <ReviewList reviews={s.reviews} maxTotal={maxTotal} rubric={assignment.rubric} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function SubmissionContent({ submission }: { submission: SubmissionView }) {
  const t = useTranslations('Assessment');
  const [error, setError] = useState<ApiError | null>(null);
  const errorMessage = useErrorMessage();
  return (
    <div className="space-y-1 text-sm">
      {submission.githubUrl ? (
        <p>
          <a
            href={submission.githubUrl}
            rel="noopener noreferrer nofollow"
            target="_blank"
            className="text-primary underline"
            dir="ltr"
          >
            {submission.githubUrl}
          </a>
        </p>
      ) : null}
      {submission.file ? (
        <p>
          <button
            type="button"
            className="text-primary underline"
            onClick={async () => {
              const r = await apiRequest<{ url: string }>(
                'GET',
                `/learning/submissions/${submission.id}/file`,
              );
              if (!r.ok) return setError(r.error);
              window.location.assign(r.data.url);
            }}
          >
            {t('downloadFile', { name: submission.file.name })}
          </button>
        </p>
      ) : null}
      {submission.comment ? (
        <p className="whitespace-pre-line text-muted">{submission.comment}</p>
      ) : null}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
    </div>
  );
}

export function ReviewList({
  reviews,
  rubric,
  maxTotal,
}: {
  reviews: SubmissionReview[];
  rubric: { id: string; title: string; maxPoints: number }[];
  maxTotal: number;
}) {
  const t = useTranslations('Assessment');
  const format = useFormatter();
  if (reviews.length === 0) return null;
  return (
    <ol className="space-y-2 border-s-2 border-border ps-3">
      {reviews.map((r) => (
        <li key={r.id} className="space-y-1 text-sm">
          <p className="font-medium">
            {t(`decision.${r.decision}`)} · {r.total} / {r.maxTotal || maxTotal} ·{' '}
            {format.dateTime(new Date(r.createdAt), { dateStyle: 'medium' })}
            {r.reviewer ? ` · ${r.reviewer}` : ''}
          </p>
          <ul className="flex flex-wrap gap-2 text-muted">
            {rubric.map((c) => (
              <li key={c.id}>
                {c.title} : {r.scores[c.id] ?? 0} / {c.maxPoints}
              </li>
            ))}
          </ul>
          <p className="whitespace-pre-line">{r.feedback}</p>
        </li>
      ))}
    </ol>
  );
}
