# ItCamp — État du projet

Dernière mise à jour : 2026-12-14 (heure de fin de session). Ce fichier ne contient que des résultats
réellement observés ; rien n'est extrapolé.

## Phase actuelle

**Phase 1 — Fondations : terminée**, à une réserve près : la CI GitHub Actions n'a pas encore été
exécutée, car le dépôt n'a pas de remote.
Prochaine phase : **Phase 2 — Identité et sécurité**.

## Critères de sortie de la Phase 1

| Critère (ROADMAP.md) | Résultat |
|----------------------|----------|
| `pnpm install --frozen-lockfile` OK | ✅ (lockfile généré, installation reproductible localement) |
| Lint, typecheck, tests verts | ✅ voir « Résultats des tests » |
| Migration Prisma appliquée sur PostgreSQL | ✅ `20261214214043_init_identity`, `prisma migrate status` : « Database schema is up to date! » |
| `/api/v1/health/ready` vérifie DB et Redis | ✅ `{"status":"ok","checks":{"database":"up","redis":"up"}}` (API compilée lancée avec Node) |
| Web build OK | ✅ `next build` : routes `/[locale]`, `/[locale]/[...rest]`, proxy i18n |
| `docker compose up` démarre la stack | ✅ `docker compose up --build -d` : exit 0, tous les services sains |
| Workflow CI valide | ⏳ écrit (`.github/workflows/ci.yml`) mais **pas encore exécuté** : aucun remote GitHub configuré |

## Fonctionnalités terminées

- Documents de conception Phase 0 : PROJECT_SPEC, ARCHITECTURE, REQUIREMENTS, SECURITY_REQUIREMENTS,
  THREAT_MODEL (STRIDE, DFD, registre des risques), DATABASE_DESIGN (ERD Mermaid), DESIGN_SYSTEM
  (contrastes calculés), ROADMAP, BACKLOG ; ADR 0001 à 0008.
- Monorepo pnpm + Turborepo ; config partagée TypeScript strict / ESLint (typé) / Prettier.
- `database` : schéma Prisma 7 (users, user_profiles, roles, permissions, user_roles, role_permissions,
  sessions, security_events, audit_logs, application_settings, feature_flags), extensions pgcrypto/citext/pg_trgm,
  contraintes CHECK, **trigger rendant `audit_logs` immuable**, seed idempotent (5 rôles, 21 permissions,
  3 feature flags dont `code_execution=false`).
- `apps/api` (NestJS 12) : `/api/v1` versionné, configuration validée par Zod (refus des secrets fictifs et
  des origines HTTP en production), logs Pino JSON avec redaction et `X-Request-Id` (UUID uniquement),
  erreurs RFC 9457 sans stack trace, Helmet (CSP `default-src 'none'`), CORS en liste blanche, limite de corps
  1 MiB, timeouts HTTP, liveness/readiness, OpenAPI hors production, arrêt propre.
