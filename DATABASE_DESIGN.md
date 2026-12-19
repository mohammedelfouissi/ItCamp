# ItCamp — Conception de la base de données

Version 0.1 — 2026-12-14. SGBD : **PostgreSQL 17** (+ extensions `pgcrypto`, `citext`, `pg_trgm`, `vector`).
ORM : Prisma 7.10 (schéma : `database/prisma/schema.prisma`). Migrations versionnées dans `database/prisma/migrations`.

## 1. Conventions

- Tables et colonnes en `snake_case` (mapping Prisma `@@map` / `@map`), modèles Prisma en `PascalCase`.
- Clés primaires `uuid` générées par la base (`gen_random_uuid()`), sauf tables d'association (clé composite).
- `created_at`, `updated_at` (`timestamptz`) sur toutes les tables métier.
- Suppression logique (`deleted_at`) uniquement là où l'historique est requis (users, courses, lessons) ; sinon suppression physique avec stratégie `ON DELETE` explicite.
- Concurrence optimiste : colonne `version int` sur les entités éditées (courses, lessons, content_blocks).
- Pagination par curseur (`(created_at, id)`) pour les grands ensembles.
- JSONB réservé aux données réellement semi-structurées : `content_blocks.data`, `content_versions.snapshot`, `audit_logs.metadata`, `application_settings.value`.
- Secrets : seuls des hash (Argon2id pour mots de passe, SHA-256 pour tokens aléatoires) ou des valeurs chiffrées (AES-256-GCM pour TOTP) sont stockés.

## 2. ERD — Identité et sécurité (implémenté partiellement en Phase 1)

```mermaid
erDiagram
  users ||--o| user_profiles : "a"
  users ||--o{ user_roles : "possède"
  roles ||--o{ user_roles : "attribué"
  roles ||--o{ role_permissions : "accorde"
  permissions ||--o{ role_permissions : "incluse"
  users ||--o{ sessions : "ouvre"
  users ||--o{ mfa_credentials : "configure"
  users ||--o{ recovery_codes : "détient"
  users ||--o{ email_verification_tokens : "reçoit"
  users ||--o{ password_reset_tokens : "demande"
  users ||--o{ security_events : "génère"
  users ||--o{ audit_logs : "acteur de"
  users {
    uuid id PK
    citext email UK
    timestamptz email_verified_at
    text password_hash
    user_status status
    timestamptz last_login_at
    timestamptz deleted_at
  }
  sessions {
    uuid id PK
    uuid user_id FK
    bytea token_hash UK
    inet ip
    text user_agent
    timestamptz expires_at
    timestamptz last_seen_at
    timestamptz revoked_at
  }
  roles { uuid id PK
    text key UK
    boolean is_system }
  permissions { uuid id PK
    text key UK }
  audit_logs {
    bigint id PK
    uuid actor_id FK
    text action
    text target_type
    text target_id
    jsonb metadata
    text request_id
    bytea prev_hash
    bytea hash
  }
```

`login_attempts` est tenu dans Redis (compteurs à expiration) plutôt qu'en base, pour éviter les écritures
massives ; les échecs significatifs sont persistés dans `security_events`.

## 3. ERD — Contenus pédagogiques et parcours (Phase 3)

```mermaid
erDiagram
  domains ||--o{ domains : "sous-domaine"
  domains ||--o{ courses : "classe"
  domains ||--o{ learning_paths : "classe"
  courses ||--o{ course_categories : ""
  categories ||--o{ course_categories : ""
  courses ||--o{ course_tags : ""
  tags ||--o{ course_tags : ""
  courses ||--o{ course_instructors : ""
  users ||--o{ course_instructors : ""
  courses ||--o{ modules : "contient"
  modules ||--o{ lessons : "contient"
  lessons ||--o{ content_blocks : "composée de"
  lessons ||--o{ content_versions : "versionnée"
  courses ||--o{ course_skills : ""
  skills ||--o{ course_skills : ""
  courses ||--o{ prerequisites : "requiert"
  learning_paths ||--o{ learning_path_courses : ""
  courses ||--o{ learning_path_courses : "réutilisé (N–N)"
  learning_paths ||--o{ roadmap_nodes : ""
  roadmap_nodes ||--o{ roadmap_edges : "source"
  roadmap_nodes ||--o{ roadmap_edges : "cible"
  courses ||--o{ publications : "historique"
```

