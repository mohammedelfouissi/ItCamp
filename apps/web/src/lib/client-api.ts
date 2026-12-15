/**
 * Appels de l'API depuis le navigateur, toujours via le proxy même origine `/api/v1`.
 * Les requêtes mutantes portent le jeton CSRF lu dans le cookie dédié (non HttpOnly par conception).
 */

const CSRF_COOKIES = ['__Host-itc_csrf', 'itc_csrf'];

export function readCsrfToken(cookieString: string = document.cookie): string | null {
  for (const part of cookieString.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName && CSRF_COOKIES.includes(rawName)) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface ApiError {
  status: number;
  code: string | null;
  retryAfterSeconds: number | null;
}

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; error: ApiError };

export async function apiRequest<T = unknown>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') {
    const csrf = readCsrfToken();
    if (csrf) headers['x-csrf-token'] = csrf;
  }
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: { status: 0, code: 'network_error', retryAfterSeconds: null } };
  }
  const text = await response.text();
  const parsed = parseJson(text);
  if (response.ok) return { ok: true, status: response.status, data: parsed as T };
  const problem = (parsed ?? {}) as { code?: unknown };
  const retryAfter = Number(response.headers.get('retry-after'));
  return {
    ok: false,
    error: {
      status: response.status,
      code: typeof problem.code === 'string' ? problem.code : null,
      retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    },
  };
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Valeur texte d'un champ de formulaire (chaîne vide si absent ou fichier). */
export function formText(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
}
