# ItCamp — Backlog

Version 0.1 — 2026-12-14. Statuts : `TODO`, `DOING`, `DONE` (vérifié), `BLOCKED`.
Estimation en points relatifs (1, 2, 3, 5, 8, 13).

## Phase 1 — Fondations

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P1-01 | Monorepo pnpm workspaces + Turborepo, scripts racine | 2 | DONE |
| P1-02 | `packages/config` : tsconfig strict, ESLint flat config, Prettier | 3 | DONE |
| P1-03 | `apps/api` NestJS : bootstrap, préfixe `/api/v1`, Helmet, ValidationPipe stricte, Swagger | 5 | DONE |
| P1-04 | Configuration validée par Zod (refus des secrets par défaut en production) | 2 | DONE |
| P1-05 | Logs Pino structurés + `X-Request-Id` + redaction | 2 | DONE |
| P1-06 | Filtre d'erreurs RFC 9457 | 2 | DONE |
| P1-07 | Prisma 7 + PostgreSQL : schéma identité initial, première migration | 5 | DONE |
| P1-08 | Redis : client partagé, health check | 2 | DONE |
| P1-09 | Health / readiness (`/health/live`, `/health/ready`) | 2 | DONE |
| P1-10 | `apps/web` Next.js App Router + Tailwind 4 + tokens du design system | 5 | DONE |
| P1-11 | Docker Compose (postgres, redis, minio, mailpit, api, web) + Dockerfiles non-root | 5 | DONE (MinIO reporté en Phase 4) |
| P1-12 | CI GitHub Actions : install figée, lint, typecheck, tests, build, Gitleaks, audit | 3 | DONE (écrite, à exécuter sur GitHub) |
| P1-13 | Tests unitaires (config, filtre, logger) et e2e API (Supertest) ; tests web (Vitest) | 3 | DONE |
| P1-14 | ADR 0001–0008 | 2 | DONE |

## Phase 2 — Identité et sécurité

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P2-01 | Inscription + vérification email (Mailpit) | 5 | DONE |
| P2-02 | Connexion / déconnexion, sessions Redis + PostgreSQL, cookie `__Host-` | 8 | DONE |
| P2-03 | Gestion des sessions actives, révocation, « tous les appareils » | 3 | DONE |
| P2-04 | Réinitialisation et changement de mot de passe | 5 | DONE |
| P2-05 | RBAC : seeds rôles/permissions, guard global deny-by-default, décorateurs | 8 | DONE |
| P2-06 | MFA TOTP + codes de récupération, réauthentification | 8 | DONE |
| P2-07 | Rate limiting Redis (login, inscription, reset) | 3 | DONE |
| P2-08 | CSRF (Origin + double-submit), CSP web à nonce | 5 | DOING (API faite ; CSP à nonce côté web avec l'UI) |
| P2-09 | Audit chaîné + consultation admin | 5 | DONE (API ; écran admin avec l'UI) |
| P2-10 | Tests de sécurité : IDOR, élévation, énumération, fixation | 5 | DONE |
| P2-11 | UI : pages connexion, inscription, reset, sessions, MFA ; i18n FR/EN/AR | 8 | TODO |
| P2-12 | Séparation des rôles SQL migrator / app | 3 | TODO (reporté : documenté comme risque résiduel) |

## Chaîne logicielle (transverse)

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| SC-01 | Migrer vers pnpm ≥ 10.26 et activer `minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps` ; retirer les exclusions Semgrep correspondantes | 3 | TODO |

## Phases 3 à 8 (épopées)

| Épopée | Phase | Contenu principal |
|--------|-------|-------------------|
| E-CMS | 3 | Catalogue administrable, cours/modules/leçons, éditeur Tiptap par blocs, versions, publication |
| E-MEDIA | 4 | MinIO, URLs présignées, ClamAV, BullMQ, FFmpeg/HLS, lecteur Video.js |
| E-LEARN | 5 | Dashboard, inscription, progression, notes, favoris, recherche, roadmaps React Flow |
| E-ASSESS | 6 | Quiz (11 types), projets, soumissions, FSRS, certificats |
| E-AI | 7 | FastAPI, RAG pgvector, Gemini/Ollama, quotas, tests d'injection |
| E-OPS | 8 | Prometheus/Grafana/OTel, k6, ZAP, Trivy, SBOM, sauvegardes/restauration, docs finales |
| E-DEMO | 3–6 | Parcours original « Python Fundamentals » complet |