Contraintes clés :
- `courses.slug` UNIQUE ; `CHECK (status IN (...))` via enum ; `CHECK (estimated_minutes >= 0)`.
- `modules (course_id, position)` et `lessons (module_id, position)` UNIQUE DEFERRABLE pour permettre le réordonnancement transactionnel.
- `learning_path_courses (path_id, course_id)` PK composite + `position` : un cours appartient à N parcours sans duplication.
- `roadmap_edges` : `CHECK (from_node_id <> to_node_id)` ; l'absence de cycles est vérifiée côté service (tri topologique) car non exprimable en contrainte SQL simple.
- `content_blocks.data` JSONB validé par un schéma Zod par `type` avant écriture ; `content_versions.snapshot` conserve l'état complet d'une leçon.

### 3.1 Implémentation Phase 3 (écarts par rapport au modèle cible)
- Le contenu d'une leçon est stocké dans `lessons.content` (JSONB, tableau de blocs, `CHECK jsonb_typeof = 'array'`)
  plutôt que dans une table `content_blocks` : une leçon se lit et s'enregistre d'un bloc, avec verrou optimiste
  (`lessons.version`) ; la validation est faite par `@itcamp/content` (ADR-0009).
- `content_versions` (une ligne par enregistrement), `course_publications` (instantané JSON complet du cours,
  `live_from` pour la programmation) et `course_status_changes` sont en **ajout seul** : trigger
  `itcamp_append_only(colonne)` qui n'autorise que la mise à NULL de l'auteur (suppression de compte, RGPD).
- Les apprenants ne lisent que `course_publications.snapshot` (dernière publication avec `live_from <= now()`) :
  modifier un cours publié ne change rien pour eux avant une nouvelle publication.
- `courses.version` pour le verrou optimiste ; `courses.withdrawn_at` pour l'archivage.
- Réordonnancement : positions UNIQUE non différables ; le service passe par des positions temporaires négatives
  dans la transaction.
- `course_instructors`, `skills`, `prerequisites`, `roadmap_*` ne sont pas encore créés (P3-11) ; un cours a un
  propriétaire unique (`courses.owner_id`).
- La migration `20261215003000_append_only_author_nullable` est sans effet (recrée les mêmes triggers) ; elle est
  conservée car déjà appliquée, et corrigée par `20261215003500_append_only_allow_author_null`.

## 4. ERD — Médias (Phase 4)

Implémenté (migration `phase4_media`) :
- `media_assets` : propriétaire, type (`VIDEO`/`IMAGE`/`DOCUMENT`), statut (`PENDING` → `ANALYZING` →
  `PROCESSING` → `AVAILABLE`, ou `FAILED` / `QUARANTINED`), titre, nom d'origine, types déclaré et détecté,
  taille, sha256, clé de quarantaine (UNIQUE), clé objet, affiche, durée, dimensions, motif d'échec, échéance
  d'envoi. CHECK : taille > 0, sha256 hexadécimal, format des clés, dimensions positives, `AVAILABLE` ⇒ clé objet.
- `video_renditions` (UNIQUE média + hauteur), `video_chapters` (UNIQUE média + position, début ≥ 0),
  `video_subtitles` (UNIQUE média + langue, langue contrôlée par CHECK).
- `processing_jobs` : trace des jobs BullMQ, `job_key` UNIQUE (idempotence), tentatives ≥ 0.
- Les leçons référencent un média par `mediaId` dans leurs blocs JSON ; la suppression d'un média utilisé dans
  une leçon ou une publication est refusée (`in_use`). Aucun binaire en base. Transcriptions : Phase 7.

