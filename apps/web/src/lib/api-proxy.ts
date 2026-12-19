/**
 * Proxy même origine vers l'API (BFF). Le navigateur n'appelle que `/api/v1/*` sur le domaine web :
 * cookie de session `__Host-` first-party, `connect-src 'self'` dans la CSP, pas de CORS côté navigateur.
 * Seuls les en-têtes listés ici traversent le proxy, dans les deux sens.
 */

export const MAX_PROXY_BODY_BYTES = 1024 * 1024;
export const PROXY_TIMEOUT_MS = 15_000;
/** Un modèle local peut mettre plus d'une minute à répondre (l'API s'arrête avant, à AI_TIMEOUT_MS). */
export const AI_PROXY_TIMEOUT_MS = 120_000;

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'cookie',
  'origin',
  'sec-fetch-site',
  'user-agent',
  'x-csrf-token',
  'x-request-id',
] as const;

const FORWARDED_RESPONSE_HEADERS = [
  'cache-control',
  'content-disposition',
  'content-language',
  'content-type',
  'retry-after',
  'x-request-id',
] as const;

const SEGMENT = /^[A-Za-z0-9._~-]+$/;

/** Construit l'URL cible ; refuse tout segment vide, `.`/`..` ou contenant des caractères inattendus. */
export function buildTargetUrl(baseUrl: string, segments: string[], search: string): URL | null {
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (!SEGMENT.test(segment) || segment === '.' || segment === '..') return null;
  }
  const url = new URL(`${baseUrl.replace(/\/+$/, '')}/${segments.join('/')}`);
  url.search = search;
  return url;
}

/** En-têtes transmis à l'API. `X-Forwarded-For` est fourni par le serveur Next.js (adresse du client). */
export function forwardRequestHeaders(incoming: Headers): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = incoming.get(name);
    if (value !== null) headers.set(name, value);
  }
  const forwardedFor = incoming.get('x-forwarded-for');
  if (forwardedFor) headers.set('x-forwarded-for', forwardedFor);
  return headers;
}

export function forwardResponseHeaders(upstream: Headers): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.get(name);
    if (value !== null) headers.set(name, value);
  }
  for (const cookie of upstream.getSetCookie()) headers.append('set-cookie', cookie);
  return headers;
}

export function problem(status: number, title: string, code: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title, status, code }), {
    status,
    headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' },
  });
}
