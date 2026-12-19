# ItCamp — Exigences

Version 0.1 — 2026-12-14. Identifiants stables : `FR-<domaine>-<n>` (fonctionnel), `NFR-<n>` (non fonctionnel).
Priorité MoSCoW : **M** (Must), **S** (Should), **C** (Could). La phase indique quand l'exigence est implémentée.

## 1. Exigences fonctionnelles

### 1.1 Identité et comptes (Phase 2)

| ID | Exigence | Prio |
|----|----------|------|
| FR-AUTH-1 | Inscription email + mot de passe, vérification de l'email par lien à usage unique (24 h) | M |
| FR-AUTH-2 | Connexion, déconnexion, session serveur dans un cookie `__Host-` HttpOnly Secure SameSite=Lax | M |
| FR-AUTH-3 | Réinitialisation de mot de passe par token à usage unique (30 min), révocation des autres sessions | M |
| FR-AUTH-4 | Liste et révocation des sessions actives, « déconnecter tous les appareils » | M |
| FR-AUTH-5 | MFA TOTP + 10 codes de récupération hachés ; obligatoire pour les rôles administratifs en production | M |
| FR-AUTH-6 | Limitation des tentatives par IP et par compte, réponses non énumérantes | M |
| FR-AUTH-7 | Notification de connexion inhabituelle (nouvel appareil/pays) | S |
| FR-AUTH-8 | Export des données personnelles (JSON) et suppression du compte | M |
| FR-AUTH-9 | OAuth 2.0 / OIDC (option, RFC 9700) | C |
| FR-AUTH-10 | Passkeys WebAuthn (option) | C |

### 1.2 Rôles et autorisations (Phase 2)

| ID | Exigence | Prio |
|----|----------|------|
| FR-RBAC-1 | Rôles : visitor (implicite), learner, instructor, editor, admin, super_admin | M |
| FR-RBAC-2 | Permissions granulaires `ressource:action` (ex. `course:publish`), associées aux rôles en base | M |
| FR-RBAC-3 | Vérification de propriété (ex. un formateur ne modifie que ses cours) en plus du RBAC | M |
| FR-RBAC-4 | Toute opération est autorisée côté serveur ; refus par défaut | M |
| FR-RBAC-5 | Seul super_admin attribue admin/super_admin ; chaque changement est audité | M |

### 1.3 Organisation pédagogique et CMS (Phase 3)

| ID | Exigence | Prio |
|----|----------|------|
| FR-CMS-1 | Hiérarchie Domaine → Sous-domaine → Parcours → Cours → Module → Leçon → Blocs | M |
| FR-CMS-2 | Un cours peut appartenir à plusieurs parcours sans duplication | M |
| FR-CMS-3 | Métadonnées de cours complètes (titre, slug unique, niveaux, langue, objectifs, prérequis, durée, visibilité, statut, version…) | M |
| FR-CMS-4 | Statuts : DRAFT, IN_REVIEW, APPROVED, SCHEDULED, PUBLISHED, ARCHIVED avec transitions contrôlées | M |
| FR-CMS-5 | Visibilités : PUBLIC, PRIVATE, UNLISTED, RESTRICTED | M |
| FR-CMS-6 | Réordonnancement modules/leçons par glisser-déposer **et** au clavier | M |
| FR-CMS-7 | Éditeur par blocs (≥ 28 types listés), schéma validé par type | M |
| FR-CMS-8 | Autosave, undo/redo, historique et restauration de versions, détection de conflits (version optimiste) | M |
| FR-CMS-9 | Import Markdown, export Markdown et JSON | S |
| FR-CMS-10 | Publication différée | S |
| FR-CMS-11 | Domaines, catégories et tags entièrement administrables (aucune catégorie codée en dur) | M |

### 1.4 Médias, articles, ressources (Phases 3–4)

| ID | Exigence | Prio |
|----|----------|------|
| FR-MED-1 | Upload vidéo via URL présignée, quarantaine, scan antivirus, transcodage HLS asynchrone | M |
| FR-MED-2 | Intégrations YouTube/Vimeo via liste de fournisseurs approuvés (pas de fetch serveur arbitraire) | S |
| FR-MED-3 | Statuts : PENDING, ANALYZING, PROCESSING, AVAILABLE, FAILED, QUARANTINED | M |
| FR-MED-4 | Lecteur : qualité, vitesse, plein écran, PiP, sous-titres, chapitres, reprise, raccourcis | M |
| FR-ART-1 | Articles avec table des matières, KaTeX, coloration syntaxique, temps de lecture, progression | M |
| FR-RES-1 | Bibliothèque de ressources typées avec licence et droits d'usage | S |

