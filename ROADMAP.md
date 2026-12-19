# ItCamp — Roadmap

Version 0.1 — 2026-12-14. Une phase n'est déclarée terminée que si **tous** ses critères de sortie sont vérifiés
et consignés dans [PROJECT_STATUS.md](PROJECT_STATUS.md). Aucune date n'est promise : l'ordre et les critères le sont.

Contrôles communs de fin de phase : lint, type checking, tests, vérification fonctionnelle, vérification des
permissions, correction des erreurs, mise à jour de la documentation et du backlog, risques résiduels, rapport de validation.

| Phase | Contenu | Critères de sortie |
|-------|---------|--------------------|
| **0 — Analyse et conception** | Spécification, exigences, architecture, ADR, modèle de données, threat model, design system, backlog | Les 10 documents existent ; ADR initiaux rédigés ; ambiguïtés listées avec décision |
| **1 — Fondations** | Monorepo pnpm/Turborepo, TS strict, Next.js, NestJS, Prisma + PostgreSQL, Redis, Docker Compose, CI, logs Pino, premiers tests | `pnpm install --frozen-lockfile` OK ; lint, typecheck, tests verts ; migration Prisma appliquée sur PostgreSQL ; `/api/v1/health/ready` vérifie DB et Redis ; web build OK ; `docker compose up` démarre la stack ; workflow CI valide |
| **2 — Identité et sécurité** | Auth, sessions, utilisateurs, RBAC, MFA, headers HTTP, CSRF, audit, rate limiting, tests de sécurité | Tests d'accès horizontaux/verticaux verts ; MFA fonctionnelle ; audit chaîné ; design system de base + i18n FR/EN/AR |
| **3 — CMS pédagogique** | Domaines, catégories, parcours, cours, modules, leçons, éditeur par blocs, articles, publication, versionnement | Un admin crée un parcours complet ; restauration de version testée ; XSS stockée testée |
| **4 — Médias** | Stockage objet, upload sécurisé, ClamAV, workers, FFmpeg, HLS, sous-titres, lecteur | Fichier EICAR mis en quarantaine ; vidéo transcodée et lue ; URL signée expirée refusée |
| **5 — Expérience apprenant** | Dashboard, catalogue, inscription, consultation, progression, notes, favoris, recherche, roadmaps | Progression persistante ; recherche filtrée par permissions ; roadmap sans cycle |
| **6 — Évaluation et mémorisation** | Quiz, exercices, projets, soumissions, flashcards FSRS, certificats, statistiques | Scores serveur testés ; réponses jamais exposées ; FSRS testé ; certificat vérifiable |
| **7 — IA** | FastAPI, extraction, embeddings, pgvector, RAG, assistant, génération, sécurité IA | Réponses avec sources ; tests d'injection ; 503 propre si indisponible |
| **8 — Industrialisation** | Monitoring, OpenTelemetry, k6, ZAP, axe, sauvegardes, CI/CD complète, docs | Rapports performance/sécurité/accessibilité ; restauration testée ; limitations documentées |

```mermaid
gantt
  dateFormat  X
  axisFormat  %s
  section Fondations
  Phase 0 :done, p0, 0, 1
  Phase 1 :done, p1, 1, 2
  section Cœur
  Phase 2 :done, p2, 2, 3
  Phase 3 :done, p3, 3, 4
  Phase 4 :done, p4, 4, 5
  section Valeur apprenant
  Phase 5 :done, p5, 5, 6
  Phase 6 :done, p6, 6, 7
  Phase 7 :done, p7, 7, 8
  section Production
  Phase 8 :done, p8, 8, 9
```

La mise en production nécessite une validation humaine explicite (sécurité, infrastructure, confidentialité).
