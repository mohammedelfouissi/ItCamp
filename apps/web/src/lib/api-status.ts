import 'server-only';

export type ApiStatus = 'operational' | 'degraded';

/**
 * Interroge la sonde de disponibilité de l'API depuis le serveur Next.js.
 * Aucune donnée n'est inventée : en cas d'erreur ou de délai dépassé, l'état est « degraded ».
 */
export async function fetchApiStatus(
  baseUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000/api/v1',
  fetchImpl: typeof fetch = fetch,
): Promise<ApiStatus> {
  try {
    const response = await fetchImpl(`${baseUrl}/health/ready`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return 'degraded';
    const body = (await response.json()) as { status?: unknown };
    return body.status === 'ok' ? 'operational' : 'degraded';
  } catch {
    return 'degraded';
  }
}