## 5. ERD — Apprentissage, évaluation, révision (Phases 5–6)

```mermaid
erDiagram
  users ||--o{ enrollments : ""
  courses ||--o{ enrollments : ""
  enrollments ||--o{ lesson_progress : ""
  lessons ||--o{ lesson_progress : ""
  users ||--o{ notes : "privées"
  users ||--o{ bookmarks : ""
  quizzes ||--o{ quiz_questions : ""
  questions ||--o{ quiz_questions : "banque"
  questions ||--o{ question_options : ""
  quizzes ||--o{ quiz_attempts : ""
  users ||--o{ quiz_attempts : ""
  quiz_attempts ||--o{ quiz_responses : ""
  users ||--o{ flashcard_decks : ""
  flashcard_decks ||--o{ flashcards : ""
  flashcards ||--o{ flashcard_reviews : "historique FSRS"
  users ||--o{ certificates : ""
  certificates ||--o| certificate_revocations : ""
```

- `enrollments (user_id, course_id)` UNIQUE.
- `lesson_progress (user_id, lesson_id)` UNIQUE, `CHECK (percent BETWEEN 0 AND 100)`.
- `question_options.is_correct` n'est **jamais** sélectionné par les requêtes de passage de quiz (projection explicite).
- `flashcards` porte l'état FSRS (`stability`, `difficulty`, `due_at`, `state`, `reps`, `lapses`) ; index `(owner_id, due_at)`.
- `certificates.public_code` UNIQUE (identifiant non devinable, 128 bits).

### 5.1 Implémentation Phase 5 (apprentissage)

- `enrollments (user_id, course_id)` UNIQUE ; `status` ACTIVE/COMPLETED/WITHDRAWN, `source` SELF/GRANTED.
  CHECK : `completed_at` renseigné si et seulement si COMPLETED ; `granted_by_id` seulement si GRANTED.
  Index `(user_id, last_activity_at DESC)` pour le tableau de bord.
