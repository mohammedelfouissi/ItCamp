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
| P2-08 | CSRF (Origin + double-submit), CSP web à nonce | 5 | DONE |
| P2-09 | Audit chaîné + consultation admin | 5 | DONE |
| P2-10 | Tests de sécurité : IDOR, élévation, énumération, fixation | 5 | DONE |
| P2-11 | UI : pages connexion, inscription, reset, sessions, MFA ; i18n FR/EN/AR | 8 | DONE |
| P2-12 | Séparation des rôles SQL migrator / app | 3 | DONE (Phase 8, ADR-0014) |

## Phase 3 — Catalogue et contenus

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P3-01 | Modèle de données : domaines, catégories, tags, cours, modules, leçons, versions, publications, parcours ; contraintes CHECK et triggers « ajout seul » | 8 | DONE |
| P3-02 | Package partagé `@itcamp/content` : 30 types de blocs validés, texte en ligne sans HTML, Markdown, règles de workflow | 8 | DONE |
| P3-03 | API atelier : cours, modules, leçons, réordonnancement, verrou optimiste, historique et restauration, export | 8 | DONE |
| P3-04 | Workflow brouillon → relecture → approbation → programmation/publication → archivage, quatre yeux, instantané publié | 8 | DONE |
| P3-05 | Catalogue public (filtres, pagination), fiche de cours, lecture des leçons, parcours | 5 | DONE |
| P3-06 | Éditeur de leçons par blocs (sauvegarde auto, annuler/rétablir, conflits, versions, import/export Markdown) — ADR-0009 | 13 | DONE |
| P3-07 | Administration de la taxonomie et des parcours (auditée) | 5 | DONE |
| P3-08 | Tests : 12 e2e API (IDOR, workflow, conflits, append-only), 5 unitaires web (rendu sûr), Playwright + axe du parcours éditorial complet FR/AR | 5 | DONE |
| P3-09 | Visibilités PRIVATE/RESTRICTED et inscription aux cours | 3 | DONE (Phase 5, P5-02) |
| P3-10 | Recherche plein texte du catalogue (ADR-0008) | 5 | DONE (Phase 5, P5-06 ; le filtre `q` du catalogue reste un `contains`) |
| P3-11 | Compétences, prérequis entre cours, roadmaps (nœuds/arêtes) prévus au DATABASE_DESIGN | 5 | DONE pour prérequis et roadmaps (P5-07) ; compétences : TODO (P5-11) |

