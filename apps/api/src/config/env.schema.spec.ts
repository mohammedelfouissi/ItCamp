import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema';

const base = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/itcamp',
  REDIS_URL: 'redis://:pass@localhost:6379/0',
  SESSION_SECRET: 'a'.repeat(48),
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
};

describe('validateEnv', () => {
  it('applique les valeurs par défaut sûres', () => {
    const config = validateEnv(base);
    expect(config.API_PORT).toBe(4000);
    expect(config.TRUST_PROXY).toBe(false);
    expect(config.HTTP_BODY_LIMIT).toBe('1mb');
    expect(config.API_CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('refuse une URL de base de données invalide', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
  });

  it('refuse un secret de session trop court', () => {
    expect(() => validateEnv({ ...base, SESSION_SECRET: 'court' })).toThrow(/SESSION_SECRET/);
  });

  it('refuse un secret fictif en production', () => {
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        SESSION_SECRET: 'change-me-generate-with-openssl-rand-base64-48',
        API_CORS_ORIGINS: 'https://itcamp.example',
        WEB_BASE_URL: 'https://itcamp.example',
      }),
    ).toThrow(/SESSION_SECRET: valeur fictive interdite en production/);
  });

  it('refuse des origines CORS non HTTPS en production', () => {
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', API_CORS_ORIGINS: 'http://itcamp.example' }),
    ).toThrow(/API_CORS_ORIGINS/);
  });

  it('refuse une origine CORS qui n est pas une URL', () => {
    expect(() => validateEnv({ ...base, API_CORS_ORIGINS: '*' })).toThrow(/API_CORS_ORIGINS/);
  });

  it("n'affiche jamais la valeur des secrets dans le message d'erreur", () => {
    const secret = 'super-secret-value'; // nosemgrep: ajinabraham.njsscan.generic.hardcoded_secrets.node_secret -- valeur de test fictive
    try {
      validateEnv({ ...base, SESSION_SECRET: secret });
      throw new Error('aurait dû échouer');
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it('accepte une configuration de production valide', () => {
    const config = validateEnv({
      ...base,
      NODE_ENV: 'production',
      API_CORS_ORIGINS: 'https://itcamp.example, https://admin.itcamp.example',
      WEB_BASE_URL: 'https://itcamp.example',
    });
    expect(config.API_CORS_ORIGINS).toHaveLength(2);
  });

  it('refuse une clé MFA qui ne fait pas 32 octets', () => {
    expect(() => validateEnv({ ...base, MFA_ENCRYPTION_KEY: 'c2hvcnQ=' })).toThrow(
      /MFA_ENCRYPTION_KEY/,
    );
  });

  it('refuse de désactiver les cookies Secure ou la MFA admin en production', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      API_CORS_ORIGINS: 'https://itcamp.example',
      WEB_BASE_URL: 'https://itcamp.example',
    };
    expect(() => validateEnv({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    expect(() => validateEnv({ ...prod, MFA_REQUIRED_FOR_PRIVILEGED: 'false' })).toThrow(
      /MFA_REQUIRED_FOR_PRIVILEGED/,
    );
  });
});
