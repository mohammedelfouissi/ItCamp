import type { NextRequest } from 'next/server';
import {
  AI_PROXY_TIMEOUT_MS,
  buildTargetUrl,
  forwardRequestHeaders,
  forwardResponseHeaders,
  MAX_PROXY_BODY_BYTES,
  problem,
  PROXY_TIMEOUT_MS,
} from '@/lib/api-proxy';
import { apiInternalUrl } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

async function proxy(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  const target = buildTargetUrl(apiInternalUrl(), path, request.nextUrl.search);
  if (!target) return problem(404, 'Not Found', 'not_found');

  const init: RequestInit = {
    method: request.method,
    headers: forwardRequestHeaders(request.headers),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(path[0] === 'ai' ? AI_PROXY_TIMEOUT_MS : PROXY_TIMEOUT_MS),
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (declared > MAX_PROXY_BODY_BYTES)
      return problem(413, 'Payload Too Large', 'payload_too_large');
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_PROXY_BODY_BYTES) {
      return problem(413, 'Payload Too Large', 'payload_too_large');
    }
    if (body.byteLength > 0) init.body = body;
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, init);
  } catch {
    return problem(502, 'Bad Gateway', 'upstream_unavailable');
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: forwardResponseHeaders(upstream.headers),
  });
}

export { proxy as DELETE, proxy as GET, proxy as PATCH, proxy as POST, proxy as PUT };
