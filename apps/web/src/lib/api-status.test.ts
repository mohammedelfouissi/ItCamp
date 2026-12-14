import { describe, expect, it, vi } from 'vitest';
import { fetchApiStatus } from './api-status';

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('fetchApiStatus', () => {
  it('renvoie operational quand la sonde répond ok', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { status: 'ok' }));
    await expect(fetchApiStatus('http://api/v1', fetchMock)).resolves.toBe('operational');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api/v1/health/ready',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('renvoie degraded sur une réponse 503', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(503, { status: 503 }));
    await expect(fetchApiStatus('http://api/v1', fetchMock)).resolves.toBe('degraded');
  });

  it('renvoie degraded si l API est injoignable', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    await expect(fetchApiStatus('http://api/v1', fetchMock)).resolves.toBe('degraded');
  });

  it('renvoie degraded si le corps est inattendu', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, { status: 'maybe' }));
    await expect(fetchApiStatus('http://api/v1', fetchMock)).resolves.toBe('degraded');
  });
});
