import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { TooManyRequestsException } from '../security/rate-limiter.service';
import { ProblemDetailsFilter, type ProblemDetails } from './problem-details.filter';

function createHost() {
  const res = {
    statusCode: 0,
    contentType: '',
    body: undefined as ProblemDetails | undefined,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type(value: string) {
      this.contentType = value;
      return this;
    },
    json(payload: ProblemDetails) {
      this.body = payload;
      return this;
    },
  };
  const req = { id: 'req-1', originalUrl: '/api/v1/things?token=secret' };
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

describe('ProblemDetailsFilter', () => {
  const filter = new ProblemDetailsFilter();

  beforeAll(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('formate une erreur HTTP selon la RFC 9457', () => {
    const { host, res } = createHost();
    filter.catch(new ForbiddenException('Accès refusé.'), host);
    expect(res.statusCode).toBe(403);
    expect(res.contentType).toBe('application/problem+json');
    expect(res.body).toEqual({
      type: 'about:blank',
      title: 'Forbidden',
      status: 403,
      detail: 'Accès refusé.',
      instance: '/api/v1/things',
      requestId: 'req-1',
    });
  });

  it('expose la liste des erreurs de validation', () => {
    const { host, res } = createHost();
    filter.catch(new BadRequestException({ message: ['email must be an email'] }), host);
    expect(res.statusCode).toBe(400);
    expect(res.body?.errors).toEqual(['email must be an email']);
  });

  it('ne divulgue ni message interne ni stack trace pour une erreur inattendue', () => {
    const { host, res } = createHost();
    filter.catch(new Error('connection to 10.0.0.5:5432 failed, password=hunter2'), host);
    expect(res.statusCode).toBe(500);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain('10.0.0.5');
    expect(serialized).not.toContain('stack');
    expect(res.body?.detail).toBe('Une erreur inattendue est survenue.');
  });

  it("n'inclut pas la query string dans l'instance", () => {
    const { host, res } = createHost();
    filter.catch(new ForbiddenException(), host);
    expect(res.body?.instance).toBe('/api/v1/things');
  });

  it('gère les erreurs de body-parser (corps trop volumineux)', () => {
    const { host, res } = createHost();
    filter.catch(
      { status: 413, type: 'entity.too.large', message: 'request entity too large' },
      host,
    );
    expect(res.statusCode).toBe(413);
    expect(res.body?.title).toBe('Payload Too Large');
  });

  it('base saturée : 503 avec Retry-After, pas une erreur 500', () => {
    const { host, res } = createHost();
    filter.catch(
      Object.assign(new Error('Unable to start a transaction in the given time.'), {
        code: 'P2028',
      }),
      host,
    );
    expect(res.statusCode).toBe(503);
    expect(res.body?.code).toBe('overloaded');
    expect(res.headers['Retry-After']).toBe('5');
  });

  it('expose un code stable et l en-tête Retry-After pour le rate limiting', () => {
    const { host, res } = createHost();
    filter.catch(new TooManyRequestsException(42), host);
    expect(res.statusCode).toBe(429);
    expect(res.body?.code).toBe('rate_limited');
    expect(res.headers['Retry-After']).toBe('42');
  });
});
