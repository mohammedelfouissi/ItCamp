# ItCamp — État du projet

Dernière mise à jour : 2026-12-19. Ce fichier ne contient que des résultats
réellement observés ; rien n'est extrapolé.

## Phase actuelle

**Phase 8 — Industrialisation : développement terminé (2026-12-19)** sur `feat/phase-8-industrialization` (issue de
`feat/phase-7-ai`). C'était la dernière phase. **Rien n'est déployé** : la mise en production demande l'accord de
l'utilisateur et les décisions de [PRODUCTION.md](docs/operations/PRODUCTION.md).

### Phase 8 — livré (ADR-0014)
- Compte PostgreSQL restreint pour l'application, verrou sur le dernier super administrateur, suspension d'un compte.
- Métriques, alertes, tableau de bord, traces ; sauvegarde chiffrée et restauration ; configuration HTTPS de production.
- Tests de charge, ZAP, accessibilité de toutes les pages, vitesse des pages, couverture ; CI étendue.
- Parcours de démonstration « Python Fundamentals » (`pnpm demo`) ; guides, rapports, réponse aux incidents, limitations.

### Résultats mesurés Phase 8 (2026-12-19, Windows 10, Node 26.15.0)
| Contrôle | Résultat |
|---|---|
| Format, lint, types, build, `pnpm audit` | réussis ; aucune vulnérabilité connue |
| `pnpm test` | content 48, API 46, web 43 passés |
| `pnpm --filter @itcamp/api test:e2e:cov` | 78 passés, 2 ignorés ; 81,65 % des lignes, au moins 81 % sur chaque module critique |
| `pnpm --filter @itcamp/web test:e2e` (Chrome) | 17 sur 18 ; le dernier passe après correction |
| Sauvegarde, restauration | 6 s et 9 s ; 3 s sur un serveur neuf ; fichier altéré ou mauvaise phrase refusés |
| Charge | objectifs tenus à 100 utilisateurs, **pas à 500** ([PERFORMANCE](docs/reports/PERFORMANCE.md)) |
| Vitesse de 7 pages | LCP 0,86 à 1,07 s, CLS 0, interaction 48 à 64 ms (laboratoire) |
| ZAP | API connectée : 0 échec, 3 avertissements ; site : 0 échec, 9 avertissements ([SECURITY](docs/reports/SECURITY.md)) |
| HTTPS de production, base neuve, en local | inscription, vérification, connexion, cookies `__Host-`, MFA exigée pour un administrateur |
| Semgrep, Gitleaks | aucun secret ; 3 constats Semgrep (en-tête `Host` transmis par nginx) corrigés, relance à 0 sur nginx |
| CI GitHub | commit `476603f` : qualité, API, Chrome, Firefox, WebKit, Lighthouse, Semgrep, Gitleaks, service IA réussis ; Trivy : 4 images sur 5, `gosu` retiré ensuite de l'image de sauvegarde |

### Reste ouvert (Phase 8)
- Objectif de 500 utilisateurs simultanés, à mesurer sur l'hébergement choisi.
- P8-09 à P8-13 du [BACKLOG](BACKLOG.md) : lecteur d'écran, RPO d'une heure, destinataire des alertes, suppression de
  compte par l'utilisateur, rotation de la clé MFA.

### Phase 7 — assistant IA : terminée (2026-12-19) sur `feat/phase-7-ai`

### Phase 7 — livré (ADR-0013)
- Assistant limité aux cours accessibles, avec sources cliquables ; cinq modes, trois niveaux, FR/EN/AR.
- Brouillons de questions (atelier) et de flashcards (révisions), ajoutés seulement après relecture.
- Quotas par compte, budget mensuel, interrupteur et consommation dans l'administration, 503 propre en cas de panne.
- Gemini par défaut ; Ollama en option (le poste de l'utilisateur n'est pas assez puissant).

