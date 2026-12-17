/**
 * Politique CSP du site web (SR-HTTP-2, P2-08) : scripts autorisés uniquement par nonce (`strict-dynamic`),
 * appels réseau limités à la même origine (proxy `/api/v1`) et à l'origine du stockage des médias (URLs
 * présignées : téléversement, images, segments vidéo). Les seules intégrations tierces sont les lecteurs
 * YouTube (domaine sans cookie) et Vimeo, en `frame-src` (FR-MED-2).
 * `unsafe-eval` n'est ajouté qu'en développement (rechargement à chaud de React).
 * Les styles gardent `unsafe-inline` : React et next/font injectent des styles en ligne ; le risque
 * (injection CSS) est faible et documenté dans THREAT_MODEL.md.
 */
export const EMBED_FRAME_SOURCES = ['https://www.youtube-nocookie.com', 'https://player.vimeo.com'];

/** Origine (schéma + hôte + port) d'une URL de configuration ; ignorée si invalide. */
export function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

export function buildContentSecurityPolicy(
  nonce: string,
  { isDev, https, mediaOrigin }: { isDev: boolean; https: boolean; mediaOrigin?: string | null },
): string {
  const media = mediaOrigin ? ` ${mediaOrigin}` : '';
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${media}`,
    `media-src 'self' blob:${media}`,
    "font-src 'self'",
    `connect-src 'self'${media}${isDev ? ' ws:' : ''}`,
    `frame-src ${EMBED_FRAME_SOURCES.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
  ];
  // Seulement si la page est servie en HTTPS : en HTTP local, elle casserait le chargement des ressources.
  if (https) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
