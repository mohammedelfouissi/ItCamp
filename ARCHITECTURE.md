# ItCamp — Architecture

Version 0.1 — 2026-12-14

## 1. Principes

- **Monolithe modulaire** pour le cœur métier (`apps/api`, NestJS), découpé en modules de domaine aux frontières explicites.
- **Workers indépendants** (`apps/worker`, BullMQ) pour les traitements lourds : transcodage, antivirus, emails, indexation.
- **Service IA découplé** (`apps/ai-service`, FastAPI) appelé par l'API via HTTP interne, jamais par le navigateur directement. Son absence dégrade uniquement les fonctions IA.
- **API First** : contrat OpenAPI généré par l'API, client TypeScript généré (`packages/api-client`).
- **Security by Design**, **Deny by default**, **Least privilege**.
- Pas de microservices ni de Kubernetes tant qu'un besoin mesuré ne le justifie pas (YAGNI).

## 2. Vue de contexte (C4 niveau 1)

```mermaid
flowchart LR
  V[Visiteur / Apprenant / Formateur / Admin] -->|HTTPS| N[edge : nginx, production]
  N --> W[apps/web : Next.js]
  N -->|URL signées| S[(SeaweedFS, S3)]
  W -->|/api/v1, réseau interne| A[apps/api : NestJS]
  A --> P[(PostgreSQL + pgvector)]
  A --> R[(Redis)]
  A --> S
  A -->|files BullMQ| Q[[Redis]]
  Q --> K[worker : même code que l'API]
  K --> S
  K --> C[ClamAV]
  K --> F[FFmpeg]
  A --> M[Mailpit / SMTP]
  A -->|HTTP interne, délai borné| I[apps/ai-service : FastAPI]
  I --> L[Gemini API / Ollama]
```

Autres vues (cas d'utilisation, composants, séquences) : [docs/architecture/DIAGRAMS.md](docs/architecture/DIAGRAMS.md).

## 3. Structure du monorepo

```text
ItCamp/
├── apps/
│   ├── web/          Next.js (App Router), UI publique, apprenant, formateur, admin
│   ├── api/          NestJS, API REST /api/v1, Prisma
│   ├── worker/       BullMQ workers (Phase 4)
│   └── ai-service/   FastAPI, RAG (Phase 7)
├── packages/
│   ├── config/       tsconfig, eslint, prettier partagés
│   ├── types/        types de domaine partagés
│   ├── validation/   schémas Zod partagés (front + back)
│   ├── ui/           composants du design system (Phase 2+)
│   └── api-client/   client généré depuis OpenAPI (Phase 2+)
├── database/         prisma/schema.prisma, migrations, seeds
├── infrastructure/   docker, nginx, monitoring, backups
├── tests/            integration, e2e, security, performance
├── docs/             architecture (ADR), api, security, database, deployment
└── scripts/          scripts d'exploitation
```

**Écart documenté par rapport au prompt** : le schéma Prisma vit dans `database/prisma/` (et non dans `apps/api`) afin
que l'API, le worker et les seeds partagent une seule source de vérité. Le client généré est consommé par
`apps/api` et `apps/worker`.

## 4. Découpage modulaire de l'API

| Module NestJS | Responsabilité | Phase |
|---------------|----------------|-------|
| `health` | liveness, readiness (DB, Redis) | 1 |
| `config` | configuration validée (Zod) au démarrage | 1 |
| `logging` | Pino, identifiant de corrélation | 1 |
| `prisma` | accès base, cycle de vie | 1 |
| `redis` | client Redis partagé | 1 |
| `auth` | inscription, connexion, sessions, MFA | 2 |
| `users`, `rbac`, `audit` | utilisateurs, rôles, permissions, audit | 2 |
| `catalog` | domaines, catégories, tags, compétences | 3 |
| `courses` | cours, modules, leçons, blocs, versions, publication | 3 |
| `media` | upload, assets, URLs signées | 4 |
| `learning` | inscriptions, progression, notes, favoris | 5 |
| `roadmaps` | parcours, nœuds, arêtes, progression | 5 |
| `assessment` | quiz, exercices, projets, soumissions | 6 |
| `retention` | flashcards, FSRS | 6 |
| `certificates` | génération, vérification, révocation | 6 |
| `search` | recherche plein texte (notifications et discussions : non développées) | 5 |
| `observability` | métriques et traces | 8 |
| `ai` | façade vers ai-service, quotas | 7 |

Règle de dépendance : un module de domaine n'importe que les **services exportés** d'un autre module ; pas
d'accès direct aux tables d'un autre module hors transactions orchestrées par un service applicatif.

Couches internes d'un module : `controller` (HTTP, DTO) → `service` (cas d'usage, règles) → `repository` (Prisma).
Les règles métier pures (progression, scoring, FSRS, détection de cycles) sont des fonctions sans dépendance
d'infrastructure, testées unitairement.

