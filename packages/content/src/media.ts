import { EMBED_ID_PATTERNS, type ContentBlock, type EmbedProvider } from './blocks.js';

/** Identifiants des médias de la médiathèque référencés par des blocs (vidéo, image, fichier). */
export function mediaIdsOf(blocks: readonly ContentBlock[]): string[] {
  const ids = new Set<string>();
  for (const b of blocks) {
    if (b.type === 'video' || b.type === 'image' || b.type === 'file') ids.add(b.mediaId);
  }
  return [...ids];
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Extrait fournisseur et identifiant d'une URL YouTube ou Vimeo collée par un auteur. Analyse purement locale :
 * aucune requête n'est faite vers l'URL (SR-SSRF). Renvoie null pour tout autre domaine.
 */
export function parseEmbedUrl(input: string): { provider: EmbedProvider; videoId: string } | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  let result: { provider: EmbedProvider; videoId: string } | null = null;
  if (host === 'youtu.be' && segments[0]) result = { provider: 'youtube', videoId: segments[0] };
  else if (YOUTUBE_HOSTS.has(host)) {
    const id =
      url.searchParams.get('v') ??
      (['embed', 'shorts', 'live'].includes(segments[0] ?? '') ? segments[1] : undefined);
    if (id) result = { provider: 'youtube', videoId: id };
  } else if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const id = segments.find((s) => /^\d+$/.test(s));
    if (id) result = { provider: 'vimeo', videoId: id };
  }
  return result && EMBED_ID_PATTERNS[result.provider].test(result.videoId) ? result : null;
}

/** URL d'intégration reconstruite vers un domaine fixe (youtube-nocookie pour limiter le suivi). */
export function embedUrl(provider: EmbedProvider, videoId: string): string {
  if (!EMBED_ID_PATTERNS[provider].test(videoId)) throw new Error('identifiant invalide');
  return provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${videoId}`
    : `https://player.vimeo.com/video/${videoId}?dnt=1`;
}

/** Adresse publique de la vidéo chez le fournisseur (export Markdown, lien de repli). */
export function watchUrl(provider: EmbedProvider, videoId: string): string {
  return provider === 'youtube'
    ? `https://www.youtube.com/watch?v=${videoId}`
    : `https://vimeo.com/${videoId}`;
}
