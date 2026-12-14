import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

export * from '../generated/prisma/client';

export interface DatabaseClientOptions {
  /** URL de connexion PostgreSQL (jamais journalisée). */
  connectionString: string;
  /** Nombre maximal de connexions du pool `pg`. */
  maxConnections?: number;
  /** Timeout appliqué à chaque requête SQL, en millisecondes. */
  statementTimeoutMs?: number;
}

/**
 * Crée un client Prisma 7 adossé au driver adapter `pg`.
 * Le pool est borné et un `statement_timeout` protège contre les requêtes excessivement coûteuses.
 */
export function createPrismaClient(options: DatabaseClientOptions): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 10,
    statement_timeout: options.statementTimeoutMs ?? 5000,
    connectionTimeoutMillis: 5000,
  });
  return new PrismaClient({ adapter });
}
