'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { Link } from '@/i18n/navigation';
import { apiRequest, type ApiError } from '@/lib/client-api';
import type { NoteItem } from '@/lib/learning';
import { formatClock } from '@/lib/media';

/** Toutes les notes privées de l'utilisateur (FR-LRN-3) : recherche, modification, suppression, export. */
export function NotesLibrary() {
  const t = useTranslations('Learning');
  const errorMessage = useErrorMessage();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState<NoteItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async (q: string) => {
    const params = new URLSearchParams({ limit: '200' });
    if (q.trim().length > 0) params.set('q', q.trim());
    const result = await apiRequest<{ items: NoteItem[]; total: number }>(
      'GET',
      `/learning/notes?${params.toString()}`,
    );
    if (!result.ok) return setError(result.error);
    setNotes(result.data.items);
    setTotal(result.data.total);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(query), 250);
    return () => window.clearTimeout(timer);
  }, [query, load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <label htmlFor={searchId} className="block text-sm font-medium">
            {t('searchNotes')}
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
            className="mt-1 w-72 max-w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </div>
        <div className="flex gap-3 text-sm">
          <a
            href="/api/v1/learning/notes/export?format=markdown"
            className="text-primary underline"
            download
          >
            {t('exportMarkdown')}
          </a>
          <a
            href="/api/v1/learning/notes/export?format=json"
            className="text-primary underline"
            download
          >
            {t('exportJson')}
          </a>
        </div>
      </div>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      <p role="status" className="text-sm text-muted">
        {notes === null ? t('loading') : t('notesCount', { count: total })}
      </p>
      {notes && notes.length > 0 ? (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id} className="space-y-2 rounded-lg border border-border bg-surface p-4">
              <p className="flex flex-wrap gap-2 text-sm text-muted">
                {note.course ? (
                  note.lesson ? (
                    <Link
                      href={`/catalog/${note.course.slug}/${note.lesson.slug}${note.blockId ? `#block-${note.blockId}` : ''}`}
                      className="text-primary underline"
                    >
                      {note.course.title} — {note.lesson.title}
                    </Link>
                  ) : (
                    <Link href={`/catalog/${note.course.slug}`} className="text-primary underline">
                      {note.course.title}
                    </Link>
                  )
                ) : (
                  <span>{t('unavailable')}</span>
                )}
                {note.videoSeconds !== null ? (
                  <span dir="ltr" className="font-mono">
                    {formatClock(note.videoSeconds)}
                  </span>
                ) : null}
              </p>
              {editing?.id === note.id ? (
                <form
                  method="post"
                  className="space-y-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const body = editing.body.trim();
                    const result = await apiRequest('PATCH', `/learning/notes/${note.id}`, {
                      body,
                    });
                    if (!result.ok) return setError(result.error);
                    setNotes((list) =>
                      (list ?? []).map((n) => (n.id === note.id ? { ...n, body } : n)),
                    );
                    setEditing(null);
                  }}
                >
                  <label htmlFor={`edit-${note.id}`} className="sr-only">
                    {t('editNote')}
                  </label>
                  <textarea
                    id={`edit-${note.id}`}
                    rows={4}
                    maxLength={5000}
                    value={editing.body}
                    onChange={(e) => setEditing({ id: note.id, body: e.target.value })}
                    className="block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <Button type="submit" disabled={!editing.body.trim()}>
                      {t('save')}
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                      {t('cancel')}
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="whitespace-pre-wrap">{note.body}</p>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setEditing({ id: note.id, body: note.body })}
                    >
                      {t('edit')}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={async () => {
                        if (!window.confirm(t('confirmDeleteNote'))) return;
                        const result = await apiRequest('DELETE', `/learning/notes/${note.id}`);
                        if (!result.ok) return setError(result.error);
                        setNotes((list) => (list ?? []).filter((n) => n.id !== note.id));
                        setTotal((n) => n - 1);
                      }}
                    >
                      {t('delete')}
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
