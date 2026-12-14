# Contribuer à ItCamp

1. Node.js ≥ 22.12 (22.22+ ou 24 LTS recommandé), pnpm 9, Docker.
2. `pnpm install`, puis suivre le [README](README.md).
3. Une branche par changement ; commits au format Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`…).
4. Avant toute pull request : `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test` et, si l'API
   est touchée, `pnpm --filter @itcamp/api test:e2e`.
5. Toute nouvelle route API doit avoir : DTO validé, contrôle d'autorisation côté serveur, test du refus d'accès.
6. Tout texte d'interface passe par `apps/web/messages/{fr,en,ar}.json` (test de cohérence des clés).
7. Une décision d'architecture significative fait l'objet d'un ADR dans `docs/architecture/adr`.
8. `any` est interdit sauf justification écrite dans le code ; ne jamais désactiver un test pour faire passer un build.