### 1.5 Expérience apprenant (Phase 5)

| ID | Exigence | Prio |
|----|----------|------|
| FR-LRN-1 | Inscription à un cours, tableau de bord « reprendre » | M |
| FR-LRN-2 | Progression persistante par leçon, position vidéo, progression de lecture | M |
| FR-LRN-3 | Notes privées (cours, leçon, timestamp vidéo, section d'article), recherche et export | M |
| FR-LRN-4 | Favoris et collections | S |
| FR-LRN-5 | Roadmaps interactives (React Flow) + vue linéaire accessible ; détection de cycles | M |
| FR-SRCH-1 | Recherche globale filtrée par permissions, FTS + tolérance aux fautes (pg_trgm) | M |

### 1.6 Évaluation et mémorisation (Phase 6)

| ID | Exigence | Prio |
|----|----------|------|
| FR-ASM-1 | 11 types de questions, banque de questions, barème configurable | M |
| FR-ASM-2 | Score calculé côté serveur ; réponses correctes jamais envoyées avant la fin autorisée | M |
| FR-ASM-3 | Limite de temps, tentatives, mélange, seuil de réussite, historique | M |
| FR-PRJ-1 | Projets et soumissions (fichier ou lien GitHub), grille d'évaluation, feedback | S |
| FR-RET-1 | Flashcards, decks, planification FSRS, statistiques de rétention | M |
| FR-CERT-1 | Certificats PDF avec identifiant unique, QR code, page publique de vérification, révocation | S |

### 1.7 IA (Phase 7)

| ID | Exigence | Prio |
|----|----------|------|
| FR-AI-1 | Assistant RAG répondant à partir des contenus autorisés, avec références | S |
| FR-AI-2 | Génération de quiz et flashcards soumise à révision humaine | S |
| FR-AI-3 | Fournisseurs interchangeables (Gemini, Ollama), quotas et budgets | S |
| FR-AI-4 | Échec propre (503) si le service est indisponible | M |

### 1.8 Notifications, communauté, admin (Phases 5–8)

| ID | Exigence | Prio |
|----|----------|------|
| FR-NOT-1 | Notifications internes et email, préférences, dédoublonnage (clé d'idempotence) | S |
| FR-COM-1 | Commentaires et Q&R par leçon, signalement, modération, rate limiting | C |
| FR-ADM-1 | Tableau de bord admin, gestion utilisateurs/rôles/catalogue, audit, état des services | M |

## 2. Exigences non fonctionnelles

| ID | Exigence | Mesure |
|----|----------|--------|
| NFR-1 | LCP ≤ 2,5 s p75 ; INP ≤ 200 ms p75 ; CLS ≤ 0,1 p75 | Chrome simulé et Lighthouse en CI ; utilisateurs réels après la mise en ligne |
| NFR-2 | API lecture simple p95 ≤ 200 ms ; écriture simple p95 ≤ 500 ms | k6, matériel documenté |
| NFR-3 | Taux d'erreurs 5xx < 0,5 % sous charge nominale | k6 100/500/1000 VU |
| NFR-4 | Recherche textuelle simple p95 ≤ 500 ms | k6 |
| NFR-5 | Disponibilité mensuelle cible 99,9 % | Monitoring (objectif, non garanti) |
| NFR-6 | WCAG 2.2 AA ; Lighthouse Accessibility ≥ 95 + revue manuelle | axe-core + Playwright |
| NFR-7 | FR, EN, AR (RTL) ; aucun texte d'UI codé en dur | revue + tests |
| NFR-8 | Responsive 320 → 1920 px sans débordement horizontal | Playwright visuel |
| NFR-9 | RPO 1 h, RTO 4 h | test de restauration documenté |
| NFR-10 | Couverture ≥ 80 % sur les modules métier critiques | rapport de couverture |
| NFR-11 | API horizontalement réplicable (sessions dans Redis, aucun état local) | test multi-instances |
| NFR-12 | Fonctionne sans GPU ni clé payante | `docker compose up` sur poste standard |
| NFR-13 | Navigateurs : versions maintenues de Chrome, Firefox, Edge, Safari | Playwright 3 moteurs |

Ces valeurs sont des **objectifs à mesurer**, pas des performances annoncées. Les résultats réels seront consignés
dans `docs/` et [PROJECT_STATUS.md](PROJECT_STATUS.md).
