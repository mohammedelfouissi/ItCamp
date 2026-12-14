import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import pino from 'pino';
import { REDACTED_PATHS, resolveRequestId } from './logger.config';

describe('resolveRequestId', () => {
  it('réutilise un UUID entrant valide', () => {
    const id = '3f0e8a9c-1d2b-4c5d-8e6f-7a8b9c0d1e2f';
    expect(resolveRequestId(id)).toBe(id);
  });

  it('remplace une valeur arbitraire (anti log forging)', () => {
    const forged = 'abc\n{"level":"fatal"}';
    const result = resolveRequestId(forged);
    expect(result).not.toBe(forged);
    expect(result).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('génère un identifiant quand aucun en-tête n est fourni', () => {
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('redaction des logs', () => {
  function capture(payload: object): string {
    let output = '';
    const stream = new Writable({
      write(chunk: Buffer, _enc, done) {
        output += chunk.toString();
        done();
      },
    });
    pino({ redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' } }, stream).info(payload, 'test');
    return output;
  }

  it('masque mots de passe, tokens, cookies et en-têtes d authentification', () => {
    const output = capture({
      req: { headers: { authorization: 'Bearer secret-token', cookie: 'sid=abc' } },
      body: { password: 'P@ssw0rd!', token: 'tok', totp: '123456' },
    });
    expect(output).not.toContain('secret-token');
    expect(output).not.toContain('sid=abc');
    expect(output).not.toContain('P@ssw0rd!');
    expect(output).not.toContain('"tok"');
    expect(output).not.toContain('123456');
    expect(output).toContain('[REDACTED]');
  });
});
