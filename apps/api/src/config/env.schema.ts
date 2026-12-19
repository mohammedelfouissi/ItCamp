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
    /** Recherche publique : requêtes par IP et par minute (SR-DOS). */
    RATE_LIMIT_SEARCH_PER_IP_MINUTE: z.coerce.number().int().min(1).default(60),
    /** Écritures de l'espace apprenant (progression, notes, favoris) par compte et par minute. */
    RATE_LIMIT_LEARNING_WRITES_PER_MINUTE: z.coerce.number().int().min(1).default(120),

    // --- Emails ---
    WEB_BASE_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: booleanString.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().min(3).default('ItCamp <no-reply@itcamp.local>'),

    // --- Médias (Phase 4, SR-FILE) : stockage objet compatible S3 (SeaweedFS en local) ---
    /** Point d'accès S3 utilisé par l'API et le worker (réseau interne). */
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).default('http://localhost:8333'),
    /** Point d'accès S3 vu par les navigateurs (URLs présignées). Par défaut : S3_ENDPOINT. */
    S3_PUBLIC_ENDPOINT: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url({ protocol: /^https?$/ }).optional(),
    ),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_ACCESS_KEY_ID: z.string().min(3),
    S3_SECRET_ACCESS_KEY: z.string().min(16, 'doit contenir au moins 16 caractères'),
    S3_BUCKET_QUARANTINE: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]{2,62}$/)
      .default('itcamp-quarantine'),
    S3_BUCKET_MEDIA: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]{2,62}$/)
      .default('itcamp-media'),
    /** Durée de validité des URLs présignées (SR-FILE : 15 minutes au plus). */
    S3_PRESIGN_SECONDS: z.coerce.number().int().min(30).max(900).default(900),
    CLAMAV_HOST: z.string().min(1).default('localhost'),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    CLAMAV_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(120000),
    MEDIA_MAX_VIDEO_MB: z.coerce.number().int().min(1).max(20480).default(2048),
    MEDIA_MAX_IMAGE_MB: z.coerce.number().int().min(1).max(100).default(15),
    MEDIA_MAX_DOCUMENT_MB: z.coerce.number().int().min(1).max(500).default(50),
    MEDIA_MAX_VIDEO_SECONDS: z.coerce.number().int().min(1).max(86400).default(14400),
    FFMPEG_PATH: z.string().min(1).default('ffmpeg'),
    FFPROBE_PATH: z.string().min(1).default('ffprobe'),

    // --- Assistant IA (Phase 7, ADR-0013). Facultatif : sans AI_SERVICE_URL, tout le reste fonctionne. ---
    AI_SERVICE_URL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url({ protocol: /^https?$/ }).optional(),
    ),
    /** Secret partagé avec le service IA (32 caractères au moins). */
    AI_INTERNAL_TOKEN: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().min(32, 'doit contenir au moins 32 caractères').optional(),
    ),
    /** Doit rester inférieur au délai du proxy web pour les routes IA (120 s). */
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(107_000).default(105_000),
    /** Quotas glissants sur 24 heures, par compte. */
    AI_DAILY_REQUESTS_PER_USER: z.coerce.number().int().min(1).default(40),
    AI_DAILY_TOKENS_PER_USER: z.coerce.number().int().min(1000).default(150_000),
    /** Budget global par mois civil (UTC), indexation comprise. */
    AI_MONTHLY_TOKEN_BUDGET: z.coerce.number().int().min(1000).default(5_000_000),
    RATE_LIMIT_AI_PER_MINUTE: z.coerce.number().int().min(1).default(6),
    /**
     * Distance cosinus au-delà de laquelle un passage est jugé hors sujet. Mesuré avec gemini-embedding-2 sur un petit
     * jeu d'essai : bons passages sous 0,32, questions hors sujet au-dessus de 0,45. À recalibrer pour un autre modèle.
     */
    AI_MAX_DISTANCE: z.coerce.number().min(0.05).max(2).default(0.4),

    /** Port interne des métriques Prometheus (/metrics). Vide = désactivé. Ne jamais le publier. */
    METRICS_PORT: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.coerce.number().int().min(1).max(65535).optional(),
    ),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),
  })
  .superRefine((env, ctx) => {
    if (env.AI_SERVICE_URL && !env.AI_INTERNAL_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_INTERNAL_TOKEN'],
        message: 'requis quand AI_SERVICE_URL est défini',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.AI_INTERNAL_TOKEN?.toLowerCase().includes('change-me')) {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_INTERNAL_TOKEN'],
        message: 'valeur fictive interdite en production',
      });
    }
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
    if (env.S3_SECRET_ACCESS_KEY.toLowerCase().includes('change-me')) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_SECRET_ACCESS_KEY'],
        message: 'valeur fictive interdite en production',
      });
    }
    if (!(env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT).startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_PUBLIC_ENDPOINT'],
        message: 'doit être en HTTPS en production',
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
