# ADR-0003 — Prisma 7.10 avec driver adapter pg
Statut : accepté — 2026-12-14
## Contexte
Le tag `latest` de Prisma pointe vers une 8.0 RC. Le brief impose des versions stables.
## Décision
Prisma 7.10.1 (dernière stable), générateur `prisma-client` avec sortie explicite, `@prisma/adapter-pg`, `prisma.config.ts`. Schéma unique dans `database/prisma` partagé par l'API et le worker. Migrations versionnées (`prisma migrate`), jamais `db push` hors prototype local.
## Conséquences
Pool de connexions géré par `pg`. Requêtes SQL brutes uniquement via template tags.
