import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

/** Booléen facultatif : une variable vide (`COOKIE_SECURE=`) équivaut à une variable absente. */
const optionalBoolean = z.preprocess(
  (value) => (value === '' ? undefined : value),
  booleanString.optional(),
);

/**
 * Schéma de l'environnement de l'API (SR-DATA-2).
 * L'application refuse de démarrer si la configuration est invalide ou non sûre.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z
      .string()
      .min(1)
      .refine((value) => /^postgres(ql)?:\/\//.test(value), 'doit être une URL postgresql://'),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(5000),
    REDIS_URL: z
      .string()
      .min(1)
      .refine((value) => /^rediss?:\/\//.test(value), 'doit être une URL redis:// ou rediss://'),
    SESSION_SECRET: z.string().min(32, 'doit contenir au moins 32 caractères'),
    API_CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      )
      .pipe(z.array(z.url({ protocol: /^https?$/ })).max(20)),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    LOG_PRETTY: optionalBoolean,
    TRUST_PROXY: booleanString.default(false),
    HTTP_BODY_LIMIT: z
      .string()
      .regex(/^\d+(kb|mb)$/i, 'format attendu : 100kb ou 1mb')
      .default('1mb'),

    // --- Sessions et authentification (Phase 2, SR-AUTH) ---
    /** Cookies `Secure` + préfixe `__Host-`. Par défaut : actif en production uniquement. */
    COOKIE_SECURE: optionalBoolean,
    SESSION_ABSOLUTE_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(10080).default(1440),
    SESSION_IDLE_MINUTES_PRIVILEGED: z.coerce.number().int().min(5).max(1440).default(30),
    REAUTH_WINDOW_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    /** Clé AES-256-GCM des secrets TOTP, 32 octets encodés en base64. */
    MFA_ENCRYPTION_KEY: z
      .string()
      .refine(
        (value) => Buffer.from(value, 'base64').length === 32,
        'doit encoder exactement 32 octets en base64',
      ),
    /** MFA obligatoire pour admin et super_admin. Par défaut : actif en production. */
    MFA_REQUIRED_FOR_PRIVILEGED: optionalBoolean,
    /** Limites de fréquence (fenêtre de 15 minutes sauf mention contraire). */
    RATE_LIMIT_LOGIN_PER_ACCOUNT: z.coerce.number().int().min(1).default(5),
    RATE_LIMIT_LOGIN_PER_IP: z.coerce.number().int().min(1).default(20),
    RATE_LIMIT_REGISTER_PER_IP_HOUR: z.coerce.number().int().min(1).default(5),
    RATE_LIMIT_EMAIL_PER_ACCOUNT_HOUR: z.coerce.number().int().min(1).default(3),

    // --- Emails ---
    WEB_BASE_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: booleanString.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().min(3).default('ItCamp <no-reply@itcamp.local>'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'les cookies doivent être Secure en production',
      });
    }
    if (env.MFA_REQUIRED_FOR_PRIVILEGED === false) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_REQUIRED_FOR_PRIVILEGED'],
        message: 'la MFA des comptes administratifs est obligatoire en production',
      });
    }
    if (!env.WEB_BASE_URL.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEB_BASE_URL'],
        message: 'doit être en HTTPS en production',
      });
    }
    if (env.SESSION_SECRET.toLowerCase().includes('change-me')) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_SECRET'],
        message: 'valeur fictive interdite en production',
      });
    }
    if (env.API_CORS_ORIGINS.some((origin) => origin.startsWith('http://'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['API_CORS_ORIGINS'],
        message: 'les origines doivent être en HTTPS en production',
      });
    }
    if (env.LOG_PRETTY === true) {
      ctx.addIssue({
        code: 'custom',
        path: ['LOG_PRETTY'],
        message: 'les logs doivent rester en JSON en production',
      });
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

/** Cookies sécurisés : valeur explicite, sinon actifs en production. */
export function cookiesAreSecure(config: AppConfig): boolean {
  return config.COOKIE_SECURE ?? config.NODE_ENV === 'production';
}

/** MFA obligatoire pour les rôles administratifs : valeur explicite, sinon active en production. */
export function mfaRequiredForPrivileged(config: AppConfig): boolean {
  return config.MFA_REQUIRED_FOR_PRIVILEGED ?? config.NODE_ENV === 'production';
}

/**
 * Valide l'environnement et renvoie une configuration typée.
 * Le message d'erreur liste les variables fautives sans jamais afficher leurs valeurs.
 */
export function validateEnv(raw: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(racine)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuration invalide — ${details}`);
  }
  return result.data;
}
