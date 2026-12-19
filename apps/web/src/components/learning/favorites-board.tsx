'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import { apiRequest, type ApiError } from '@/lib/client-api';
import type { Bookmarks } from '@/lib/learning';

/** Favoris rangés en collections (FR-LRN-4) : créer, renommer, supprimer une collection, ranger un favori. */
export function FavoritesBoard() {
  const t = useTranslations('Learning');
  const errorMessage = useErrorMessage();
  const nameId = useId();
  const [data, setData] = useState<Bookmarks | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void apiRequest<Bookmarks>('GET', '/learning/bookmarks').then((result) => {
      if (cancelled) return;
      if (result.ok) setData(result.data);
      else setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);
  const load = () => setVersion((v) => v + 1);

  const run = async (call: () => Promise<{ ok: true } | { ok: false; error: ApiError }>) => {
    const result = await call();
    if (!result.ok) return setError(result.error);
    setError(null);
    load();
  };

  if (!data) return <p className="text-muted">{t('loading')}</p>;
  const groups = [
    { id: null as string | null, name: t('unsorted') },
    ...data.collections.map((c): { id: string | null; name: string } => ({
      id: c.id,
      name: c.name,
    })),
  ];

  return (
    <div className="space-y-8">
      <form
        method="post"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          void run(() => apiRequest('POST', '/learning/collections', { name: name.trim() })).then(
            () => setName(''),
          );
        }}
      >
        <div>
          <label htmlFor={nameId} className="block text-sm font-medium">
            {t('newCollection')}
          </label>
          <input
            id={nameId}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 rounded-md border border-border bg-bg px-3 py-2"
          />
        </div>
        <Button type="submit" disabled={!name.trim()}>
          {t('create')}
        </Button>
      </form>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {data.items.length === 0 ? <p className="text-muted">{t('noFavorites')}</p> : null}
      {groups.map((group) => {
        const items = data.items.filter((b) => b.collectionId === group.id);
        if (group.id === null && items.length === 0) return null;
        return (
          <section key={group.id ?? 'none'} aria-label={group.name} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{group.name}</h2>
              {group.id ? (
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const next = window.prompt(t('renameCollection'), group.name)?.trim();
                      if (next && next !== group.name)
                        void run(() =>
                          apiRequest('PATCH', `/learning/collections/${group.id}`, { name: next }),
                        );
                    }}
                  >
                    {t('rename')}
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      if (window.confirm(t('confirmDeleteCollection', { name: group.name })))
                        void run(() => apiRequest('DELETE', `/learning/collections/${group.id}`));
                    }}
                  >
                    {t('delete')}
                  </Button>
                </div>
              ) : null}
            </div>
            {items.length === 0 ? (
              <p className="text-sm text-muted">{t('emptyCollection')}</p>
            ) : null}
            <ul className="space-y-2">
              {items.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-3"
                >
                  {b.available && b.course ? (
                    <Link
                      href={
                        b.lesson
                          ? `/catalog/${b.course.slug}/${b.lesson.slug}`
                          : `/catalog/${b.course.slug}`
                      }
                      className="text-primary underline"
                    >
                      {b.lesson ? `${b.course.title} — ${b.lesson.title}` : b.course.title}
                    </Link>
                  ) : (
                    <span className="text-muted">{t('unavailable')}</span>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`move-${b.id}`}>
                      {t('moveTo')}
                    </label>
                    <select
                      id={`move-${b.id}`}
                      value={b.collectionId ?? ''}
                      onChange={(e) =>
                        void run(() =>
                          apiRequest('PATCH', `/learning/bookmarks/${b.id}`, {
                            collectionId: e.target.value || null,
                          }),
                        )
                      }
                      className="min-h-10 rounded-md border border-border bg-bg px-2 text-sm"
                    >
                      <option value="">{t('unsorted')}</option>
                      {data.collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void run(() => apiRequest('DELETE', `/learning/bookmarks/${b.id}`))
                      }
                    >
                      {t('remove')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
