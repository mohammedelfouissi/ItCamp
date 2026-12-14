# ItCamp

> **Learn. Build. Master.** — Plateforme de formation professionnelle (LMS, CMS pédagogique, roadmaps,
> évaluation, révision espacée, assistant IA optionnel).

**État actuel : Phase 1 (fondations).** Les fonctionnalités métier (comptes, cours, quiz…) arrivent à
partir de la Phase 2. Voir [PROJECT_STATUS.md](PROJECT_STATUS.md) pour l'état réel et vérifié.

## Démarrage rapide (Docker)

Prérequis : Docker Desktop (ou Docker Engine + Compose v2), Node.js ≥ 22.12 pour le script d'initialisation.

```bash
node scripts/init-env.mjs        # crée .env avec des secrets aléatoires locaux (n'écrase rien)
docker compose up --build -d     # PostgreSQL, Redis, Mailpit, migrations, API, web
```

| Service | URL locale |
|---------|-----------|
| Web | http://localhost:3000 |
| API (readiness) | http://localhost:4000/api/v1/health/ready |
| Documentation OpenAPI (hors production) | http://localhost:4000/api/docs |
| Mailpit (emails de développement) | http://localhost:8025 |

Tous les ports sont liés à `127.0.0.1`.

## Développement sans conteneur applicatif

```bash
pnpm install
docker compose up -d postgres redis mailpit
pnpm --filter @itcamp/database build   # génère le client Prisma
pnpm db:migrate                        # applique les migrations
pnpm db:seed                           # rôles, permissions, feature flags
pnpm --filter @itcamp/api dev          # compilation continue de l'API (terminal 1)
pnpm --filter @itcamp/api start:dev    # exécution de l'API avec rechargement (terminal 2)
pnpm --filter @itcamp/web dev          # Next.js (terminal 3)
```

## Qualité

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test                              # tests unitaires (API + web)
pnpm --filter @itcamp/api test:e2e     # tests e2e API sur PostgreSQL et Redis réels
pnpm build
```

## Structure

```text
apps/api        API NestJS 12 (/api/v1)
apps/web        Next.js 16 (App Router), i18n FR/EN/AR
database        Schéma Prisma 7, migrations, seeds
packages/config TypeScript, ESLint et Prettier partagés
infrastructure  Dockerfiles
docs            ADR et documentation
```

## Documentation de conception

[PROJECT_SPEC](PROJECT_SPEC.md) · [ARCHITECTURE](ARCHITECTURE.md) · [REQUIREMENTS](REQUIREMENTS.md) ·
[SECURITY_REQUIREMENTS](SECURITY_REQUIREMENTS.md) · [THREAT_MODEL](THREAT_MODEL.md) ·
[DATABASE_DESIGN](DATABASE_DESIGN.md) · [DESIGN_SYSTEM](DESIGN_SYSTEM.md) · [ROADMAP](ROADMAP.md) ·
[BACKLOG](BACKLOG.md) · [ADR](docs/architecture/adr) · [SECURITY](SECURITY.md) · [CONTRIBUTING](CONTRIBUTING.md)

## Licence

Non définie à ce stade : le choix de la licence appartient au porteur du projet.
