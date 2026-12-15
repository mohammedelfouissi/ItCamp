'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/client-api';
import type { Bookmarks } from '@/lib/learning';

/** Ajout ou retrait d'un cours ou d'une leçon des favoris (FR-LRN-4). */
export function BookmarkButton({
  courseSlug,
  lessonSlug,
}: {
  courseSlug: string;
  lessonSlug?: string;
}) {
  const t = useTranslations('Learning');
  const [id, setId] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState('');

  useEffect(() => {
    let cancelled = false;
    void apiRequest<Bookmarks>('GET', '/learning/bookmarks').then((r) => {
      if (cancelled || !r.ok) return;
      const found = r.data.items.find(
        (b) => b.course?.slug === courseSlug && (b.lesson?.slug ?? undefined) === lessonSlug,
      );
      setId(found?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [courseSlug, lessonSlug]);

  if (id === undefined) return null;
  const saved = id !== null;
  return (
    <>
      <button
        type="button"
        aria-pressed={saved}
        disabled={busy}
        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm hover:bg-bg"
        onClick={async () => {
          setBusy(true);
          if (saved) {
            const r = await apiRequest('DELETE', `/learning/bookmarks/${id}`);
            if (r.ok) {
              setId(null);
              setAnnounce(t('bookmarkRemoved'));
            }
          } else {
            const r = await apiRequest<{ id: string }>('POST', '/learning/bookmarks', {
              courseSlug,
              ...(lessonSlug ? { lessonSlug } : {}),
            });
            if (r.ok) {
              setId(r.data.id);
              setAnnounce(t('bookmarkAdded'));
            }
          }
          setBusy(false);
        }}
      >
        <span aria-hidden="true">{saved ? '★' : '☆'}</span>
        {saved ? t('bookmarked') : t('bookmark')}
      </button>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </>
  );
}