## Phase 4 — Médias

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P4-01 | Modèle de données : médias, rendus, chapitres, sous-titres, jobs ; contraintes CHECK (clés objet, sha256, tailles) | 5 | DONE |
| P4-02 | Stockage S3 SeaweedFS (ADR-0010), buckets privés quarantaine/médias, URLs présignées ≤ 15 min liées au type et à la taille | 5 | DONE |
| P4-03 | Analyse : ClamAV avant tout, type réel par octets magiques, quarantaine + événement de sécurité + audit | 8 | DONE |
| P4-04 | Worker BullMQ + FFmpeg : images ré-encodées sans métadonnées, vidéos HLS 360/720/1080 + affiche, nettoyage des envois abandonnés | 8 | DONE |
| P4-05 | API médias : envoi, fin d'envoi, liste, détail, renommage, suppression (refusée si utilisé), chapitres, sous-titres WebVTT, lecture HLS signée | 8 | DONE |
| P4-06 | Blocs vidéo, image, fichier, YouTube/Vimeo (liste blanche, sans requête serveur) ; contrôle à la relecture/publication | 5 | DONE |
| P4-07 | Web : médiathèque (progression, suivi, chapitres, sous-titres), lecteur hls.js accessible, CSP élargie au seul stockage | 8 | DONE |
| P4-08 | Tests : 9 e2e API médias (dont 2 FFmpeg, obligatoires en CI), unitaires web, Playwright du parcours médias | 5 | DONE |
| P4-09 | Transcriptions automatiques (prévu avec l'IA, Phase 7) | 5 | TODO |
| P4-10 | Quotas de stockage par formateur et tableau d'administration de la quarantaine | 3 | TODO |

## Phase 5 — Expérience apprenant

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P5-01 | Modèle : inscriptions, progression par leçon, notes, collections, favoris, arêtes de roadmap, documents de recherche ; contraintes CHECK, trigger tsvector, `pg_trgm` | 8 | DONE |
| P5-02 | Visibilités (ADR-0011) : PUBLIC, UNLISTED, RESTRICTED (sommaire public, leçons aux inscrits), PRIVATE (404 sauf inscrits) ; accès accordé/retiré par l'équipe du cours, audité | 5 | DONE |
| P5-03 | Inscription, désinscription, progression (part lue, position vidéo, leçon terminée), achèvement du cours, tableau de bord « Reprendre » | 8 | DONE |
| P5-04 | Notes privées ancrées (cours, leçon, section, instant vidéo), recherche, export Markdown/JSON | 5 | DONE |
| P5-05 | Favoris (cours ou leçon) et collections | 3 | DONE |
| P5-06 | Recherche globale filtrée par permissions : plein texte FR/EN + trigrammes, extraits sans HTML, limite par IP | 8 | DONE |
| P5-07 | Roadmaps : dépendances entre cours d'un parcours sans cycle, ordre topologique, React Flow + liste accessible, éditeur admin souris et clavier | 8 | DONE |
| P5-08 | Web : pages cours, leçon (suivi, reprise vidéo multi-appareils, notes), tableau de bord, notes, favoris, recherche, parcours ; FR/EN/AR | 13 | DONE |
| P5-09 | Tests : 7 e2e API (IDOR notes/favoris, visibilités, cycles, recherche), unitaires, Playwright du parcours apprenant avec axe et CSP | 5 | DONE |
| P5-10 | Recherche : sélection de la langue par requête, synonymes, recherche dans les notes en plein texte | 3 | TODO |
| P5-11 | Compétences et objectifs rattachés aux cours | 5 | TODO |

## Phase 6 — Évaluation et mémorisation

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P6-01 | Modèle : banque de questions, quiz, tentatives figées, réponses, devoirs, soumissions, corrections en ajout seul, decks, cartes FSRS, révisions, réglage et certificats, révocations ; 28 CHECK, index unique partiel « une tentative en cours », 2 triggers append-only | 8 | DONE |
| P6-02 | 11 types de questions (schéma strict zod, vue publique sans clé, correction automatique avec points partiels) dans `@itcamp/content` | 8 | DONE |
| P6-03 | Quiz : temps limite contrôlé par le serveur, tentatives limitées, mélange (crypto), seuil, politique d'affichage des corrigés, historique, analyse par difficulté et leçons à revoir | 8 | DONE |
| P6-04 | Correction manuelle (questions ouvertes, code, étude de cas), barème borné, commentaire, audit | 5 | DONE |
| P6-05 | Exercices, labs et projets : lien GitHub vérifié sans requête serveur, PDF passé par ClamAV, grille d'évaluation, décision, historique des corrections | 8 | DONE |
| P6-06 | Flashcards : decks privés, lien optionnel à un cours, FSRS côté serveur (ts-fsrs), file de révision, statistiques de mémorisation réelles | 5 | DONE |
| P6-07 | Certificats internes : conditions (cours terminé, quiz requis réussis), PDF avec QR code vectoriel, vérification publique limitée par IP, révocation définitive (admin, MFA) | 8 | DONE |
| P6-08 | Statistiques pédagogiques de l'équipe du cours : achèvement, tentatives, réussite par question, rendus à évaluer | 3 | DONE |
| P6-09 | Web : passage de quiz accessible, résultats, devoirs, révisions, certificats, page de vérification ; atelier (banque, quiz, devoirs, correction, statistiques) ; FR/EN/AR | 13 | DONE |
| P6-10 | Tests : 8 e2e API (fuite des corrigés, score non falsifiable, IDOR, temps limite, certificats), unitaires, Playwright avec axe et CSP | 5 | DONE |
| P6-11 | Éditeur de questions par formulaires dédiés (aujourd'hui : spécification JSON validée par le serveur, avec modèles) | 5 | TODO |
| P6-12 | Réémission d'un certificat après révocation (aujourd'hui impossible : un certificat par apprenant et par cours) et noms en écritures non latines (police embarquée) | 3 | TODO |
| P6-13 | Limite par IP de la vérification publique : transmettre l'IP du visiteur quand la page est rendue par le serveur web (aujourd'hui l'IP vue est celle du serveur web, limite partagée) | 2 | TODO |
| P6-14 | Exécution de code des exercices dans un bac à sable (ADR-0007), génération de cartes par IA (Phase 7) | — | TODO |

## Phase 7 — Assistant IA

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P7-01 | Service FastAPI interne, fournisseurs Gemini et Ollama, secret partagé, délais et relances bornés | 8 | DONE |
| P7-02 | Index pgvector tenu par la transaction de publication, vecteurs calculés par le worker, reprise des anciens cours | 8 | DONE |
| P7-03 | Assistant : question, résumé, exercices, explication d'erreur, plan de révision selon les erreurs réelles, niveau, sources | 8 | DONE |
| P7-04 | Droits vérifiés avant l'appel au modèle, conversations privées et supprimables | 5 | DONE |
| P7-05 | Brouillons de questions et de flashcards soumis à relecture | 5 | DONE |
| P7-06 | Quotas, budget mensuel, interrupteur administrateur, consommation agrégée | 5 | DONE |
| P7-07 | Web FR/EN/AR : page Assistant, panneau de leçon, relecture, administration | 8 | DONE |
| P7-08 | Recommandation de cours dédiée (aujourd'hui : les sources citées renvoient aux cours) | 3 | TODO |
| P7-09 | Transcription des vidéos et indexation des sous-titres | 8 | TODO |
| P7-10 | Jeu d'évaluation du RAG avec de vrais cours, recalibrage de `AI_MAX_DISTANCE` | 5 | TODO |
| P7-11 | Exclure un cours de l'indexation par un fournisseur externe | 3 | TODO |

## Phase 8 — Industrialisation

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| P8-01 | Compte SQL restreint (P2-12), verrou sur le dernier super administrateur, suspension d'un compte | 5 | DONE |
| P8-02 | Métriques, alertes, tableau de bord, traces sans données personnelles | 8 | DONE |
| P8-03 | Sauvegarde chiffrée, restauration vérifiée sur un serveur neuf | 8 | DONE |
| P8-04 | Test de charge k6 et optimisations ; deux instances d'API | 8 | DONE (objectifs tenus à 100 utilisateurs, pas à 500) |
| P8-05 | Analyse ZAP et corrections | 5 | DONE |
| P8-06 | Accessibilité automatique de toutes les pages, vitesse des pages | 5 | DONE |
| P8-07 | Configuration HTTPS de production, essayée en local | 5 | DONE |
| P8-08 | Guides, rapports, réponse aux incidents, limitations | 5 | DONE |
| P8-09 | Revue avec lecteur d'écran par une personne | 3 | TODO |
| P8-10 | Archivage WAL pour un RPO d'une heure, copie hors site | 5 | TODO (dépend de l'hébergement) |
| P8-11 | Destinataire des alertes, mesure des utilisateurs réels | 3 | TODO (dépend de l'hébergement) |
| P8-12 | Suppression de compte et export complet par l'utilisateur | 5 | TODO |
| P8-13 | Rotation progressive de `MFA_ENCRYPTION_KEY` | 3 | TODO |

## Chaîne logicielle (transverse)

| ID | Élément | Pts | Statut |
|----|---------|-----|--------|
| SC-01 | Migrer vers pnpm ≥ 10.26 et activer `minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps` ; retirer les exclusions Semgrep correspondantes | 3 | TODO |

## Phases 3 à 8 (épopées)

| Épopée | Phase | Contenu principal |
|--------|-------|-------------------|
| E-CMS | 3 | Catalogue administrable, cours/modules/leçons, éditeur par blocs (ADR-0009), versions, publication |
| E-MEDIA | 4 | SeaweedFS (S3), URLs présignées, ClamAV, BullMQ, FFmpeg/HLS, lecteur hls.js (ADR-0010) |
| E-LEARN | 5 | Dashboard, inscription, progression, notes, favoris, recherche, roadmaps React Flow |
| E-ASSESS | 6 | Quiz (11 types), projets, soumissions, FSRS, certificats |
| E-AI | 7 | FastAPI, RAG pgvector, Gemini/Ollama, quotas, tests d'injection |
| E-OPS | 8 | Prometheus/Grafana/OTel, k6, ZAP, Trivy, SBOM, sauvegardes/restauration, docs finales |
| E-DEMO | 3–6 | Parcours original « Python Fundamentals » complet : DONE (Phase 8, `pnpm demo`) |