### Résultats mesurés Phase 7 (2026-12-19, Windows 10, Node 26.15.0)
| Contrôle | Résultat |
|---|---|
| Service IA : ruff, mypy strict, pytest | OK ; 21 tests (fournisseurs simulés) |
| `pnpm test` | content 48, API 38, web 43 tests passés |
| `pnpm --filter @itcamp/api test:e2e` | 67 passés, 2 ignorés (FFmpeg absent sous Windows), dont 12 pour l'assistant (service IA simulé) |
| `pnpm --filter @itcamp/web test:e2e` | 14/14 passés, dont le parcours assistant (service IA simulé), sans violation CSP ni axe |
| Essai réel Gemini, service seul | 8 cas avec `gemini-3.5-flash-lite` : réponses sourcées FR et AR, hors sujet refusé, une injection directe et une indirecte sans effet, 3 questions et 3 flashcards valides ; 0,4 à 1,4 s |
| Essai réel Gemini, à travers l'API | résumé, exercices, question sur tous les cours, quiz, flashcards : OK (0,4 à 2,5 s) ; hors sujet et cours restreint sans inscription : aucune réponse |
| Recherche sémantique réelle (10 questions) | bon passage en tête pour 5 questions sur 6 (la sixième, en arabe, place deux passages proches dans l'ordre inverse) ; 4 hors sujet sur 4 au-dessus du seuil |

Limites observées : `gemini-3.8-flash` a donné 3 échecs sur 9 demandes (délais et 503) puis a atteint sa limite
gratuite de 20 demandes par jour. L'indexation a aussi été freinée par la limite par minute ; le worker reprend seul.
Ollama et les relances sur panne réelle de Gemini n'ont été testés qu'avec des réponses simulées.

### Phase 6 : terminée le 2026-12-17 (`feat/phase-6-assessment`)

État des branches et PR (GitHub), vérifié le 2026-12-17 :
- PR #8 (Phase 2) et PR #9 (Phase 3) : fusionnées dans `main`.
- PR #11 (`feat/phase-4-media`, ouverte par l'utilisateur) : CI verte (4 jobs).
- `feat/phase-6-assessment` : contient les Phases 4, 5 et 6 et les correctifs GitHub ci-dessous ; CI verte sur
  GitHub (run #18 : lint, typecheck, tests, build ; Gitleaks ; Semgrep ; images + Trivy + SBOM). Pas de PR.
- Dependabot : #1 à #5 et #7 fermées par Dependabot (déjà appliquées ou remplacées). #10 (`@types/node` 26) est
  couverte par `feat/phase-6-assessment` et sera fermée par Dependabot après fusion. #6 (TypeScript 7) échoue au
  lint (typescript-eslint ne prend pas TS 7 en charge) : TypeScript majeur désormais ignoré par Dependabot
  (ADR-0002), PR à fermer.

Correctifs GitHub (2026-12-17) : `@types/node` 22 → 26 (aligné sur Node 26), TypeScript 7 ignoré par Dependabot,
CI lancée aussi sur les pushs des branches `feat/**`, `gitleaks-action` v3.0.0 (Node 24 ; la v2 tournait sur
Node 20, retiré des runners GitHub).

### Phase 6 — livré (ADR-0012)
- Banque de questions par cours, 11 types (QCM unique et multiple, vrai/faux, réponse courte, ouverte, texte à
  compléter, association, classement, numérique, programmation, étude de cas), difficulté, barème, leçon liée.
- Quiz : temps limite contrôlé par le serveur, tentatives limitées, une seule tentative en cours, mélange des
  questions et des réponses, seuil de réussite, corrigés selon la politique choisie, historique ; score calculé
  par le serveur sur un instantané figé ; analyse par difficulté et leçons à revoir ; correction manuelle des
  questions ouvertes, du code et des études de cas avec commentaire.
- Exercices, labs et projets : rendu par lien GitHub (jamais récupéré par le serveur) et/ou PDF analysé par
  ClamAV, grille d'évaluation, décision, commentaire, historique des corrections en ajout seul. Le code n'est
  jamais exécuté (ADR-0007).
- Flashcards : decks privés (liés ou non à un cours), révision notée « À revoir / Difficile / Correct / Facile »,
  planification FSRS côté serveur (ts-fsrs), cartes maîtrisées, historique, statistiques de mémorisation réelles.
- Certificats internes : conditions (cours terminé, quiz requis réussis), PDF avec QR code, page publique
  `/verify/<code>`, révocation par un administrateur (MFA), motivée et journalisée. Mention « interne, non
  accrédité » sur le PDF et la page publique.
- Statistiques pédagogiques (équipe du cours) : inscrits, achèvement, tentatives, moyenne, réussite par question,
  rendus à évaluer, certificats délivrés.
- Web : page de quiz accessible au clavier (11 saisies, minuteur aligné sur le serveur), résultats, exercices,
  « Révisions », « Mes certificats », activités sur la page du cours ; atelier : banque de questions, quiz,
  exercices, correction, statistiques et activation du certificat ; administration : révocation ; FR/EN/AR.

### Résultats mesurés Phase 6 (2026-12-17, Windows 10, Node 26.15.0, services du docker-compose)
| Commande | Résultat |
|---|---|
| `prisma migrate deploy` sur une base vierge temporaire puis `prisma migrate diff --exit-code` | 10 migrations appliquées, aucune différence ; 28 contraintes CHECK sur les tables de la Phase 6, index unique partiel et 2 triggers append-only présents (base supprimée ensuite) |
| `pnpm test` | content 42, API 37, web 43 tests passés |
| `pnpm --filter @itcamp/api test:e2e` (Windows) | 55 passés, 2 ignorés (FFmpeg absent sous Windows), dont 8 nouveaux pour la Phase 6 |
| `pnpm --filter @itcamp/web test:e2e` (Playwright + axe, Chrome) | 13/13 passés, dont le nouveau parcours quiz → correction dans l'atelier → résultat → certificat → vérification publique → flashcards, sans violation CSP ni axe |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK |
| Semgrep (règles et exclusions de la CI, sur un export propre du commit) | 0 alerte ; 1 dépassement de délai de la règle `node_ssrf` sur `packages/content/src/assessment.ts` (fichier analysé par les autres règles ; aucune requête réseau dans ce fichier) |
| Gitleaks (historique, 16 commits) | aucune fuite |
| `pnpm audit` | 0 vulnérabilité |
| `docker compose up --build -d` | OK ; migrate exit 0 (10 migrations, aucune en attente) ; api healthy ; worker et web démarrés ; `/fr/catalog` 200 ; `/fr/verify/<code>` 200 « Certificat authentique et valide » pour un certificat réel, code inconnu → page « introuvable » (API 404) ; `/fr/flashcards` et `/fr/certificates` sans session → redirection vers `/fr/login` |

Corrigé au passage : `apps/api/test/learning.e2e-spec.ts` (Phase 5) ne passait pas `pnpm typecheck` (conversions
de type refusées par TypeScript 6) ; la vérification de type inclut les tests, corrigé par `as unknown as`.

### Reste ouvert (Phase 6)
- P6-11 (formulaires dédiés par type de question au lieu du JSON), P6-12 (réémission après révocation, noms non
  latins), P6-13 (IP du visiteur pour la vérification rendue par le serveur web), P6-14 (bac à sable de code, IA).
- CI GitHub des Phases 4 à 6 non encore observée (pas de PR).

### Phase 5 — livré (ADR-0011)
- Visibilités : RESTRICTED (sommaire public, leçons aux inscrits) et PRIVATE (404 sauf inscrits) désormais
  publiables ; accès accordé ou retiré par email par l'équipe du cours, depuis l'atelier, journalisé.
- Inscription libre aux cours PUBLIC/UNLISTED, désinscription (progression conservée), progression par leçon
  (part lue, position vidéo, leçon terminée), achèvement automatique du cours, tableau de bord « Mon apprentissage »
  avec reprise et chiffres réels.
- Lecteur vidéo : reprise à la position enregistrée sur le serveur (tous appareils) pour un inscrit, sinon locale.
- Notes privées ancrées (leçon, section, instant vidéo), recherche, modification, export Markdown/JSON.
- Favoris (cours ou leçon) et collections.
- Recherche globale `/search` et champ de recherche dans l'en-tête : PostgreSQL plein texte FR/EN + `pg_trgm`
  (fautes de frappe), filtrée par permissions dans la requête SQL, extraits surlignés sans HTML, limite par IP.
- Roadmaps : dépendances entre cours d'un parcours (cycles refusés), ordre topologique, vue React Flow
  (`@xyflow/react` 13, MIT) doublée d'une liste « Étape par étape » accessible ; éditeur dans l'administration
  (glisser-déposer, liaison à la souris ou formulaire au clavier).
- Traductions FR/EN/AR de tous les écrans et codes d'erreur.

### Résultats mesurés Phase 5 (2026-12-15, Windows 10, Node 26.15.0, services du docker-compose)
| Commande | Résultat |
|---|---|
| `prisma migrate deploy` sur une base vierge temporaire puis `prisma migrate diff --exit-code` | 9 migrations appliquées, aucune différence ; `pg_trgm`, trigger et 11 contraintes CHECK présents (base supprimée ensuite) |
| `pnpm test` | content 29, API 37, web 32 tests passés |
| `pnpm --filter @itcamp/api test:e2e` (Windows) | 47 passés, 2 ignorés (FFmpeg absent sous Windows), dont 7 nouveaux pour la Phase 5 |
| `pnpm --filter @itcamp/web test:e2e` (Playwright + axe, Chrome) | 12/12 passés, dont le parcours apprenant complet (inscription, leçon terminée, note, favori, tableau de bord, notes, collection, recherche, roadmap), sans violation CSP ni axe |
| typecheck et lint (API, web) | OK |
| Semgrep (règles et exclusions de la CI, sur un export propre du commit) | 0 alerte |
| Gitleaks (historique, 13 commits) | aucune fuite |
| `pnpm audit` | 0 vulnérabilité |
| `docker compose up --build -d` | OK ; migrate exit 0 (9 migrations, aucune en attente) ; api healthy ; worker démarré ; `/fr/catalog` et `/fr/search?q=python` 200 |

Point relevé : un avertissement de dépréciation `pg` (« client.query() when the client is already executing a
query ») apparaît pendant les tests. La trace pointe vers l'interpréteur de requêtes de Prisma 7.10.1
(`PgTransaction.performIO` d'`@prisma/adapter-pg`), pas vers le code d'ItCamp ; à suivre lors de la mise à jour
de Prisma (bloquant seulement avec `pg` 9).

### Reste ouvert
- CI GitHub des Phases 4 et 5 non encore observée (pas de PR) ; transcodage vidéo non retesté sous Linux pour la Phase 5.
- P5-10 (langue de requête, synonymes), P5-11 (compétences), P4-09, P4-10, SC-01 (voir BACKLOG).

### Phase 4 — résumé
Médias livrés (ADR-0010) ; résultats mesurés ci-dessous.

### Correctif Semgrep (Phase 3, commit d91fc33)
Semgrep signalait 2 alertes bloquantes réelles, reproduites en local sur un export propre du commit b58f352 :
`regex_dos` sur la vérification des slugs d'URL du catalogue (`courses.controller.ts`) et
`node_insecure_random_generator` (`Math.random`) pour les identifiants de blocs (`markdown.ts`). Corrigé par une
vérification linéaire bornée sans regex (`isSlugParam`, testée) et par Web Crypto. Semgrep : 0 alerte après
correction. Le résumé « 0 alerte » de la Phase 3 était donc inexact : l'analyse locale d'alors avait été faite
avant ces lignes.

### Phase 4 — livré (ADR-0010)
- Stockage S3 **SeaweedFS** (et non MinIO, qui ne publie plus d'images gratuites), buckets privés quarantaine et
  médias, URLs présignées ≤ 15 min liées au type et à la taille.
- Analyse **ClamAV** en premier, puis type réel par octets magiques ; quarantaine + événement `MALWARE_DETECTED` +
  audit ; images ré-encodées sans métadonnées ; vidéos HLS 360/720/1080 + affiche par **FFmpeg dans le worker**
  BullMQ ; nettoyage des envois abandonnés toutes les 15 min.
- API `/media/*` (envoi, fin d'envoi, liste, détail, renommage, suppression refusée si utilisé, chapitres,
  sous-titres WebVTT, lecture HLS signée, accès signé), blocs `video`, `image`, `file`, `embed` (YouTube/Vimeo
  sans requête serveur) ; relecture et publication refusées si un média n'est pas disponible.
- Web : médiathèque `/studio/media` (progression d'envoi, suivi des analyses, chapitres, sous-titres), lecteur
  hls.js accessible (qualité, vitesse, chapitres, reprise, raccourcis clavier, sous-titres), sélecteur de média
  et URL YouTube/Vimeo dans l'éditeur, CSP élargie à la seule origine du stockage et à `frame-src` YouTube/Vimeo.
- Docker : services `seaweedfs`, `clamav`, `worker` (image avec FFmpeg). CI : SeaweedFS, ClamAV, FFmpeg,
  `REQUIRE_FFMPEG=1`, image worker construite et scannée par Trivy.

### Résultats mesurés Phase 4 (2026-12-15, Windows 10, Node 26.15.0, services du docker-compose)
| Commande | Résultat |
|---|---|
| `pnpm build` (content, API, web) | OK |
| `pnpm test` | content 25, API 37, web 30 tests passés |
| `pnpm --filter @itcamp/api test:e2e` (Windows) | 40 passés, 2 ignorés (FFmpeg absent sous Windows) |
| Tests e2e médias dans un conteneur Linux avec FFmpeg (`REQUIRE_FFMPEG=1`) | 9/9 passés, dont image ré-encodée sans métadonnées et vidéo transcodée en HLS avec segments signés, chapitres et sous-titres |
| `pnpm --filter @itcamp/web test:e2e` (Playwright + axe, Chrome) | 11/11 passés, dont le parcours médias (envoi direct au stockage, analyse, quarantaine d'un EICAR déguisé en PDF, document et vidéo YouTube dans une leçon, lien de téléchargement signé), sans violation CSP ni axe |
| `docker compose up --build -d` | OK ; migrate exit 0 ; api healthy ; worker démarré (job `cleanup` exécuté) ; `/fr/catalog` 200 |
| Semgrep (règles de la CI) | 0 alerte |
| Gitleaks | aucune fuite |
| `pnpm audit` | 0 vulnérabilité |

Régressions trouvées par la suite complète et corrigées : test de configuration production (endpoint S3 public
HTTPS désormais exigé) ; cases à cocher de l'atelier sous 24 px (axe `target-size`), agrandies.

### Reste ouvert (Phase 4)
- P4-09 transcriptions (Phase 7), P4-10 quotas de stockage et écran d'administration de la quarantaine.

### Correctif CI (Phase 2, commit c18d9af)
Le job « Lint, typecheck, tests, build » échouait sur GitHub à l'étape Playwright : les tests e2e de l'API,
lancés juste avant contre le même Redis et depuis 127.0.0.1, épuisaient la limite de connexions par IP (20 / 15 min)
et la connexion du test web recevait 429. Reproduit en local dans l'ordre de la CI (1 échec), corrigé en relevant
`RATE_LIMIT_LOGIN_PER_IP` pour le seul serveur API lancé par Playwright (limite par compte inchangée), puis 8/8.
Le job « Images Docker + Trivy + SBOM » apparaissait « skipped » car il dépend (`needs: quality`) du job en échec.

### Phase 3 — livré (2026-12-15)
- `packages/content` (`@itcamp/content`) : 30 types de blocs (schémas Zod stricts, partagés API/web), texte en ligne
  sans HTML, import/export Markdown, règles de workflow, slugs. Zod en mode `jitless` (CSP sans `unsafe-eval`).
- Base : domaines, catégories, tags, cours, modules, leçons (contenu JSONB), versions, publications (instantanés),
  historique des statuts, parcours. Voir DATABASE_DESIGN §3.1.
- API : `/authoring/*` (atelier), `/catalog/*` (public, instantanés publiés uniquement), `/admin/*` taxonomie.
  Workflow à quatre yeux, publication immédiate ou programmée, archivage, verrou optimiste, restauration, export.
- Web : catalogue, fiche de cours, lecture de leçon, parcours, atelier, éditeur par blocs (ADR-0009),
  administration du catalogue, FR/EN/AR (RTL).
- Docker : `packages/content` copié et construit dans les images API et web.

### Résultats mesurés (2026-12-15, Windows 10, Node 26.15.0)
| Commande | Résultat |
|---|---|
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck` | OK (0 erreur) |
| `pnpm test` | content 10, API 33, web 24 tests passés |
| `pnpm --filter @itcamp/api test:e2e` | 33 passés (21 Phases 1–2 + 12 Phase 3) |
| `pnpm build` | OK (4 tâches) |
| `pnpm --filter @itcamp/web test:e2e` (Playwright + axe, Chrome) | 10 passés, dont le parcours éditorial complet formateur → relecteur → admin (MFA activée via l'UI) → catalogue → lecture, FR et AR, sans violation CSP ni axe WCAG 2.2 AA |
| `docker compose up --build -d` | OK ; migrate exit 0 ; api healthy ; `/fr/catalog` 200 ; `/api/v1/catalog/courses` 200 |
| Semgrep (règles de la CI) | 0 alerte dans le code (seules les 3 règles pnpm déjà exclues, voir SC-01) |
| Gitleaks | historique git : aucune fuite ; répertoire : seulement `.env` et `.next/` locaux, ignorés par git |
| `pnpm audit --prod` | 0 vulnérabilité (KaTeX 0.16 → 0.19.1, avis bas GHSA-238p-pmpm-9mq7 corrigé) |

Bugs trouvés par les nouveaux tests et corrigés : `prepareBlocks` plantait sur les blocs FAQ et chronologie
(éléments objets) ; Zod 4 déclenchait une violation CSP `script-src eval` dans l'atelier.

### Reste ouvert
- P3-09 visibilités PRIVATE/RESTRICTED (Phase 5), P3-10 recherche plein texte, P3-11 compétences/prérequis/roadmaps.
- ADR-0009 (éditeur maison au lieu de Tiptap) validé par l'utilisateur le 2026-12-15.
- CI GitHub de la Phase 3 non encore observée (s'exécutera à l'ouverture d'une PR).
- Prochaine phase : Phase 4 (médias) selon ROADMAP.md.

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

## Phase 2 — ce qui est livré (web)

| Élément | Détail vérifié |
|---------|----------------|
| Proxy même origine `/api/v1` | route Next.js qui ne relaie qu'une liste blanche d'en-têtes (dont chaque `Set-Cookie`), refuse la traversée de chemin, limite le corps à 1 MiB ; le navigateur n'appelle jamais l'API directement |
| Pages | connexion, inscription (avec renvoi de l'email), vérification de l'email (confirmation par clic : un scanner de liens ne valide rien), mot de passe oublié, réinitialisation, second facteur (code ou code de récupération) |
| Mon compte | profil, MFA (QR code généré localement, clé manuelle, codes de récupération affichés une fois, régénération et désactivation avec réauthentification), changement de mot de passe, sessions actives (fermeture unitaire, « déconnecter les autres appareils ») |
| Administration | liste des utilisateurs, ajout/retrait de rôles (réauthentification demandée si l'API l'exige), journal d'audit et vérification d'intégrité ; l'affichage suit les permissions, l'API décide |
| Session côté serveur | l'état (connecté, MFA en attente, anonyme) est toujours demandé à l'API ; redirections serveur |
| CSP à nonce (P2-08) | nonce par requête, `script-src 'self' 'nonce-…' 'strict-dynamic'`, `connect-src 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` en HTTPS ; CSP `default-src 'none'` sur le proxy API |
| i18n | FR / EN / AR (RTL), messages d'erreur traduits par code, aucun détail technique affiché |

## Fonctionnalités en cours

Aucune.

## Fonctionnalités restantes

P8-09 à P8-13 et SC-01 (pnpm ≥ 10) du [BACKLOG](BACKLOG.md) ; fonctions absentes : [LIMITATIONS](docs/LIMITATIONS.md).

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
# Phase 5
pnpm --filter @itcamp/database exec prisma migrate dev --create-only --name phase5_learning   # puis SQL manuel
pnpm --filter @itcamp/database exec prisma migrate deploy
DATABASE_URL=<base vierge temporaire> prisma migrate deploy && prisma migrate diff --exit-code
pnpm --filter @itcamp/api test:e2e ; pnpm --filter @itcamp/web exec playwright test
docker run semgrep/semgrep semgrep scan <règles de la CI>   # sur `git archive HEAD`
docker run zricethezav/gitleaks git /repo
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

### Phase 2 — web (2026-12-14, Node 26.15.0, Chrome installé via Playwright `channel: chrome`)

| Suite | Résultat |
|-------|----------|
| `pnpm lint` / `pnpm typecheck` (web) | ✅ 0 erreur |
| Web — tests unitaires Vitest | ✅ 4 fichiers, **19 tests passés** (dont proxy : traversée de chemin, filtrage des en-têtes, Set-Cookie multiples ; CSP ; lecture du jeton CSRF) |
| Web — Playwright + axe | ✅ **8 tests passés** : 5 pages sans violation axe (WCAG 2.0/2.1/2.2 A et AA) ni violation CSP, page arabe en RTL, redirection d'un anonyme, parcours complet inscription → email Mailpit → vérification → erreur de connexion → connexion → compte (cookie de session HttpOnly, illisible en JavaScript, page accessible) → déconnexion |
| Vérification manuelle dans le navigateur | ✅ inscription, vérification, connexion, activation MFA par QR code, connexion avec un code de récupération, page compte en arabe, administration (attribution de rôle, chaîne d'audit « intègre : 70 entrées »), aucune violation CSP en console |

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

Phase 2 (2026-12-15) : `docker compose up --build -d` → code de sortie 0. `migrate` : Exited (0), `api` :
healthy, `web` : démarré ; via le proxy web, `GET /api/v1/health/ready` → `{"status":"ok",...}` ; CSP à nonce
présente ; `api` et `web` en UID 1000. **La suite Playwright + axe (8 tests) passe contre ces conteneurs.**
Compose complété : `MFA_ENCRYPTION_KEY` (obligatoire), `WEB_BASE_URL`, SMTP vers Mailpit, `TRUST_PROXY=true`
(le web est le seul intermédiaire de l'API).

Phase 1 : Résultat de `docker compose up --build -d` (2026-12-14) : code de sortie 0.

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
9. Phase 8 : cours publié introuvable un instant (horloges de l'API et de PostgreSQL différentes) : corrigé, testé à ±5 s.
10. Phase 8 : mot de passe dans l'adresse si un formulaire partait avant JavaScript : corrigé, testé.
11. Phase 8 : inscription en erreur 500 sur une base neuve (rôles absents) : la migration ajoute les données de référence.
12. Windows refuse de lancer les navigateurs de test téléchargés : Firefox et WebKit sont testés par la CI seulement.

## Risques résiduels

| Risque | Niveau | Traitement |
|--------|--------|------------|
| `style-src 'unsafe-inline'` dans la CSP web | Faible | requis par React/next-font ; scripts strictement à nonce |
| Limite par IP contournable si l'API est exposée hors du proxy web (`TRUST_PROXY`) | Faible | n'exposer l'API qu'au proxy ; la limite par compte reste effective |
| Emails envoyés pendant la requête (latence SMTP visible) | Faible | à passer dans la file du worker si le fournisseur est lent |
| Sauvegardes sur la même machine, sans archivage continu | Élevé en production | P8-10, avant toute mise en production |
| Cours et questions envoyés à Google avec Gemini | Moyen | assistant désactivable ; avertissement dans l'interface |
| `MFA_ENCRYPTION_KEY` non remplaçable sans reconfigurer la MFA | Moyen | P8-13 |
| Versions récentes (Next 16, NestJS 12, Prisma 7, ESLint 10) | Faible à moyen | Dependabot + tests |
| Pas de licence choisie | — | décision du porteur du projet |

## Prochaine action

En pause, développement terminé. À faire par l'utilisateur : ouvrir et fusionner les PR dans l'ordre (Phase 6, qui contient
les Phases 4 et 5, puis 7, puis 8), puis prendre les décisions de [PRODUCTION.md](docs/operations/PRODUCTION.md) avant toute
mise en ligne.
