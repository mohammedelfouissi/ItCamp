import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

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
    LOG_PRETTY: booleanString.optional(),
    TRUST_PROXY: booleanString.default(false),
    HTTP_BODY_LIMIT: z
      .string()
      .regex(/^\d+(kb|mb)$/i, 'format attendu : 100kb ou 1mb')
      .default('1mb'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (/change-me/i.test(env.SESSION_SECRET)) {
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
