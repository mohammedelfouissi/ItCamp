'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';
import type { NoteItem } from '@/lib/learning';
import { formatClock } from '@/lib/media';
import { useLessonContext } from './lesson-context';

const TEXTAREA = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm';

/**
 * Notes privées d'une leçon (FR-LRN-3) : rattachées à la leçon, éventuellement à une section (titre) et à
 * l'instant vidéo courant. Visibles de leur seul auteur.
 */
export function NotesPanel({
  courseSlug,
  lessonSlug,
  sections,
}: {
  courseSlug: string;
  lessonSlug: string;
  sections: { id: string; title: string }[];
}) {
  const t = useTranslations('Learning');
  const errorMessage = useErrorMessage();
  const lesson = useLessonContext();
  const bodyId = useId();
  const sectionId = useId();
  const [notes, setNotes] = useState<NoteItem[] | null>(null);
  const [body, setBody] = useState('');
  const [section, setSection] = useState('');
  const [atVideo, setAtVideo] = useState(false);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ items: NoteItem[] }>(
      'GET',
      `/learning/notes?course=${courseSlug}&lesson=${lessonSlug}&limit=200`,
    ).then((r) => {
      if (!cancelled) setNotes(r.ok ? r.data.items : []);
    });
    return () => {
      cancelled = true;
    };
  }, [courseSlug, lessonSlug]);

  const sectionTitle = (id: string | null) => sections.find((s) => s.id === id)?.title;
  const jump = (seconds: number) => {
    const video = document.querySelector('video');
    if (video) {
      video.currentTime = seconds;
      video.focus();
    }
  };

  return (
    <section
      aria-labelledby={`${bodyId}-title`}
      className="space-y-4 rounded-lg border border-border bg-surface p-4"
    >
      <h2 id={`${bodyId}-title`} className="text-lg font-semibold">
        {t('notesTitle')}
      </h2>
      <p className="text-xs text-muted">{t('notesPrivate')}</p>
      <form
        method="post"
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!body.trim()) return;
          setBusy(true);
          const time = atVideo ? lesson?.currentVideoTime() : null;
          const result = await apiRequest<NoteItem>('POST', '/learning/notes', {
            courseSlug,
            lessonSlug,
            body: body.trim(),
            ...(section ? { blockId: section } : {}),
            ...(time !== null && time !== undefined ? { videoSeconds: Math.floor(time) } : {}),
          });
          setBusy(false);
          if (!result.ok) return setError(result.error);
          setError(null);
          setNotes((list) => [result.data, ...(list ?? [])]);
          setBody('');
        }}
      >
        <div>
          <label htmlFor={bodyId} className="text-sm font-medium">
            {t('newNote')}
          </label>
          <textarea
            id={bodyId}
            rows={3}
            maxLength={5000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className={TEXTAREA}
          />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          {sections.length > 0 ? (
            <div>
              <label htmlFor={sectionId} className="block text-sm font-medium">
                {t('section')}
              </label>
              <select
                id={sectionId}
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="mt-1 rounded-md border border-border bg-bg px-2 py-2 text-sm"
              >
                <option value="">{t('wholeLesson')}</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {lesson?.currentVideoTime() !== null ? (
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-6"
                checked={atVideo}
                onChange={(e) => setAtVideo(e.target.checked)}
              />
              {t('atVideoTime')}
            </label>
          ) : null}
          <Button type="submit" busy={busy} disabled={!body.trim()}>
            {t('addNote')}
          </Button>
        </div>
        {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      </form>
      {notes === null ? (
        <p className="text-sm text-muted">{t('loading')}</p>
      ) : notes.length === 0 ? (
        <p className="text-sm text-muted">{t('noNotes')}</p>
      ) : (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id} className="space-y-2 rounded-md border border-border p-3">
              <p className="flex flex-wrap gap-2 text-xs text-muted">
                {note.videoSeconds !== null ? (
                  <button
                    type="button"
                    className="font-mono underline"
                    dir="ltr"
                    onClick={() => jump(note.videoSeconds ?? 0)}
                    aria-label={t('jumpTo', { time: formatClock(note.videoSeconds) })}
                  >
                    {formatClock(note.videoSeconds)}
                  </button>
                ) : null}
                {note.blockId && sectionTitle(note.blockId) ? (
                  <a href={`#block-${note.blockId}`} className="underline">
                    {sectionTitle(note.blockId)}
                  </a>
                ) : null}
              </p>
              {editing?.id === note.id ? (
                <form
                  method="post"
                  className="space-y-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const result = await apiRequest<NoteItem>(
                      'PATCH',
                      `/learning/notes/${note.id}`,
                      {
                        body: editing.body.trim(),
                      },
                    );
                    if (!result.ok) return setError(result.error);
                    setNotes((list) =>
                      (list ?? []).map((n) =>
                        n.id === note.id ? { ...n, body: editing.body.trim() } : n,
                      ),
                    );
                    setEditing(null);
                  }}
                >
                  <label className="sr-only" htmlFor={`edit-${note.id}`}>
                    {t('editNote')}
                  </label>
                  <textarea
                    id={`edit-${note.id}`}
                    rows={3}
                    maxLength={5000}
                    value={editing.body}
                    onChange={(e) => setEditing({ id: note.id, body: e.target.value })}
                    className={TEXTAREA}
                  />
                  <div className="flex gap-2">
                    <Button type="submit">{t('save')}</Button>
                    <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                      {t('cancel')}
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="whitespace-pre-wrap text-sm">{note.body}</p>
              )}
              {editing?.id !== note.id ? (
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
                    }}
                  >
                    {t('delete')}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
