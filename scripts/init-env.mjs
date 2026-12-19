#!/usr/bin/env node
// Crée un fichier .env local à partir de .env.example en générant des secrets aléatoires.
// N'écrase jamais un .env existant (utiliser --force en connaissance de cause).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, '.env');
const force = process.argv.includes('--force');

if (existsSync(target) && !force) {
  console.log('.env existe déjà : rien à faire (utiliser --force pour le régénérer).');
  process.exit(0);
}

const secret = (bytes = 24) => randomBytes(bytes).toString('base64url');
const pg = secret();
const redis = secret();
const app = secret();

const content = readFileSync(path.join(root, '.env.example'), 'utf8')
  .replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${pg}`)
  .replace(/^(DATABASE_URL=postgresql:\/\/itcamp:)[^@]*/m, (_m, p1) => `${p1}${pg}`)
  .replace(/^APP_DATABASE_PASSWORD=.*$/m, `APP_DATABASE_PASSWORD=${app}`)
  .replace(/^GRAFANA_ADMIN_PASSWORD=.*$/m, `GRAFANA_ADMIN_PASSWORD=${secret(18)}`)
  .replace(/^BACKUP_PASSPHRASE=.*$/m, `BACKUP_PASSPHRASE=${secret(36)}`)
  .replace(/^REDIS_PASSWORD=.*$/m, `REDIS_PASSWORD=${redis}`)
  .replace(/^(REDIS_URL=redis:\/\/:)[^@]*/m, (_m, p1) => `${p1}${redis}`)
  .replace(/^S3_SECRET_ACCESS_KEY=.*$/m, `S3_SECRET_ACCESS_KEY=${secret()}`)
  .replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret(48)}`)
  .replace(/^MFA_ENCRYPTION_KEY=.*$/m, `MFA_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);

const placeholders = content
  .split(/\r?\n/)
  .filter((line) => !line.trimStart().startsWith('#') && line.includes('change-me'));
if (placeholders.length > 0) {
  console.error('Échec : des valeurs fictives subsistent dans le .env généré.');
  process.exit(1);
}
writeFileSync(target, content, { mode: 0o600 });
console.log('.env généré avec des secrets aléatoires locaux.');
