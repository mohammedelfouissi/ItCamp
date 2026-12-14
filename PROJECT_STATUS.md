# ItCamp — État du projet

Dernière mise à jour : 2026-12-14. Ce fichier ne contient que des résultats
réellement observés ; rien n'est extrapolé.

## Phase actuelle

**Phase 2 — Identité et sécurité : API terminée et testée** (branche `feat/phase-2-identity`).
Reste pour clore la phase : l'interface web d'authentification (P2-11), la CSP à nonce côté web (P2-08)
et la séparation des rôles SQL (P2-12, reportée).

Phase 1 : terminée. Le dépôt est publié sur GitHub (`mohammedelfouissi/ItCamp`) ; sur le commit `6680811`,
le job CI « Lint, typecheck, tests, build » **a réussi sur GitHub**. Deux jobs ont échoué et sont corrigés
sur la branche Phase 2 : Trivy (version d'action `0.33.1` inexistante, le tag réel est `v0.33.1`) et Semgrep
(voir « Problèmes rencontrés », points 7 et 8).

## Phase 2 — ce qui est livré (API)

| Élément | Détail vérifié |
|---------|----------------|
| Inscription + vérification email | jeton 256 bits, seul le SHA-256 est stocké, usage unique, 24 h ; email via Mailpit en local |
| Anti-énumération | même réponse 202 pour une adresse libre ou prise (le titulaire reçoit un avertissement), même message à la connexion, même coût argon2 dans les deux branches |
| Mots de passe | argon2id (m=19456, t=2, p=1), politique NIST 800-63B (12 à 128 caractères Unicode, liste de mots de passe courants, pas l'adresse), rehash transparent |
| Sessions | jeton opaque côté serveur (PostgreSQL + cache Redis), cookie `HttpOnly`, `SameSite=Lax`, préfixe `__Host-` quand `Secure` ; expiration absolue (7 j) et d'inactivité (24 h, 30 min pour les rôles privilégiés) ; rotation à la connexion, après MFA et après changement de mot de passe |
| Gestion des sessions | liste, révocation unitaire (404 pour la session d'autrui), « déconnecter tous les appareils » |
| Réinitialisation / changement de mot de passe | jeton 30 min à usage unique, toutes les sessions révoquées, email de notification |
| RBAC | guard global **deny-by-default** (toute route est privée sauf `@Public()`), permissions par route, 5 rôles hérités ; un admin ne peut ni se modifier ni attribuer un rôle administratif ; réauthentification récente (10 min) exigée pour les rôles administratifs ; le dernier super_admin ne peut être retiré |
| MFA TOTP | secret chiffré AES-256-GCM, protection contre le rejeu (`lastUsedStep`), 10 codes de récupération à usage unique hachés ; **obligatoire pour les rôles privilégiés** en production |
| CSRF | vérification d'`Origin` / `Sec-Fetch-Site` + double-submit signé (HMAC lié à la session) sur toute requête mutante authentifiée |
| Rate limiting | Redis (script Lua atomique, clés hachées) : connexion par compte (5/15 min) et par IP, inscription, emails, MFA ; 429 + `Retry-After` |
| Audit | journal chaîné par hash (verrou consultatif), append-only garanti par trigger ; vérification de la chaîne via `GET /api/v1/admin/audit-logs/verify` |
| Amorçage des rôles | **aucun compte administrateur prédéfini** : `pnpm --filter @itcamp/api grant-role -- --email <adresse> --role super_admin --confirm` sur un compte existant et vérifié, journalisé dans l'audit |

Migrations ajoutées : `*_auth_tokens_mfa`, `20261214230307_session_authenticated_at`.

## Fonctionnalités en cours

- P2-11 : pages web (connexion, inscription, vérification, mot de passe oublié, sessions, MFA) en FR/EN/AR.
- P2-08 : CSP à nonce dans `apps/web`.

## Fonctionnalités restantes

P2-12 (rôles SQL séparés), puis Phases 3 à 8 (voir [BACKLOG.md](BACKLOG.md)).

## Décisions techniques (résumé)

| Décision | Raison |
|----------|--------|
| TypeScript 6.0.3 au lieu de 7.0 | Nest CLI (`~6.0.2`), typescript-eslint (`<6.1`) et ts-jest (`<7`) ne supportent pas TS 7 |
| Prisma 7.10.1 au lieu de 8.0 | le tag `latest` npm pointe vers une RC (`8.0.0-rc.43`) |
| Vitest au lieu de Jest pour l'API | Jest échoue sur NestJS 12 (ESM-only) sous Node 22.21 (ADR-0006 révisé) |
| Pas de Nest CLI, build par `tsc` | `@nestjs/schematics` 12 exige Node ≥ 22.22.3 |
| happy-dom au lieu de jsdom | jsdom 31 exige Node ≥ 22.22.2 |
| Override `effect` ≥ 3.22.1 | `@prisma/config` 7.10.1 épingle `effect@3.20.0` (GHSA-7589-6fvf-x4pw, ReDoS, sévérité haute) |
| MinIO reporté à la Phase 4 | l'éditeur ne publie plus d'images communautaires maintenues ; un stockage S3-compatible maintenu sera choisi et documenté par ADR en Phase 4 |
| Schéma Prisma dans `database/` | source unique partagée par API, worker et seeds |

## Commandes exécutées (principales)

```text
npm install -g pnpm@9            # pnpm 9.15.9 (corepack refusé : EPERM sur C:\Program Files\nodejs)
pnpm install / pnpm add ...      # installation des dépendances par workspace
node scripts/init-env.mjs        # .env local avec secrets aléatoires
docker compose up -d postgres redis mailpit
npx prisma migrate dev --name init_identity --create-only   # puis ajout extensions/CHECK/trigger
npx prisma migrate dev           # migration appliquée
pnpm --filter @itcamp/database build && pnpm seed
pnpm format:check | pnpm lint | pnpm typecheck | pnpm test
pnpm --filter @itcamp/api test:e2e
pnpm --filter @itcamp/web build
pnpm audit                        # puis override effect
docker compose build api migrate / docker compose up --build -d
```

## Résultats réels des tests

### Phase 2 (2026-12-14, Windows 10, Node 26.15.0, PostgreSQL/Redis/Mailpit du docker-compose)

| Suite | Résultat |
|-------|----------|
| `tsc --noEmit` (api) | ✅ 0 erreur |
| `pnpm lint` (api) | ✅ 0 erreur, 0 avertissement |
| `pnpm format:check` | ✅ |
| API — tests unitaires | ✅ 4 fichiers, **33 tests passés** (dont politique de mot de passe, AES-GCM et détection d'altération, codes de récupération, hash d'audit canonique, PermissionsGuard) |
| API — tests e2e | ✅ 2 fichiers, **21 tests passés** : les 9 de la Phase 1 + 12 scénarios de sécurité (voir ci-dessous) |
| `grant-role` | ✅ refuse sans `--confirm` et pour un compte inconnu ; attribution effective et entrée d'audit `role.assigned` (`via: cli`) |

Scénarios e2e de sécurité (`apps/api/test/auth.e2e-spec.ts`) : accès anonyme refusé (401 problem+json) ;
anti-énumération à l'inscription et à la connexion ; mot de passe faible et mass assignment (`roles`) refusés ;
connexion refusée avant vérification de l'email, jeton de vérification à usage unique ; cookies `HttpOnly` /
`SameSite=Lax`, apprenant refusé sur `/admin/*` (403) ; CSRF (jeton absent, forgé, origine étrangère) ;
IDOR sur la révocation de session (404) et révocation globale ; 429 + `Retry-After` après 5 échecs ;
réinitialisation (jeton unique, sessions révoquées, ancien mot de passe refusé) ; MFA (code invalide, rejeu
refusé, rotation de session, code de récupération à usage unique) ; admin sans MFA bloqué
(`mfa_enrollment_required`), escalade vers `super_admin` et auto-modification refusées, chaîne d'audit valide.

### Phase 1 (2026-12-14, Node 22.21.0, puis revalidé sous Node 26.15.0)

| Suite | Résultat |
|-------|----------|
| `pnpm format:check` | ✅ « All matched files use Prettier code style! » |
| `pnpm lint` (Turborepo, 3 tâches) | ✅ 0 erreur, 0 avertissement |
| `pnpm typecheck` (database, api, web) | ✅ 4 tâches réussies |
| API — tests unitaires Vitest | ✅ 3 fichiers, 17 tests passés |
| API — tests e2e (PostgreSQL et Redis réels) | ✅ 1 fichier, 9 tests passés |
| Web — tests Vitest | ✅ 3 fichiers, 10 tests passés |
| `next build` | ✅ |
| `pnpm audit` | ✅ « No known vulnerabilities found » (après override) |
| Gitleaks (local) | ✅ aucun secret dans les fichiers suivis |
| CI GitHub (commit `6680811`) | ✅ job qualité ; ❌ Semgrep et Trivy (corrigés sur la branche Phase 2) |

Couverture : non mesurée (`pnpm --filter @itcamp/api test:cov` disponible ; seuil à fixer avec l'UI Phase 2).

## Docker

Résultat de `docker compose up --build -d` (2026-12-14) : code de sortie 0.

| Service | État observé |
|---------|--------------|
| postgres, redis, mailpit | running (healthy) |
| migrate | Exited (0) : « 1 migration found… No pending migrations to apply. » |
| api | running (healthy) ; `GET /api/v1/health/ready` → `{"status":"ok","checks":{"database":"up","redis":"up"}}` |
| web | running ; `/fr` → 200 (badge « operational » alimenté par l'API), `/ar` → 200 avec `dir="rtl"`, `/fr/nope` → 404 |

Les conteneurs `api` et `web` s'exécutent avec l'UID 1000 (non-root, vérifié par `id -u`).
Gitleaks (exécuté localement en mode dossier) : 16 détections, **toutes dans des fichiers ignorés par git**
(`.env` local et artefacts `.next/`) ; aucune dans le code source.

## Problèmes rencontrés

1. Node 22.21.0 trop ancien pour plusieurs outils : **résolu** en installant Node 26.15.0 LTS (winget), avec
   l'accord de l'utilisateur. Les contournements de la Phase 1 (Vitest, tsc, happy-dom) restent en place.
2. `corepack enable` refusé (EPERM) : pnpm installé via `npm install -g`.
3. Conflit ESLint « Cannot redefine plugin @typescript-eslint » avec eslint-config-next : résolu.
4. Prisma signale l'absence d'OpenSSL dans l'image slim : OpenSSL ajouté.
5. Prisma 7 type les colonnes `Bytes` en `Uint8Array<ArrayBuffer>` : type `Bytes` dédié dans `security/crypto.ts`.
6. La colonne `sessions.authenticated_at` était utilisée par le code mais absente du schéma : détecté par
   les tests e2e (500 à la connexion), corrigé par migration.
7. CI : tag `aquasecurity/trivy-action@0.33.1` introuvable (les tags portent un `v`) ; actions mises à jour
   (checkout v7, setup-node v7, pnpm/action-setup v6, upload-artifact v7, trivy-action v0.36.0).
   Les PR Dependabot échouaient pour la même raison.
8. CI Semgrep : 26 constats bloquants. Corrigés : tag GCM explicite, 11 actions épinglées par SHA, délai
   Dependabot de 7 jours, faux positif regex. Exclus avec justification
   ([docs/security/semgrep-exclusions.md](docs/security/semgrep-exclusions.md)) : règles « good » d'en-têtes
   présents, réglages exigeant pnpm ≥ 10 (SC-01), 2 valeurs de test fictives.
   Relance locale (image `semgrep/semgrep`, mêmes arguments que la CI) : **0 constat**.

## Risques résiduels

| Risque | Niveau | Traitement |
|--------|--------|------------|
| Interface web d'authentification absente (l'API est utilisable, pas encore l'UI) | Moyen | P2-11 |
| CSP du frontend partielle (pas de `script-src` à nonce) | Moyen | P2-08 |
| Un seul compte PostgreSQL (pas de séparation migrator/app) | Moyen | P2-12 ; le trigger protège déjà `audit_logs` |
| Vérification « dernier super_admin » hors transaction verrouillée (course théorique entre deux retraits simultanés) | Faible | à verrouiller avec P2-12 |
| Emails envoyés de façon synchrone (latence SMTP visible) | Faible | file BullMQ prévue avec le worker (Phase 3) |
| Versions récentes (Next 16, NestJS 12, Prisma 7, ESLint 10) | Faible à moyen | Dependabot + tests |
| Pas de licence choisie | — | décision du porteur du projet |

## Prochaine action

P2-11 (pages d'authentification FR/EN/AR, tests Playwright + axe), P2-08 (CSP à nonce), puis P2-12.
