# ADR-0006 — Outillage de test

Statut : accepté — 2026-12-14 (révisé le même jour, voir « Révision »)

## Décision

- **Vitest** pour tous les tests unitaires et d'intégration TypeScript : `apps/api` (avec `@nestjs/testing` + Supertest), `apps/web` (Testing Library, environnement happy-dom) et `packages/*`.
- E2E navigateur : Playwright + axe-core (Phase 2+). Performance : k6 (Phase 8).

## Révision (2026-12-14)

La décision initiale prévoyait Jest pour NestJS. NestJS 12 est publié en ESM uniquement ; Jest 30 ne
charge ces modules depuis du CommonJS qu'à partir de Node 24.9 (`require(esm)` dans le runtime Jest).
Le poste de développement exécute Node 22.21 : la suite Jest échouait au chargement de `@nestjs/common`
(erreur « Must use import to load ES Module », consignée dans PROJECT_STATUS.md).
Vitest gère l'ESM nativement, et Vite 8 (oxc) respecte `emitDecoratorMetadata`, nécessaire à
l'injection de dépendances NestJS ; c'est aussi le choix du gabarit ESM officiel de NestJS 12.
Les 9 tests e2e (DI réelle, PostgreSQL et Redis réels) passent avec Vitest.

## Conséquences

+ Un seul runner dans tout le monorepo, ESM natif.
− `jsdom` 31 exige Node ≥ 22.22.2 : happy-dom est utilisé pour le web tant que Node n'est pas mis à jour.
