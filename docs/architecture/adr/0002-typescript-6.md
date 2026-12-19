# ADR-0002 — TypeScript 6.0 en mode strict
Statut : accepté — 2026-12-14
## Contexte
Au 2026-12-14, `typescript@latest` est la 7.0 (compilateur natif). Nest CLI, ts-jest et plusieurs plugins ESLint s'appuient sur l'API JS du compilateur.
## Décision
TypeScript 6.0.x, `strict: true`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` non activé (incompatible avec plusieurs bibliothèques). Migration vers TS 7 réévaluée en Phase 8.

Réévaluation du 2026-12-19 : reportée. `typescript-eslint` exige toujours `<6.1.0` alors que TypeScript est en 7.1.2.
## Conséquences
Outillage stable ; pas les gains de vitesse de TS 7 pour l'instant.
