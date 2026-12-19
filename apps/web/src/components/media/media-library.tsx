'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';
import {
  ACCEPT,
  IN_PROGRESS,
  formatBytes,
  formatClock,
  parseClock,
  uploadMedia,
  type MediaDetail,
  type MediaItem,
} from '@/lib/media';
import { MediaFile, MediaImage } from './media-blocks';
import { VideoPlayer } from './video-player';

const SUBTITLE_LANGS = ['fr', 'en', 'ar'] as const;
const STATUS_STYLE: Record<string, string> = {
  AVAILABLE: 'border-success text-success-text',
  FAILED: 'border-error text-error-text',
  QUARANTINED: 'border-error text-error-text',
};

function Status({ item }: { item: MediaItem }) {
  const t = useTranslations('Media');
  return (
    <span
      className={`inline-block rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[item.status] ?? 'border-border'}`}
    >
      {t(`status.${item.status}`)}
    </span>
  );
}

function UploadForm({ onUploaded }: { onUploaded: (item: MediaItem) => void }) {
  const t = useTranslations('Media');
  const errorMessage = useErrorMessage();
  const fileId = useId();
  const titleId = useId();
  const form = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  return (
    <form
      method="post"
      ref={form}
      className="space-y-3 rounded-lg border border-border bg-surface p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!file) return;
        setError(null);
        setProgress(0);
        const result = await uploadMedia(file, title.trim() || file.name, setProgress);
        setProgress(null);
        if (!result.ok) return setError(result.error);
        onUploaded(result.media);
        form.current?.reset();
        setFile(null);
        setTitle('');
      }}
    >
      <h2 className="text-lg font-semibold">{t('uploadTitle')}</h2>
      <div>
        <label htmlFor={fileId} className="text-sm font-medium">
          {t('file')}
        </label>
        <input
          id={fileId}
          type="file"
          required
          accept={Object.values(ACCEPT).join(',')}
          onChange={(e) => {
            const next = e.target.files?.[0] ?? null;
            setFile(next);
            if (next && !title) setTitle(next.name.replace(/\.[^.]+$/, ''));
          }}
          className="mt-1 block w-full text-sm"
          aria-describedby={`${fileId}-hint`}
        />
        <p id={`${fileId}-hint`} className="mt-1 text-xs text-muted">
          {t('formats')}
        </p>
      </div>
      <div>
        <label htmlFor={titleId} className="text-sm font-medium">
          {t('titleLabel')}
        </label>
        <input
          id={titleId}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
        />
      </div>
      {progress !== null ? (
        <div>
          <progress value={progress} max={1} className="w-full" aria-label={t('uploading')} />
          <p className="text-xs text-muted" aria-live="polite">
            {t('uploadingPercent', { percent: Math.round(progress * 100) })}
          </p>
        </div>
      ) : null}
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      <Button type="submit" busy={progress !== null} disabled={!file}>
        {t('upload')}
      </Button>
    </form>
  );
}

function ChaptersEditor({ detail, onSaved }: { detail: MediaDetail; onSaved: () => void }) {
  const t = useTranslations('Media');
  const errorMessage = useErrorMessage();
  const id = useId();
  const [text, setText] = useState(
    detail.chapters.map((c) => `${formatClock(c.startSeconds)} ${c.title}`).join('\n'),
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <form
      method="post"
      className="space-y-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaved(false);
        const chapters = [];
        for (const line of text
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)) {
          const [clock, ...rest] = line.split(/\s+/);
          const start = parseClock(clock ?? '');
          if (start === null || rest.length === 0)
            return setError(t('chapterLineInvalid', { line }));
          chapters.push({ startSeconds: start, title: rest.join(' ') });
        }
        const r = await apiRequest('PUT', `/media/${detail.id}/chapters`, { chapters });
        if (!r.ok) return setError(errorMessage(r.error));
        setError(null);
        setSaved(true);
        onSaved();
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        {t('chapters')}
      </label>
      <textarea
        id={id}
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby={`${id}-hint`}
        className="block w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm"
      />
      <p id={`${id}-hint`} className="text-xs text-muted">
        {t('chaptersHint')}
      </p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {saved ? <Alert tone="success">{t('chaptersSaved')}</Alert> : null}
      <Button type="submit" variant="secondary">
        {t('saveChapters')}
      </Button>
    </form>
  );
}

