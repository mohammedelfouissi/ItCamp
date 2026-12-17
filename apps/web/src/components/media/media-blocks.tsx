'use client';

import { embedUrl, type EmbedProvider } from '@itcamp/content';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/client-api';
import type { MediaAccess } from '@/lib/media';

/** Image de la médiathèque : URL signée de courte durée obtenue au rendu. */
export function MediaImage({
  mediaId,
  alt,
  caption,
}: {
  mediaId: string;
  alt: string;
  caption?: string;
}) {
  const t = useTranslations('Media');
  const [access, setAccess] = useState<MediaAccess | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void apiRequest<MediaAccess>('GET', `/media/${mediaId}/access`).then((r) => {
      if (cancelled) return;
      if (r.ok) setAccess(r.data);
      else setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mediaId]);
  if (failed) return <p className="text-sm text-muted">{t('unavailable')}</p>;
  return (
    <figure className="space-y-2">
      {access ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL signée du stockage, non optimisable par next/image
        <img
          src={access.url}
          alt={alt}
          width={access.width ?? undefined}
          height={access.height ?? undefined}
          loading="lazy"
          className="h-auto max-w-full rounded-md"
        />
      ) : (
        <div
          className="aspect-video w-full animate-pulse rounded-md bg-surface"
          aria-hidden="true"
        />
      )}
      {caption ? <figcaption className="text-sm text-muted">{caption}</figcaption> : null}
    </figure>
  );
}

/** Document téléchargeable (PDF) : le lien signé est demandé au clic. */
export function MediaFile({ mediaId, label }: { mediaId: string; label: string }) {
  const t = useTranslations('Media');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-4">
      <button
        type="button"
        disabled={busy}
        className="rounded-md bg-button px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-button-hover"
        onClick={async () => {
          setBusy(true);
          const r = await apiRequest<MediaAccess>('GET', `/media/${mediaId}/access`);
          setBusy(false);
          if (r.ok) window.location.assign(r.data.url);
          else setFailed(true);
        }}
      >
        {t('download', { label })}
      </button>
      {failed ? (
        <span role="alert" className="text-sm text-error-text">
          {t('unavailable')}
        </span>
      ) : null}
    </div>
  );
}

/** Vidéo YouTube ou Vimeo : domaine fixe, iframe isolée (sandbox), aucun appel serveur. */
export function EmbedVideo({
  provider,
  videoId,
  title,
}: {
  provider: EmbedProvider;
  videoId: string;
  title: string;
}) {
  return (
    <div className="aspect-video w-full overflow-hidden rounded-md bg-black">
      <iframe
        src={embedUrl(provider, videoId)}
        title={title}
        loading="lazy"
        allow="fullscreen; picture-in-picture; encrypted-media"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        className="h-full w-full border-0"
      />
    </div>
  );
}
