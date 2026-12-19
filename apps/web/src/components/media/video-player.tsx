'use client';

import type Hls from 'hls.js';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { apiRequest } from '@/lib/client-api';
import { formatClock, type Playback } from '@/lib/media';
import { useLessonContext } from '../learning/lesson-context';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const RESUME_KEY = (id: string) => `itcamp:resume:${id}`;

/**
 * Lecteur vidéo HLS (FR-MED-4) : contrôles natifs du navigateur (lecture, volume, plein écran, sous-titres)
 * complétés par le choix de la qualité, la vitesse, les chapitres, la reprise de lecture (mémorisée sur cet
 * appareil) et des raccourcis clavier. hls.js est chargé seulement si le navigateur ne lit pas HLS nativement.
 */
export function VideoPlayer({ mediaId, caption }: { mediaId: string; caption?: string }) {
  const t = useTranslations('Media');
  const locale = useLocale();
  const helpId = useId();
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [level, setLevel] = useState(-1);
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  const [announce, setAnnounce] = useState('');

  useEffect(() => {
    let cancelled = false;
    void apiRequest<Playback>('GET', `/media/${mediaId}/playback`).then((r) => {
      if (cancelled) return;
      if (r.ok) setPlayback(r.data);
      else setError(r.error.code === 'media_not_ready' ? t('notReady') : t('unavailable'));
    });
    return () => {
      cancelled = true;
    };
  }, [mediaId, t]);

  useEffect(() => {
    const video = videoRef.current;
    const src = playback?.hls;
    if (!video || !src) return;
    let destroyed = false;
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    } else {
      void import('hls.js').then(({ default: HlsCtor }) => {
        if (destroyed || !HlsCtor.isSupported()) {
          if (!destroyed) setError(t('unsupported'));
          return;
        }
        const hls = new HlsCtor({ enableWorker: true });
        hlsRef.current = hls;
        hls.on(HlsCtor.Events.MANIFEST_PARSED, (_e, data) => {
          setLevels(data.levels.map((l) => l.height));
        });
        hls.on(HlsCtor.Events.ERROR, (_e, data) => {
          // Signatures des segments expirées (≤ 15 min) : on recharge les playlists et on reprend au même point.
          const expired = data.response?.code === 403;
          if (expired || data.fatal) {
            const at = video.currentTime;
            if (expired || data.type === HlsCtor.ErrorTypes.NETWORK_ERROR) {
              hls.loadSource(src);
              hls.once(HlsCtor.Events.MANIFEST_PARSED, () => hls.startLoad(at));
            } else if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
            } else {
              setError(t('unavailable'));
            }
          }
        });
        hls.loadSource(src);
        hls.attachMedia(video);
      });
    }
    return () => {
      destroyed = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [playback, t]);

  // Position mémorisée sur cet appareil (lue à la fin du chargement des métadonnées, hors effet).
  // Apprenant inscrit : la position enregistrée sur le serveur (tous appareils) prime sur celle de cet appareil.
  const lesson = useLessonContext();
  const onLoadedMetadata = useCallback(() => {
    const server = lesson?.enrolled ? lesson.resumeVideoSeconds : 0;
    const saved = server > 5 ? server : Number(localStorage.getItem(RESUME_KEY(mediaId)));
    if (Number.isFinite(saved) && saved > 5) setResumeAt(saved);
  }, [mediaId, lesson]);

  useEffect(() => {
    if (!lesson) return;
    return lesson.registerPlayer(() => videoRef.current?.currentTime ?? 0);
  }, [lesson]);

  const onTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setTime(video.currentTime);
    if (lesson?.enrolled) lesson.reportVideo(video.currentTime);
    const duration = video.duration || 0;
    if (Math.floor(video.currentTime) % 5 === 0) {
      // Reprise : position mémorisée localement, oubliée près de la fin.
      if (duration && video.currentTime > duration - 10)
        localStorage.removeItem(RESUME_KEY(mediaId));
      else if (video.currentTime > 5)
        localStorage.setItem(RESUME_KEY(mediaId), String(Math.floor(video.currentTime)));
    }
  }, [mediaId, lesson]);

  const seek = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(seconds, video.duration || seconds));
    setAnnounce(t('seekedTo', { time: formatClock(video.currentTime) }));
  };

  const changeSpeed = (value: number) => {
    setSpeed(value);
    if (videoRef.current) videoRef.current.playbackRate = value;
    setAnnounce(t('speedSet', { speed: value.toLocaleString(locale) }));
  };

  const changeLevel = (value: number) => {
    setLevel(value);
    if (hlsRef.current) hlsRef.current.currentLevel = value;
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName)) return;
    const video = videoRef.current;
    if (!video || event.ctrlKey || event.metaKey || event.altKey) return;
    const actions: Record<string, () => void> = {
      k: () => (video.paused ? void video.play() : video.pause()),
      j: () => seek(video.currentTime - 10),
      l: () => seek(video.currentTime + 10),
      m: () => {
        video.muted = !video.muted;
        setAnnounce(video.muted ? t('muted') : t('unmuted'));
      },
      f: () =>
        document.fullscreenElement
          ? void document.exitFullscreen()
          : void video.requestFullscreen(),
      c: () => {
        const tracks = Array.from(video.textTracks);
        const showing = tracks.find((tr) => tr.mode === 'showing');
        for (const tr of tracks) tr.mode = 'disabled';
        if (!showing && tracks[0]) tracks[0].mode = 'showing';
        setAnnounce(!showing && tracks[0] ? t('captionsOn') : t('captionsOff'));
      },
      '>': () =>
        changeSpeed(SPEEDS[Math.min(SPEEDS.indexOf(speed as never) + 1, SPEEDS.length - 1)] ?? 1),
      '<': () => changeSpeed(SPEEDS[Math.max(SPEEDS.indexOf(speed as never) - 1, 0)] ?? 1),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  if (error)
    return <p className="rounded-md border border-border bg-surface p-4 text-sm">{error}</p>;
  if (!playback) return <p className="text-sm text-muted">{t('loading')}</p>;

  const chapters = playback.chapters ?? [];
  const current = [...chapters].reverse().find((c) => c.startSeconds <= time);

  return (
    <figure className="space-y-3">
      <div
        role="group"
        aria-label={t('playerLabel', { title: playback.title })}
        aria-describedby={helpId}
        onKeyDown={onKeyDown}
        className="space-y-2"
      >
        <video
          ref={videoRef}
          controls
          playsInline
          preload="metadata"
          poster={playback.poster ?? undefined}
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={onLoadedMetadata}
          className="aspect-video w-full rounded-md bg-black"
        >
          {(playback.subtitles ?? []).map((s) => (
            <track key={s.lang} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} />
          ))}
        </video>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {resumeAt !== null ? (
            <button
              type="button"
              className="rounded-md border border-border px-3 py-1"
              onClick={() => {
                seek(resumeAt);
                setResumeAt(null);
              }}
            >
              {t('resume', { time: formatClock(resumeAt) })}
            </button>
          ) : null}
          <label className="flex items-center gap-1">
            {t('speed')}
            <select
              value={speed}
              onChange={(e) => changeSpeed(Number(e.target.value))}
              className="rounded-md border border-border bg-bg px-2 py-1"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s.toLocaleString(locale)}×
                </option>
              ))}
            </select>
          </label>
          {levels.length > 1 ? (
            <label className="flex items-center gap-1">
              {t('quality')}
              <select
                value={level}
                onChange={(e) => changeLevel(Number(e.target.value))}
                className="rounded-md border border-border bg-bg px-2 py-1"
              >
                <option value={-1}>{t('auto')}</option>
                {levels.map((h, i) => (
                  <option key={h} value={i}>
                    {h}p
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {typeof document !== 'undefined' && document.pictureInPictureEnabled ? (
            <button
              type="button"
              className="rounded-md border border-border px-3 py-1"
              onClick={() => void videoRef.current?.requestPictureInPicture()}
            >
              {t('pip')}
            </button>
          ) : null}
        </div>
        <p id={helpId} className="text-xs text-muted">
          {t('shortcuts')}
        </p>
      </div>
      {chapters.length > 0 ? (
        <nav aria-label={t('chapters')}>
          <ol className="space-y-1 text-sm">
            {chapters.map((c) => (
              <li key={c.startSeconds}>
                <button
                  type="button"
                  onClick={() => seek(c.startSeconds)}
                  aria-current={current === c ? 'true' : undefined}
                  className={`text-start underline-offset-4 hover:underline ${current === c ? 'font-semibold' : ''}`}
                >
                  <span className="font-mono" dir="ltr">
                    {formatClock(c.startSeconds)}
                  </span>{' '}
                  {c.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      {caption ? <figcaption className="text-sm text-muted">{caption}</figcaption> : null}
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </figure>
  );
}
