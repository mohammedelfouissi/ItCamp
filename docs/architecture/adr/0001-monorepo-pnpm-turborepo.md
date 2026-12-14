# ADR-0001 — Monorepo pnpm workspaces + Turborepo
Statut : accepté — 2026-12-14
## Contexte
Plusieurs applications (web, api, worker, ai-service) partagent types, schémas de validation et configuration.
## Décision
pnpm workspaces (lockfile strict, store dédupliqué, `--frozen-lockfile` en CI) + Turborepo pour l'orchestration et le cache des tâches `lint`, `typecheck`, `test`, `build`. Le service Python (`apps/ai-service`) reste hors du graphe pnpm et a son propre outillage (Phase 7).
## Conséquences
+ Une seule installation, builds incrémentaux. − pnpm doit être installé (npm i -g pnpm ou corepack).