- `apps/web` (Next.js 16) : App Router, next-intl FR (défaut) / EN / AR avec `dir="rtl"`, tokens du design
  system (clair/sombre, `prefers-reduced-motion`, focus visible), lien d'évitement, page d'accueil réelle
  (l'état des services provient de l'API, rien n'est simulé), 404 localisée, en-têtes de sécurité de base.
- Docker : Dockerfiles multi-stage non-root, Compose avec durcissement (`no-new-privileges`, `cap_drop`,
  `read_only`, limites CPU/RAM, ports sur 127.0.0.1, réseaux front/back séparés), service `migrate` dédié.
- `scripts/init-env.mjs` : génère `.env` avec secrets aléatoires, n'écrase jamais un fichier existant.
- CI GitHub Actions + Dependabot.

## Fonctionnalités en cours

Aucune (fin de Phase 1).

## Fonctionnalités restantes

Toutes celles des Phases 2 à 8 (voir [BACKLOG.md](BACKLOG.md)). Prochain incrément : P2-01 à P2-12.

## Décisions techniques (résumé)

| Décision | Raison |
|----------|--------|
| TypeScript 6.0.3 au lieu de 7.0 | Nest CLI (`~6.0.2`), typescript-eslint (`<6.1`) et ts-jest (`<7`) ne supportent pas TS 7 |
| Prisma 7.10.1 au lieu de 8.0 | le tag `latest` npm pointe vers une RC (`8.0.0-rc.43`) |
| Vitest au lieu de Jest pour l'API | Jest échoue sur NestJS 12 (ESM-only) sous Node 22.21 (ADR-0006 révisé) |
| Pas de Nest CLI, build par `tsc` | `@nestjs/schematics` 12 exige Node ≥ 22.22.3 |
| happy-dom au lieu de jsdom | jsdom 31 exige Node ≥ 22.22.2 |
| Override `effect` ≥ 3.22.1 | `@prisma/config` 7.10.1 épingle `effect@3.20.0` (GHSA-7589-6fvf-x4pw, ReDoS, sévérité haute) |
| MinIO reporté à la Phase 4 | l'éditeur ne publie plus d'images communautaires maintenues ; un stockage S3-compatible maintenu sera choisi et documenté par ADR en Phase 4 |
| Schéma Prisma dans `database/` | source unique partagée par API, worker et seeds |

## Commandes exécutées (principales)

```text
npm install -g pnpm@9            # pnpm 9.15.9 (corepack refusé : EPERM sur C:\Program Files\nodejs)
pnpm install / pnpm add ...      # installation des dépendances par workspace
node scripts/init-env.mjs        # .env local avec secrets aléatoires
docker compose up -d postgres redis mailpit
npx prisma migrate dev --name init_identity --create-only   # puis ajout extensions/CHECK/trigger
npx prisma migrate dev           # migration appliquée
pnpm --filter @itcamp/database build && pnpm seed
pnpm format:check | pnpm lint | pnpm typecheck | pnpm test
pnpm --filter @itcamp/api test:e2e
pnpm --filter @itcamp/web build
pnpm audit                        # puis override effect
docker compose build api migrate / docker compose up --build -d
```

## Résultats réels des tests (2026-12-14, Windows 10, Node 22.21.0)

| Suite | Résultat |
|-------|----------|
| `pnpm format:check` | ✅ « All matched files use Prettier code style! » |
| `pnpm lint` (Turborepo, 3 tâches) | ✅ 0 erreur, 0 avertissement |
| `pnpm typecheck` (database, api, web) | ✅ 4 tâches réussies |
| API — tests unitaires Vitest | ✅ 3 fichiers, **17 tests passés** (config, redaction des logs, filtre RFC 9457) |
| API — tests e2e Vitest + Supertest (PostgreSQL et Redis réels) | ✅ 1 fichier, **9 tests passés** : live, ready, en-têtes de sécurité, X-Request-Id anti-forgery, 404 problem+json, 413 corps trop gros, CORS liste blanche, OpenAPI, immutabilité d'`audit_logs` |
| Web — tests Vitest | ✅ 3 fichiers, **10 tests passés** (routing/RTL, cohérence des clés FR/EN/AR, sonde API, badge accessible) |
| `next build` | ✅ |
| `pnpm audit` | ✅ « No known vulnerabilities found » (après override) |
| Gitleaks (local) | ✅ aucun secret dans les fichiers suivis (détections uniquement dans `.env` et `.next/`, ignorés) |
| Semgrep / Trivy | ⏳ configurés en CI, non exécutés localement |

Couverture : non mesurée à ce stade (pas encore de module métier ; objectif 80 % applicable dès la Phase 2).

## Docker

Résultat de `docker compose up --build -d` (2026-12-14) : code de sortie 0.

| Service | État observé |
|---------|--------------|
| postgres, redis, mailpit | running (healthy) |
| migrate | Exited (0) : « 1 migration found… No pending migrations to apply. » |
| api | running (healthy) ; `GET /api/v1/health/ready` → `{"status":"ok","checks":{"database":"up","redis":"up"}}` |
| web | running ; `/fr` → 200 (badge « operational » alimenté par l'API), `/ar` → 200 avec `dir="rtl"`, `/fr/nope` → 404 |

Les conteneurs `api` et `web` s'exécutent avec l'UID 1000 (non-root, vérifié par `id -u`).
Gitleaks (exécuté localement en mode dossier) : 16 détections, **toutes dans des fichiers ignorés par git**
(`.env` local et artefacts `.next/`) ; aucune dans le code source.

## Problèmes rencontrés

1. **Node 22.21.0 trop ancien** pour plusieurs outils récents (`@nestjs/schematics`, `jsdom`, Jest + NestJS 12 ESM).
   Contournements documentés ci-dessus. **Recommandation : installer Node 24 LTS ou ≥ 22.22.3** (installation
   système nécessitant les droits administrateur, laissée à l'utilisateur).
2. `corepack enable` refusé (EPERM) : pnpm installé via `npm install -g`.
3. Conflit ESLint « Cannot redefine plugin @typescript-eslint » entre eslint-config-next et la config partagée :
   résolu en retirant l'instance embarquée par Next.
4. Prisma signale l'absence d'OpenSSL dans `node:22-bookworm-slim` : OpenSSL ajouté à l'image.

## Risques résiduels

| Risque | Niveau | Traitement |
|--------|--------|------------|
| Pas d'authentification ni d'autorisation (aucune route métier encore) | n/a Phase 1 | Phase 2 |
| CSP du frontend partielle (pas de `script-src` à nonce) | Moyen | P2-08 |
| Un seul compte PostgreSQL (pas encore de séparation migrator/app) | Moyen | P2-12 ; le trigger protège déjà `audit_logs` |
| CI jamais exécutée sur GitHub | Moyen | à valider dès l'ajout d'un remote |
| Versions récentes (Next 16, NestJS 12, Prisma 7, ESLint 10) : écosystème jeune | Faible à moyen | Dependabot + tests |
| Node local obsolète (correctifs de sécurité manquants) | Moyen | mise à jour recommandée |
| Pas de licence choisie | — | décision du porteur du projet |

## Prochaine action

Phase 2, dans l'ordre : P2-12 (rôles SQL), P2-05 (RBAC deny-by-default), P2-01/P2-02 (inscription, sessions
`__Host-`), P2-07 (rate limiting), P2-04, P2-03, P2-06 (MFA), P2-08 (CSRF + CSP à nonce), P2-09 (audit chaîné),
P2-10 (tests IDOR/élévation), P2-11 (UI + Playwright/axe).
