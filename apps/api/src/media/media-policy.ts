import type { MediaKind } from '@itcamp/database';
import type { AppConfig } from '../config/env.schema';

/**
 * Formats acceptés par type de média (SR-FILE : liste blanche). Le type déclaré par le navigateur sert
 * seulement au premier filtrage ; le type réel est vérifié par les magic bytes lors de l'analyse.
 * Pas de SVG (scripts), pas d'archives, pas d'exécutables.
 */
export const ALLOWED_TYPES: Record<MediaKind, readonly string[]> = {
  VIDEO: ['video/mp4', 'video/webm', 'video/quicktime'],
  IMAGE: ['image/png', 'image/jpeg', 'image/webp'],
  DOCUMENT: ['application/pdf'],
};

/** Extension du fichier publié, dérivée du type réel (jamais du nom fourni). */
export const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/** Limite de pixels d'une image (protection contre les bombes de décompression). */
export const MAX_IMAGE_PIXELS = 50_000_000;

export function maxBytes(kind: MediaKind, config: AppConfig): number {
  const mb =
    kind === 'VIDEO'
      ? config.MEDIA_MAX_VIDEO_MB
      : kind === 'IMAGE'
        ? config.MEDIA_MAX_IMAGE_MB
        : config.MEDIA_MAX_DOCUMENT_MB;
  return mb * 1024 * 1024;
}

export const quarantineKey = (id: string) => `quarantine/${id}`;
export const mediaPrefix = (id: string) => `media/${id}`;

/** Échelle de rendus HLS (hauteur, débit vidéo en kb/s). Jamais au-dessus de la source. */
export const HLS_LADDER = [
  { height: 360, videoKbps: 800 },
  { height: 720, videoKbps: 2800 },
  { height: 1080, videoKbps: 5000 },
] as const;

export function renditionsFor(sourceHeight: number) {
  const ladder = HLS_LADDER.filter((r) => r.height <= sourceHeight);
  if (ladder.length > 0) return ladder;
  // Source plus petite que 360p : un seul rendu à la hauteur source (paire, exigée par H.264).
  const height = Math.max(2, sourceHeight - (sourceHeight % 2));
  return [{ height, videoKbps: 500 }];
}
