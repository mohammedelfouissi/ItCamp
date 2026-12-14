import type { Request } from 'express';

/** Contexte technique d'une requête, utilisé pour l'audit et les événements de sécurité. */
export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export function requestContext(req: Request & { id?: unknown }): RequestContext {
  const userAgent = req.headers['user-agent'];
  return {
    // `req.ip` ne tient compte de X-Forwarded-For que si TRUST_PROXY est activé (SR-HTTP-7).
    ip: normalizeIp(req.ip),
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : null,
    requestId: typeof req.id === 'string' ? req.id : null,
  };
}

/** Convertit `::ffff:127.0.0.1` en `127.0.0.1` ; renvoie null pour une valeur absente. */
export function normalizeIp(ip: string | undefined): string | null {
  if (!ip) return null;
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}