- `lesson_progress (enrollment_id, lesson_id)` UNIQUE ; `read_percent` 0–100, `video_seconds` 0–86 400 ;
  `lesson_id` sans clé étrangère (la leçon peut disparaître d'une version publiée, la progression reste).
- `notes` : `body` non vide (≤ 5 000), ancrage section (`block_id`) ou vidéo seulement avec une leçon.
- `collections (user_id, name)` UNIQUE ; `bookmarks (user_id, course_id, lesson_key)` UNIQUE, `lesson_key` = '' (cours)
  ou UUID ; suppression d'une collection → favoris conservés (`SET NULL`).
- `learning_path_courses` reçoit `x`, `y` (tous deux nuls ou renseignés) ; `roadmap_edges (path_id, from, to)` avec
  clés étrangères composites vers les cours du parcours, sans boucle (CHECK) ; l'absence de cycle est vérifiée par
  l'API (tri topologique).
- `search_documents` : un document par cours et par leçon de la dernière publication en ligne, `search tsvector`
  calculé par trigger (config `french`, `english` ou `simple`, titre poids A, corps poids B), index GIN plein texte
  et GIN `gin_trgm_ops` sur le titre. Extension `pg_trgm`.

### 5.2 Implémentation Phase 6 (évaluation, révision, certificats)

Le modèle cible ci-dessus (table `question_options`) a été remplacé par une spécification JSON par question,
validée par un schéma strict (`@itcamp/content`) ; la vue envoyée à l'apprenant est calculée sans la clé.

- `questions` : `type` (11 valeurs), `difficulty`, `points` 1–100, `spec jsonb` avec CHECK `spec->>'type' = type`,
  `lesson_id` optionnel (recommandations), `archived_at` (une question utilisée s'archive au lieu d'être supprimée).
- `quizzes` : durée 1–600 min, tentatives 1–100 (NULL = illimité), seuil 0–100, `reveal_policy`,
  `required_for_certificate`, `is_published` ; `quiz_questions (quiz_id, question_id)` PK, `position` 0–199,
  suppression d'une question utilisée refusée (`RESTRICT`).
- `quiz_attempts (quiz_id, user_id, number)` UNIQUE ; `snapshot jsonb` (questions et clés figées au démarrage :
  modifier la banque ne change pas une note) ; **index unique partiel** `(quiz_id, user_id) WHERE status =
  'IN_PROGRESS'` (une seule tentative en cours, même en cas de requêtes concurrentes) ; CHECK de cohérence des
  statuts et des scores. `quiz_responses (attempt_id, item_key)` UNIQUE, points bornés.
- `assignments` : grille `rubric jsonb` (tableau), `allow_file OR allow_link` ; `submissions (assignment_id,
  user_id, number)` UNIQUE, au moins un lien ou un fichier, lien `https://github.com/` (CHECK), fichier `RESTRICT`
  (un média soumis ne peut pas être supprimé).
- `submission_reviews` et `certificate_revocations` : **ajout seul** (trigger `itcamp_append_only`, seule la mise à
  NULL de l'auteur par `ON DELETE SET NULL` est permise).
- `flashcard_decks (owner_id, name)` UNIQUE, cours `SET NULL` ; `flashcards` porte l'état FSRS (CHECK :
  difficulté ≤ 10, compteurs ≥ 0), index `(owner_id, due)` et `(deck_id, due)` ; `flashcard_reviews` : note 1–4.
- `certificate_settings` (une ligne par cours) ; `certificates (user_id, course_id)` UNIQUE, `public_code`
  UNIQUE au format `^[A-Z2-7]{26}$` (128 bits aléatoires), nom et titre du cours figés à la délivrance.

## 6. IA (Phase 7, ADR-0013)

- `ai_chunks` : passages des leçons publiées (publication, cours, leçon, position, section, texte, empreinte),
  `embedding vector` nullable (CHECK : 768 dimensions, modèle renseigné si et seulement si le vecteur existe), index
  HNSW d'expression. Les droits ne sont pas copiés : ils sont vérifiés à chaque requête.
- `ai_conversations` et `ai_messages` : privés, supprimables par leur auteur et supprimés avec son compte ; sources en JSON.
- `ai_drafts` : questions et flashcards générées, en attente d'une décision humaine (CHECK sur la date de décision).
- `ai_usage_records` : jetons et durées pour les quotas et le budget, sans aucun texte.

## 7. Index prévus (extrait)

| Table | Index | Requête servie |
|-------|-------|----------------|
| sessions | `token_hash` UNIQUE, `(user_id, revoked_at)` | lookup de session, liste des sessions |
| audit_logs | `(actor_id, created_at DESC)`, `(target_type, target_id)` | consultation admin |
| courses | GIN `search_vector`, GIN trigram `title` | recherche |
| lessons | `(module_id, position)` | sommaire |
| flashcards | `(owner_id, due_at)` | révisions dues |

## 8. Sécurité de la base

- Comptes : `itcamp_migrator` (propriétaire du schéma, migrations) et `itcamp_app` (DML, sans `UPDATE/DELETE` sur `audit_logs`). Script : `infrastructure/docker/postgres/init/01-roles.sql` (Phase 2 pour la séparation effective en runtime).
- PostgreSQL non publié hors réseau Docker (port lié à `127.0.0.1` en dev uniquement).
- `statement_timeout` applicatif (5 s) et pool limité (`connection_limit`).
- Comptes : propriétaire pour les migrations, `itcamp_app` pour l'application, sans droit sur le schéma (ADR-0014).
- Sauvegardes : `pg_dump` chiffré, restauration vérifiée ([BACKUP](docs/operations/BACKUP.md)). L'archivage WAL, nécessaire au RPO de 1 h, dépend de l'hébergement et n'est pas en place.