function SubtitlesEditor({ detail, onSaved }: { detail: MediaDetail; onSaved: () => void }) {
  const t = useTranslations('Media');
  const errorMessage = useErrorMessage();
  const langId = useId();
  const fileId = useId();
  const [lang, setLang] = useState<string>('fr');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{t('subtitles')}</h3>
      {detail.subtitles.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {detail.subtitles.map((s) => (
            <li key={s.lang} className="flex items-center gap-2">
              <span>
                {s.label} ({s.lang})
              </span>
              <button
                type="button"
                className="text-xs text-error-text underline"
                onClick={async () => {
                  const r = await apiRequest('DELETE', `/media/${detail.id}/subtitles/${s.lang}`);
                  if (r.ok) onSaved();
                }}
              >
                {t('remove')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        method="post"
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!file) return;
          if (file.size > 512 * 1024) return setError(t('subtitleTooLarge'));
          const vtt = await file.text();
          const r = await apiRequest('PUT', `/media/${detail.id}/subtitles/${lang}`, {
            label: t(`lang.${lang}`),
            vtt,
          });
          if (!r.ok) return setError(errorMessage(r.error));
          setError(null);
          onSaved();
        }}
      >
        <div>
          <label htmlFor={langId} className="block text-xs">
            {t('language')}
          </label>
          <select
            id={langId}
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-md border border-border bg-bg px-2 py-1 text-sm"
          >
            {SUBTITLE_LANGS.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={fileId} className="block text-xs">
            {t('vttFile')}
          </label>
          <input
            id={fileId}
            type="file"
            accept=".vtt,text/vtt"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="text-sm"
          />
        </div>
        <Button type="submit" variant="secondary">
          {t('addSubtitles')}
        </Button>
      </form>
      {error ? <Alert tone="error">{error}</Alert> : null}
    </div>
  );
}

function Details({ id, onChanged }: { id: string; onChanged: () => void }) {
  const t = useTranslations('Media');
  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void apiRequest<MediaDetail>('GET', `/media/${id}`).then((r) => {
      if (!cancelled && r.ok) setDetail(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [id, revision]);
  if (!detail) return <p className="text-sm text-muted">{t('loading')}</p>;
  const refresh = () => {
    setRevision((n) => n + 1);
    onChanged();
  };
  return (
    <section aria-label={t('detailsOf', { title: detail.title })} className="space-y-4">
      {detail.status !== 'AVAILABLE' ? (
        <p className="text-sm">{t(`statusHelp.${detail.status}`)}</p>
      ) : detail.kind === 'VIDEO' ? (
        <VideoPlayer key={revision} mediaId={detail.id} />
      ) : detail.kind === 'IMAGE' ? (
        <MediaImage mediaId={detail.id} alt={detail.title} />
      ) : (
        <MediaFile mediaId={detail.id} label={detail.originalName} />
      )}
      {detail.kind === 'VIDEO' && detail.canManage ? (
        <>
          <ChaptersEditor detail={detail} onSaved={refresh} />
          <SubtitlesEditor detail={detail} onSaved={refresh} />
        </>
      ) : null}
    </section>
  );
}

export function MediaLibrary({ initial }: { initial: MediaItem[] }) {
  const t = useTranslations('Media');
  const locale = useLocale();
  const errorMessage = useErrorMessage();
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const r = await apiRequest<{ items: MediaItem[] }>('GET', '/media');
    if (r.ok) setItems(r.data.items);
  }, []);

  // Suivi des traitements en cours (analyse, transcodage) jusqu'à un état final.
  const busy = items.some((m) => IN_PROGRESS.includes(m.status));
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void reload(), 3000);
    return () => window.clearInterval(timer);
  }, [busy, reload]);

  return (
    <div className="space-y-8">
      <UploadForm
        onUploaded={(item) => {
          setItems((list) => [item, ...list]);
          setNotice(t('uploaded', { title: item.title }));
        }}
      />
      <p className="sr-only" aria-live="polite">
        {notice}
      </p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {items.length === 0 ? (
        <p className="text-muted">{t('empty')}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {items.map((item) => (
            <li key={item.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{item.title}</span>
                <span className="text-xs text-muted">{t(`kind.${item.kind}`)}</span>
                <Status item={item} />
                <span className="text-xs text-muted">{formatBytes(item.sizeBytes, locale)}</span>
                {item.durationSeconds ? (
                  <span className="text-xs text-muted">{formatClock(item.durationSeconds)}</span>
                ) : null}
                {item.failureReason ? (
                  <span className="text-xs text-error-text">
                    {t.has(`reason.${item.failureReason}`)
                      ? t(`reason.${item.failureReason}`)
                      : item.failureReason}
                  </span>
                ) : null}
                <span className="ms-auto flex gap-2">
                  <Button
                    variant="secondary"
                    aria-expanded={open === item.id}
                    onClick={() => setOpen(open === item.id ? null : item.id)}
                  >
                    {open === item.id ? t('hide') : t('details')}
                  </Button>
                  <Button
                    variant="danger"
                    onClick={async () => {
                      if (!window.confirm(t('confirmDelete', { title: item.title }))) return;
                      const r = await apiRequest('DELETE', `/media/${item.id}`);
                      if (!r.ok) return setError(errorMessage(r.error));
                      setError(null);
                      setItems((list) => list.filter((m) => m.id !== item.id));
                      setNotice(t('deleted', { title: item.title }));
                    }}
                  >
                    {t('delete')}
                  </Button>
                </span>
              </div>
              {open === item.id ? <Details id={item.id} onChanged={() => void reload()} /> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
