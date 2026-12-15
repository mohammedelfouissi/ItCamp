'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { apiRequest, readCsrfToken, type ApiError } from '@/lib/client-api';
import type { CourseProgress, LessonProgressEntry } from '@/lib/learning';
import { LessonContext } from './lesson-context';

const SAVE_EVERY_MS = 15_000;

/**
 * Suivi d'une leçon (FR-LRN-2) pour un apprenant inscrit : part lue (défilement maximal atteint), position vidéo,
 * leçon terminée. Envois regroupés (au plus toutes les 15 s, et à la sortie de page), jamais pour un non-inscrit.
 */
export function LessonTracker({
  courseSlug,
  lessonSlug,
  enrolled,
  initial,
  children,
  footer,
}: {
  courseSlug: string;
  lessonSlug: string;
  enrolled: boolean;
  initial: LessonProgressEntry | null;
  /** Contenu mesuré pour la part lue. */
  children: React.ReactNode;
  /** Rendu après le contenu, dans le même contexte (notes), sans compter dans la part lue. */
  footer?: React.ReactNode;
}) {
  const t = useTranslations('Learning');
  const errorMessage = useErrorMessage();
  const articleRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ readPercent?: number; videoSeconds?: number }>({});
  const maxRead = useRef(initial?.readPercent ?? 0);
  const players = useRef(new Set<() => number>());
  const [completed, setCompleted] = useState(initial?.status === 'COMPLETED');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const url = `/learning/courses/${courseSlug}/lessons/${lessonSlug}/progress`;

  const flush = useCallback(
    (onExit = false) => {
      if (!enrolled) return;
      const body = pending.current;
      if (body.readPercent === undefined && body.videoSeconds === undefined) return;
      pending.current = {};
      if (onExit) {
        // Sortie de page : requête maintenue par le navigateur après le déchargement.
        void fetch(`/api/v1${url}`, {
          method: 'PUT',
          keepalive: true,
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-csrf-token': readCsrfToken() ?? '' },
          body: JSON.stringify(body),
        }).catch(() => undefined);
      } else {
        void apiRequest('PUT', url, body);
      }
    },
    [enrolled, url],
  );

  useEffect(() => {
    if (!enrolled) return;
    const onScroll = () => {
      const el = articleRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const seen = window.innerHeight - rect.top;
      const percent = Math.max(
        0,
        Math.min(100, Math.round((seen / Math.max(rect.height, 1)) * 100)),
      );
      if (percent > maxRead.current) {
        maxRead.current = percent;
        pending.current.readPercent = percent;
      }
    };
    onScroll();
    const timer = window.setInterval(() => flush(), SAVE_EVERY_MS);
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush(true);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onHide);
      window.clearInterval(timer);
      flush(true);
    };
  }, [enrolled, flush]);

  const context = useMemo(
    () => ({
      enrolled,
      resumeVideoSeconds: initial?.videoSeconds ?? 0,
      reportVideo: (seconds: number) => {
        pending.current.videoSeconds = Math.max(0, Math.floor(seconds));
      },
      registerPlayer: (getTime: () => number) => {
        players.current.add(getTime);
        return () => players.current.delete(getTime);
      },
      currentVideoTime: () => {
        const [first] = players.current;
        return first ? first() : null;
      },
    }),
    [enrolled, initial?.videoSeconds],
  );

  const toggle = async () => {
    setBusy(true);
    const next = !completed;
    const result = await apiRequest<CourseProgress>('PUT', url, {
      completed: next,
      ...(next ? { readPercent: Math.max(maxRead.current, 0) } : {}),
    });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setError(null);
    setCompleted(next);
  };

  return (
    <LessonContext.Provider value={context}>
      <div ref={articleRef}>{children}</div>
      {enrolled ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-4">
          <Button
            variant={completed ? 'secondary' : 'primary'}
            busy={busy}
            onClick={() => void toggle()}
          >
            {completed ? t('markIncomplete') : t('markComplete')}
          </Button>
          <p role="status" className="text-sm text-muted">
            {completed ? t('lessonCompleted') : t('lessonInProgress')}
          </p>
          {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
        </div>
      ) : null}
      {footer}
    </LessonContext.Provider>
  );
}
