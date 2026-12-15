import 'server-only';
import { cookies, headers } from 'next/headers';

export interface CurrentUser {
  id: string;
  email: string;
  displayName: string | null;
  locale: string;
  roles: string[];
  permissions: string[];
  mfaEnabled: boolean;
}

/** Résultat de la résolution de session côté serveur : l'UI ne devine jamais l'état d'authentification. */
export type SessionState =
  | { status: 'authenticated'; user: CurrentUser }
  | { status: 'mfa_required' }
  | { status: 'mfa_enrollment_required' }
  | { status: 'anonymous' };

export function apiInternalUrl(): string {
  return process.env.API_INTERNAL_URL ?? 'http://localhost:4000/api/v1';
}

/** Appel serveur à l'API en relayant le cookie de session et l'adresse du client. */
export async function serverApiFetch(path: string): Promise<Response> {
  const [cookieStore, incoming] = await Promise.all([cookies(), headers()]);
  const forwarded: Record<string, string> = { accept: 'application/json' };
  const cookieHeader = cookieStore.toString();
  if (cookieHeader) forwarded.cookie = cookieHeader;
  const forwardedFor = incoming.get('x-forwarded-for');
  if (forwardedFor) forwarded['x-forwarded-for'] = forwardedFor;
  return fetch(`${apiInternalUrl()}${path}`, {
    headers: forwarded,
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
}

export async function getSession(): Promise<SessionState> {
  let response: Response;
  try {
    response = await serverApiFetch('/auth/me');
  } catch {
    return { status: 'anonymous' };
  }
  if (response.ok) return { status: 'authenticated', user: (await response.json()) as CurrentUser };
  const body = (await response.json().catch(() => ({}))) as { code?: string };
  if (body.code === 'mfa_required') return { status: 'mfa_required' };
  if (body.code === 'mfa_enrollment_required') return { status: 'mfa_enrollment_required' };
  return { status: 'anonymous' };
}

export type ServerResult<T> = { ok: true; data: T } | { ok: false; status: number };

/** Lecture JSON côté serveur ; une API injoignable est traitée comme une erreur 503, jamais ignorée. */
export async function serverApiJson<T>(path: string): Promise<ServerResult<T>> {
  let response: Response;
  try {
    response = await serverApiFetch(path);
  } catch {
    return { ok: false, status: 503 };
  }
  if (!response.ok) return { ok: false, status: response.status };
  return { ok: true, data: (await response.json()) as T };
}
