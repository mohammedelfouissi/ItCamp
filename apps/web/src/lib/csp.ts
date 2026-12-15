/**
 * Politique CSP du site web (SR-HTTP-2, P2-08) : scripts autorisés uniquement par nonce (`strict-dynamic`),
 * aucune ressource tierce, appels réseau limités à la même origine (proxy `/api/v1`).
 * `unsafe-eval` n'est ajouté qu'en développement (rechargement à chaud de React).
 * Les styles gardent `unsafe-inline` : React et next/font injectent des styles en ligne ; le risque
 * (injection CSS) est faible et documenté dans THREAT_MODEL.md.
 */
export function buildContentSecurityPolicy(
  nonce: string,
  { isDev, https }: { isDev: boolean; https: boolean },
): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? ' ws:' : ''}`,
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
