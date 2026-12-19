# ItCamp

> **Learn. Build. Master.** — Plateforme de formation professionnelle (LMS, CMS pédagogique, roadmaps,
> évaluation, révision espacée, assistant IA optionnel).

Comptes, catalogue, médias, progression, évaluations, certificats internes et assistant IA sont en place. Voir [PROJECT_STATUS.md](PROJECT_STATUS.md) pour l'état réel et vérifié.

## Démarrage rapide (Docker)

Prérequis : Docker Desktop (ou Docker Engine + Compose v2), Node.js ≥ 22.12 pour le script d'initialisation.

```bash
node scripts/init-env.mjs        # crée .env avec des secrets aléatoires locaux (n'écrase rien)
docker compose up --build -d     # base, migrations et rôles, stockage, antivirus, API, worker, web
```

| Service | URL locale |
|---------|-----------|
| Web | http://localhost:3000 |
| API (readiness) | http://localhost:4000/api/v1/health/ready |
| Documentation OpenAPI (hors production) | http://localhost:4000/api/docs |
| Mailpit (emails de développement) | http://localhost:8025 |

Tous les ports sont liés à `127.0.0.1`.

### Parcours de démonstration

```bash
pnpm install && pnpm build       # l'attribution des rôles utilise l'API compilée
pnpm demo                        # « Python Fundamentals » : 3 cours, quiz, projets, flashcards
```

Réservé à un environnement local. Les mots de passe des quatre comptes de démonstration sont tirés au hasard et écrits
dans `.env.demo`, ignoré par Git.

### Supervision et sauvegarde (facultatif)

```bash
docker compose --profile monitoring up -d           # Prometheus :9090, Grafana :3001, Jaeger :16686
docker compose --profile ops run --rm backup        # sauvegarde chiffrée
```

## Assistant IA (facultatif)

Sans configuration, l'assistant est désactivé et tout le reste fonctionne.

1. Dans `.env` : `AI_INTERNAL_TOKEN` (`openssl rand -hex 32`), `AI_DOCKER_URL=http://ai-service:8000` et
   `AI_GEMINI_API_KEY` (clé créée sur https://aistudio.google.com/apikey).
2. `docker compose --profile ai up --build -d`
3. Un administrateur active l'assistant dans « Administration ». L'indexation des cours démarre dans la minute.

Avec Gemini, les questions et les cours publiés sont envoyés à Google ; l'offre gratuite autorise Google à s'en servir
pour améliorer ses produits. Pour des modèles locaux (machine puissante) : `AI_PROVIDER=ollama`, profils `ai` et
`ai-local`, puis `docker compose exec ollama ollama pull gemma3:4b` et `… pull embeddinggemma`. Voir
[ADR-0013](docs/architecture/adr/0013-ai-assistant.md).

## Développement sans conteneur applicatif

```bash
pnpm install
docker compose up -d postgres redis mailpit
pnpm --filter @itcamp/database build   # génère le client Prisma
pnpm db:migrate                        # applique les migrations
pnpm db:seed                           # rôles, permissions, feature flags
pnpm db:app-role                       # compte SQL restreint de l'application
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
pnpm --filter @itcamp/web test:e2e     # parcours navigateur, accessibilité, vitesse des pages
pnpm build
```

## Structure

```text
apps/api        API NestJS 12 (/api/v1)
apps/ai-service Service IA FastAPI (interne)
apps/web        Next.js 16 (App Router), i18n FR/EN/AR
database        Schéma Prisma 7, migrations, seeds
packages/config TypeScript, ESLint et Prettier partagés
infrastructure  Dockerfiles, nginx, supervision, sauvegardes
tests           Charge (k6) et sécurité (ZAP)
docs            ADR, guides, exploitation, rapports
```

## Documentation

| Pour | Document |
|---|---|
| Utiliser | guides [apprenant](docs/guides/APPRENANT.md), [formateur](docs/guides/FORMATEUR.md), [administrateur](docs/guides/ADMINISTRATEUR.md) |
| Intégrer | [API](docs/api/README.md) |
| Exploiter | [mise en production](docs/operations/PRODUCTION.md), [sauvegarde et restauration](docs/operations/BACKUP.md), [pannes](docs/operations/RUNBOOK.md), [incidents](docs/operations/INCIDENTS.md) |
| Évaluer | rapports [tests](docs/reports/TESTS.md), [sécurité](docs/reports/SECURITY.md), [performance](docs/reports/PERFORMANCE.md), [accessibilité](docs/reports/ACCESSIBILITY.md) ; [limitations](docs/LIMITATIONS.md) |

### Conception

[PROJECT_SPEC](PROJECT_SPEC.md) · [ARCHITECTURE](ARCHITECTURE.md) · [REQUIREMENTS](REQUIREMENTS.md) ·
[SECURITY_REQUIREMENTS](SECURITY_REQUIREMENTS.md) · [THREAT_MODEL](THREAT_MODEL.md) ·
[DATABASE_DESIGN](DATABASE_DESIGN.md) · [DESIGN_SYSTEM](DESIGN_SYSTEM.md) · [ROADMAP](ROADMAP.md) ·
[BACKLOG](BACKLOG.md) · [ADR](docs/architecture/adr) · [SECURITY](SECURITY.md) · [CONTRIBUTING](CONTRIBUTING.md)

## Licence

Non définie à ce stade : le choix de la licence appartient au porteur du projet.
