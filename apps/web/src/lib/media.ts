import { apiRequest, type ApiError } from './client-api';

export type MediaKind = 'VIDEO' | 'IMAGE' | 'DOCUMENT';
export type MediaStatus =
  'PENDING' | 'ANALYZING' | 'PROCESSING' | 'AVAILABLE' | 'FAILED' | 'QUARANTINED';

export interface MediaItem {
  id: string;
  kind: MediaKind;
  status: MediaStatus;
  title: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  failureReason: string | null;
  createdAt: string;
}

export interface MediaDetail extends MediaItem {
  chapters: { startSeconds: number; title: string }[];
  subtitles: { lang: string; label: string }[];
  canManage: boolean;
}

export interface Playback {
  id: string;
  kind: MediaKind;
  title: string;
  durationSeconds: number | null;
  hls?: string;
  poster?: string | null;
  chapters?: { startSeconds: number; title: string }[];
  subtitles?: { lang: string; label: string; src: string }[];
}

export interface MediaAccess {
  url: string;
  expiresAt: string;
  contentType: string | null;
  width: number | null;
  height: number | null;
}

/** Formats acceptés (même liste blanche que l'API ; le type réel est vérifié côté serveur). */
export const ACCEPT: Record<MediaKind, string> = {
  VIDEO: 'video/mp4,video/webm,video/quicktime',
  IMAGE: 'image/png,image/jpeg,image/webp',
  DOCUMENT: 'application/pdf',
};

export const IN_PROGRESS: readonly MediaStatus[] = ['PENDING', 'ANALYZING', 'PROCESSING'];

export function kindOf(file: File): MediaKind | null {
  for (const kind of ['VIDEO', 'IMAGE', 'DOCUMENT'] as const) {
    if (ACCEPT[kind].split(',').includes(file.type)) return kind;
  }
  return null;
}

/**
 * Téléversement direct vers le stockage par URL présignée (le fichier ne transite pas par le serveur web),
 * avec progression, puis signalement de fin pour lancer l'analyse.
 */
export async function uploadMedia(
  file: File,
  title: string,
  onProgress: (ratio: number) => void,
): Promise<{ ok: true; media: MediaItem } | { ok: false; error: ApiError }> {
  const kind = kindOf(file);
  if (!kind) {
    return { ok: false, error: { status: 400, code: 'unsupported_type', retryAfterSeconds: null } };
  }
  const created = await apiRequest<{
    media: MediaItem;
    upload: { url: string; headers: Record<string, string> };
  }>('POST', '/media/uploads', {
    kind,
    title,
    fileName: file.name,
    contentType: file.type,
    size: file.size,
  });
  if (!created.ok) return created;
  if (!(await putToStorage(created.data.upload, file, onProgress))) {
    return { ok: false, error: { status: 0, code: 'upload_failed', retryAfterSeconds: null } };
  }
  const done = await apiRequest<MediaItem>('POST', `/media/${created.data.media.id}/complete`);
  return done.ok ? { ok: true, media: done.data } : done;
}

function putToStorage(
  upload: { url: string; headers: Record<string, string> },
  file: File,
  onProgress: (ratio: number) => void,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', upload.url);
    for (const [name, value] of Object.entries(upload.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

/** PDF d'une soumission d'exercice : même chaîne d'analyse, par les routes de l'exercice (sans droit média). */
export async function uploadSubmissionFile(
  assignmentId: string,
  file: File,
  onProgress: (ratio: number) => void,
): Promise<{ ok: true; media: MediaItem } | { ok: false; error: ApiError }> {
  if (file.type !== 'application/pdf') {
    return { ok: false, error: { status: 400, code: 'unsupported_type', retryAfterSeconds: null } };
  }
  const created = await apiRequest<{
    media: MediaItem;
    upload: { url: string; headers: Record<string, string> };
  }>('POST', `/learning/assignments/${assignmentId}/uploads`, {
    fileName: file.name,
    contentType: file.type,
    size: file.size,
  });
  if (!created.ok) return created;
  if (!(await putToStorage(created.data.upload, file, onProgress))) {
    return { ok: false, error: { status: 0, code: 'upload_failed', retryAfterSeconds: null } };
  }
  const done = await apiRequest<MediaItem>(
    'POST',
    `/learning/assignments/${assignmentId}/uploads/${created.data.media.id}/complete`,
  );
  return done.ok ? { ok: true, media: done.data } : done;
}

/** Taille lisible, unités localisées (Ko/kB…) par Intl. */
export function formatBytes(bytes: number, locale: string): string {
  const units = ['kilobyte', 'megabyte', 'gigabyte'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: units[unit],
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(Math.max(value, unit === 0 ? 1 : 0));
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** « 1:05 », « 65 » ou « 1:02:03 » → secondes ; null si invalide. */
export function parseClock(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}