## 5. Flux clés

### 5.1 Requête authentifiée (cible Phase 2)

```mermaid
sequenceDiagram
  participant B as Navigateur
  participant N as Nginx
  participant A as API
  participant R as Redis
  participant P as PostgreSQL
  B->>N: GET /api/v1/courses/:id (cookie __Host-itc_sid)
  N->>A: proxy + X-Request-Id
  A->>R: lookup session (hash du token)
  R-->>A: userId, rôles, expiration
  A->>A: guard RBAC + vérification de propriété
  A->>P: requête paramétrée
  P-->>A: ligne
  A-->>B: 200 JSON (ou 403/404 problem+json)
```

### 5.2 Upload vidéo (cible Phase 4)

```mermaid
sequenceDiagram
  participant B as Navigateur
  participant A as API
  participant S as MinIO (quarantine)
  participant W as Worker
  B->>A: POST /media/uploads (métadonnées)
  A-->>B: URL présignée PUT (courte durée, taille max)
  B->>S: PUT fichier
  B->>A: POST /media/uploads/:id/complete
  A->>W: job scan (BullMQ)
  W->>W: magic bytes, ClamAV, ffprobe
  W->>W: transcodage HLS (renditions ≤ résolution source)
  W->>A: statut AVAILABLE ou QUARANTINED
```

## 6. Choix techniques (résumé des ADR)

Les ADR complets sont dans [docs/architecture/adr](docs/architecture/adr).

| ADR | Décision |
|-----|----------|
| 0001 | Monorepo pnpm workspaces + Turborepo |
| 0002 | TypeScript 6.0 strict (TS 7 natif reporté jusqu'à compatibilité de l'outillage) |
| 0003 | Prisma 7.10 (stable) avec driver adapter `pg`, schéma dans `database/prisma` |
| 0004 | Sessions serveur opaques plutôt que JWT pour le navigateur |
| 0005 | Logs structurés Pino via `nestjs-pino`, corrélation par `X-Request-Id` |
| 0006 | Vitest partout (NestJS 12 est ESM-only), Playwright pour E2E |
| 0007 | Exécution de code des apprenants désactivée par défaut |
| 0008 | Recherche PostgreSQL FTS + pg_trgm, pgvector pour le sémantique |
| 0009 à 0012 | Éditeur par blocs ; médias ; visibilités et index de recherche ; évaluations et certificats |
| 0013 | Assistant IA : droits et quotas dans l'API, modèle sans accès aux données |
| 0014 | Exploitation : compte SQL restreint, métriques et traces, sauvegardes chiffrées |

## 7. Environnements

| Environnement | Hébergement | Données | Particularités |
|---------------|-------------|---------|----------------|
| dev | Docker Compose local | `pnpm demo` (facultatif) | Mailpit, SeaweedFS, comptes de démo aléatoires |
| test (CI) | services GitHub Actions | éphémères | migrations à chaque run |
| staging | à définir (décision humaine) | anonymisées | DAST autorisé |
| production | à définir (décision humaine) | réelles | MFA admin obligatoire, pas de comptes par défaut |

## 8. Dégradation contrôlée

| Dépendance indisponible | Comportement |
|-------------------------|--------------|
| ai-service / LLM | Les endpoints `/ai` renvoient 503 `problem+json` ; le panneau des leçons disparaît si l'assistant est désactivé, sinon un message l'indique |
| Worker / FFmpeg | Les nouvelles vidéos restent `PENDING` ; les vidéos `AVAILABLE` restent lisibles |
| Redis | Readiness KO → l'instance sort du load balancer ; pas de repli silencieux sur une session non vérifiée |
| ClamAV | Les fichiers restent en quarantaine (fail closed) |
