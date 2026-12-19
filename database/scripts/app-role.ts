/**
 * Crée ou met à jour le compte PostgreSQL de l'application (P2-12, ADR-0014) : lecture et écriture des données,
 * sans droit sur le schéma ni modification du journal d'audit. À lancer avec le compte de migration
 * (DATABASE_URL), après chaque migration. Idempotent.
 *
 * Variables : DATABASE_URL (propriétaire), APP_DATABASE_PASSWORD, APP_DATABASE_USER (défaut : itcamp_app).
 */
import { config as loadEnv } from 'dotenv';
import { Client, escapeIdentifier, escapeLiteral } from 'pg';

loadEnv({ path: ['.env', '../.env'], quiet: true });

/** Tables en ajout seul pour l'application, en plus des triggers qui les protègent déjà. */
const APPEND_ONLY = ['audit_logs'];

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const password = process.env.APP_DATABASE_PASSWORD;
  const name = process.env.APP_DATABASE_USER || 'itcamp_app';
  if (!url || !password || password.length < 16) {
    throw new Error('DATABASE_URL et APP_DATABASE_PASSWORD (16 caractères au moins) sont requis');
  }
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw new Error('APP_DATABASE_USER invalide');
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ owner: string; db: string; exists: boolean }>(
      'SELECT current_user AS owner, current_database() AS db, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS exists',
      [name],
    );
    const current = rows[0];
    if (!current) throw new Error('Réponse PostgreSQL inattendue');
    if (current.owner === name)
      throw new Error("À lancer avec le compte de migration, pas celui de l'application");
    const role = escapeIdentifier(name);
    const owner = escapeIdentifier(current.owner);
    const db = escapeIdentifier(current.db);
    await client.query('BEGIN');
    await client.query(
      `${current.exists ? 'ALTER' : 'CREATE'} ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD ${escapeLiteral(password)}`,
    );
    await client.query(`
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      GRANT CONNECT ON DATABASE ${db} TO ${role};
      GRANT USAGE ON SCHEMA public TO ${role};
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role};
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role};
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role};
      ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA public
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role};
      ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA public
        GRANT USAGE, SELECT ON SEQUENCES TO ${role};
      REVOKE ALL ON "_prisma_migrations" FROM ${role};
      REVOKE UPDATE, DELETE ON ${APPEND_ONLY.map((t) => escapeIdentifier(t)).join(', ')} FROM ${role};
    `);
    await client.query('COMMIT');
    console.log(`Compte ${name} prêt : données seulement, aucun droit sur le schéma.`);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(`Échec : ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
