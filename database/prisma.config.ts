import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { defineConfig, env } from 'prisma/config';

// .env local du package puis .env racine du monorepo (les variables déjà définies priment).
loadEnv({ path: ['.env', '../.env'], quiet: true });

// DATABASE_URL est lu depuis l'environnement (ou un fichier .env local non versionné).
export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
