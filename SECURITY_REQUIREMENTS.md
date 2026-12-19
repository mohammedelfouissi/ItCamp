# ItCamp — Exigences de sécurité

Version 0.1 — 2026-12-14. Niveau visé : **OWASP ASVS 5.0 niveau 2**, contrôles renforcés pour les opérations
administratives. Aucune conformité n'est revendiquée tant que les tests correspondants n'ont pas été exécutés et
consignés (voir la matrice de traçabilité, section 12).

Référentiels : OWASP Top 10 (2025), OWASP API Security Top 10 (2023), ASVS 5.0, OWASP Top 10 for LLM
Applications (2025), CWE Top 25, NIST SSDF (SP 800-218), NIST SP 800-63B, RFC 9700, RFC 9457.

## 1. Authentification (SR-AUTH)

| ID | Exigence |
|----|----------|
| SR-AUTH-1 | Mots de passe hachés avec **Argon2id** (m = 19 MiB, t = 2, p = 1 minimum, conformément à l'OWASP Password Storage Cheat Sheet ; paramètres revus selon le matériel de production) |
| SR-AUTH-2 | Longueur minimale 12, maximale 128 ; pas de règles de composition ; refus des mots de passe connus comme compromis (liste locale, pas d'appel externe par défaut) |
| SR-AUTH-3 | Session serveur : token aléatoire de 256 bits, seul son hash SHA-256 est stocké ; cookie `__Host-itc_sid`, HttpOnly, Secure (prod), SameSite=Lax, Path=/ |
| SR-AUTH-4 | Rotation de l'identifiant de session à la connexion et à l'élévation (MFA, changement de mot de passe) |
| SR-AUTH-5 | Expiration absolue 7 jours, inactivité 30 min pour les rôles administratifs, 24 h sinon (configurables) |
| SR-AUTH-6 | Réauthentification (mot de passe ou TOTP < 10 min) pour les opérations sensibles |
| SR-AUTH-7 | Messages et temps de réponse identiques que le compte existe ou non |
| SR-AUTH-8 | Rate limiting connexion : 5 échecs / 15 min par compte, 20 / 15 min par IP, verrouillage progressif sans déni total |
| SR-AUTH-9 | TOTP (RFC 6238) ; secret chiffré au repos (AES-256-GCM, clé hors base) ; codes de récupération hachés |
| SR-AUTH-10 | Aucun token sensible dans `localStorage` ou `sessionStorage` |

## 2. Autorisation (SR-AZ)

| ID | Exigence |
|----|----------|
| SR-AZ-1 | Guard global « deny by default » : toute route sans décorateur `@Public()` ou `@RequirePermissions()` est refusée |
| SR-AZ-2 | Contrôle au niveau objet (BOLA/IDOR) dans les services, pas seulement dans les contrôleurs |
| SR-AZ-3 | Contrôle au niveau propriété : DTO de sortie explicites (aucune entité Prisma renvoyée brute) |
| SR-AZ-4 | Rôles et permissions lus depuis la session serveur, jamais depuis le client |
| SR-AZ-5 | Tests automatisés d'accès horizontal et vertical pour chaque ressource possédée |

## 3. Validation et encodage (SR-VAL)

| ID | Exigence |
|----|----------|
| SR-VAL-1 | `ValidationPipe` global : `whitelist`, `forbidNonWhitelisted`, `transform` ; schémas Zod partagés côté client |
| SR-VAL-2 | Limite de taille de corps (1 MiB JSON par défaut), limites de pagination (max 100) |
| SR-VAL-3 | Requêtes SQL uniquement via Prisma ou `$queryRaw` avec template tags (jamais `$queryRawUnsafe` sur entrée utilisateur) |
| SR-VAL-4 | Contenu riche stocké en JSON structuré (blocs), rendu par composants React ; HTML éventuel assaini avec DOMPurify (liste blanche) |
| SR-VAL-5 | Protection prototype pollution : rejet des clés `__proto__`, `constructor`, `prototype` dans les JSON libres |
| SR-VAL-6 | Redirections uniquement vers des chemins relatifs internes (anti open-redirect) |

## 4. Sécurité HTTP (SR-HTTP)

| ID | Exigence |
|----|----------|
| SR-HTTP-1 | TLS 1.2+ (1.3 préféré) en production, HSTS `max-age=31536000; includeSubDomains` |
| SR-HTTP-2 | CSP stricte à nonce pour le web ; `default-src 'none'` pour l'API ; `frame-ancestors 'none'` |
| SR-HTTP-3 | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictive |
| SR-HTTP-4 | CORS : liste blanche d'origines explicites, jamais `*` avec credentials |
| SR-HTTP-5 | CSRF : SameSite=Lax + vérification `Origin`/`Sec-Fetch-Site` + token double-submit pour les requêtes mutantes |
| SR-HTTP-6 | Erreurs au format RFC 9457 `application/problem+json`, sans stack trace en production |
| SR-HTTP-7 | `trust proxy` limité au reverse proxy connu ; validation du header Host |

## 5. Fichiers (SR-FILE)

Taille max par type, détection du type réel (magic bytes), noms générés (UUID), stockage en bucket de quarantaine
privé, scan ClamAV, liste blanche de formats, aucun service des fichiers depuis un chemin local, limites de
décompression (taille totale, ratio, nombre d'entrées), suppression des métadonnées EXIF, URLs signées ≤ 15 min.

## 6. SSRF (SR-SSRF)

Pas de récupération d'URL arbitraire côté serveur. Pour les intégrations : liste blanche de fournisseurs (YouTube,
Vimeo), schéma `https` uniquement, résolution DNS contrôlée et blocage des plages privées/link-local/metadata
(`169.254.169.254`), vérification de chaque redirection, timeout 5 s, taille max de réponse, egress réseau limité
dans Docker.

## 7. Données et secrets (SR-DATA)

| ID | Exigence |
|----|----------|
| SR-DATA-1 | Aucun secret dans le dépôt ; `.env.example` avec valeurs fictives ; Gitleaks en CI et en pre-commit |
| SR-DATA-2 | Validation de la configuration au démarrage ; refus de démarrer en production avec des secrets par défaut |
| SR-DATA-3 | Redaction Pino des champs `password`, `token`, `authorization`, `cookie`, `secret`, `totp` |
| SR-DATA-4 | Comptes PostgreSQL séparés : `itcamp_migrator` (DDL) et `itcamp_app` (DML) |
| SR-DATA-5 | Sauvegardes chiffrées, stockage séparé, restauration testée |
| SR-DATA-6 | Minimisation, durées de conservation configurables, export et suppression des données personnelles |

## 8. Disponibilité et abus (SR-DOS)

Rate limiting Redis par IP et par identité (`@nestjs/throttler` + stockage Redis), quotas IA par utilisateur,
timeouts HTTP (15 s par défaut), limites de concurrence des workers, files BullMQ avec backoff et DLQ.
Une protection DDoS volumétrique relève de l'infrastructure (CDN/WAF) et n'est **pas** assurée par l'application.

## 9. IA (SR-AI) — OWASP LLM Top 10

| Risque | Contrôle |
|--------|----------|
| LLM01 Prompt injection | Contenus récupérés encadrés comme données non fiables ; instructions système séparées ; pas d'outils privilégiés |
| LLM02 Divulgation | Filtrage par permissions **avant** construction du contexte ; aucun secret dans les prompts |
| LLM04 Data poisoning | Indexation uniquement des contenus publiés et validés |
| LLM05 Traitement de sortie | Sortie rendue comme Markdown assaini, jamais exécutée |
| LLM06 Agentivité excessive | Le LLM n'a aucun accès direct à la base ni à l'API |
| LLM10 Consommation | Quotas, limites de tokens, timeouts, budget mensuel configurable |

## 10. Conteneurs et chaîne logicielle (SR-SC)

Images officielles maintenues, builds multi-stage, utilisateur non-root, `read_only` + `tmpfs` quand possible,
`cap_drop: [ALL]`, `no-new-privileges`, limites CPU/RAM, réseaux séparés (front/back), pas de socket Docker monté.
CI : lockfile figé (`--frozen-lockfile`), Semgrep (SAST), `pnpm audit` + Trivy (SCA, conteneurs), Gitleaks,
SBOM CycloneDX, Dependabot, permissions GitHub Actions minimales (`contents: read`), actions épinglées.
Politique : vulnérabilité **critique** non traitée ⇒ build bloqué ; **haute** ⇒ correction sous 7 jours ou
exception documentée ; moyenne/basse ⇒ backlog.

## 11. Journalisation et audit (SR-LOG)

Événements audités : connexions, échecs, changements de rôles/permissions, opérations admin, publications,
suppressions sensibles, changements de configuration, révocations de sessions. Table `audit_logs` en ajout seul
(le rôle `itcamp_app` n'a pas `UPDATE`/`DELETE` sur cette table), chaînage de hash (`prev_hash`) pour détecter
l'altération. Identifiant de corrélation propagé (`X-Request-Id`).

## 12. Matrice de traçabilité (extrait, mise à jour à chaque phase)

| Menace | Exigence | Contrôle | Test | Résultat | Risque résiduel |
|--------|----------|----------|------|----------|-----------------|
| Fuite de secrets dans les logs | SR-DATA-3 | Redaction Pino | `logger.config.spec.ts` | Phase 1 — voir PROJECT_STATUS | Faible |
| Configuration non sûre en prod | SR-DATA-2 | Validation Zod de l'environnement | `env.schema.spec.ts` | Phase 1 — voir PROJECT_STATUS | Faible |
| Stack trace exposée | SR-HTTP-6 | Filtre d'exceptions RFC 9457 | `problem-details.filter.spec.ts` | Phase 1 — voir PROJECT_STATUS | Faible |
| Headers manquants | SR-HTTP-2/3 | Helmet | `app.e2e-spec.ts` | Phase 1 — voir PROJECT_STATUS | Moyen (CSP web en Phase 2) |
| Credential stuffing / force brute | SR-AUTH-8 | Rate limiter Redis (compte + IP), 429 + `Retry-After` | `auth.e2e-spec.ts` | ✅ Phase 2 | Faible |
| Énumération de comptes | SR-AUTH-7 | Réponses et coût argon2 identiques | `auth.e2e-spec.ts` | ✅ Phase 2 (réponses ; temps non mesuré statistiquement) | Faible |
| Mots de passe faibles | SR-AUTH-1/2 | argon2id + politique NIST | `security.spec.ts`, `auth.e2e-spec.ts` | ✅ Phase 2 | Faible |
| Vol / fixation de session | SR-AUTH-3/4/5 | Jeton opaque haché, cookie HttpOnly/SameSite, rotation, expirations | `auth.e2e-spec.ts` | ✅ Phase 2 | Faible |
| CSRF | SR-HTTP-5 | Origin/Sec-Fetch-Site + double-submit signé | `auth.e2e-spec.ts` | ✅ Phase 2 | Faible |
| IDOR/BOLA | SR-AZ-2 | Vérification de propriété (sessions) | `auth.e2e-spec.ts` | ✅ Phase 2 (à étendre à chaque ressource) | Faible |
| Élévation de privilèges / mass assignment | SR-AZ-1/4, SR-VAL-1 | Guard deny-by-default, permissions, DTO whitelist, règles d'attribution des rôles | `auth.e2e-spec.ts`, `security.spec.ts` | ✅ Phase 2 | Faible |
| Compromission d'un compte privilégié | SR-AUTH-6/9 | MFA TOTP obligatoire, anti-rejeu, réauthentification récente | `auth.e2e-spec.ts`, `security.spec.ts` | ✅ Phase 2 | Faible |
| Altération du journal d'audit | SR-LOG | Trigger append-only + chaînage par hash | `app.e2e-spec.ts`, `security.spec.ts`, `auth.e2e-spec.ts` | ✅ Phase 2 | Faible |
| Upload malveillant | SR-FILE | Bucket de quarantaine privé, ClamAV avant toute lecture, type réel par octets magiques, liste blanche, tailles max, images ré-encodées sans métadonnées, noms générés, URLs signées ≤ 15 min | `media.e2e-spec.ts`, `media.spec.ts` (Playwright) | ✅ Phase 4 | Faible |
| SSRF via vidéos externes | SR-SSRF | Aucune requête serveur : URL analysée localement, YouTube/Vimeo seulement, iframe sandbox + `frame-src` | `media.test.ts` (content), `block-renderer.test.tsx`, `media.spec.ts` | ✅ Phase 4 | Faible |
| Accès aux médias d'autrui | SR-AZ-2 | Propriétaire ou `media:manage` ; lecture via publication en ligne ou relecture ; 404 sinon | `media.e2e-spec.ts` | ✅ Phase 4 | Faible |
| IDOR sur notes, favoris, progression | SR-AZ-2 | Requêtes filtrées par l'utilisateur de session, 404 pour l'objet d'autrui | `learning.e2e-spec.ts` | ✅ Phase 5 | Faible |
| Accès aux cours fermés | SR-AZ-1/2 | Visibilités RESTRICTED/PRIVATE (ADR-0011), accès accordé par l'équipe et audité | `learning.e2e-spec.ts`, `learning.spec.ts` (Playwright) | ✅ Phase 5 | Faible |
| Fuite par la recherche | SR-AZ-2, SR-VAL | Filtre de visibilité en SQL, extraits sans HTML (marqueurs de contrôle rendus en `<mark>`), paramètres liés | `learning.e2e-spec.ts`, `roadmap.test.ts` | ✅ Phase 5 | Faible |
| Falsification de score, fuite des corrigés | SR-AZ-2, SR-VAL | Score serveur sur instantané figé, vue publique sans clé, réponses au schéma strict, échéance serveur | `assessment.e2e-spec.ts`, `assessment.test.ts` | ✅ Phase 6 | Faible |
| IDOR sur tentatives, soumissions, decks, cartes, certificats | SR-AZ-2 | Contrôle objet dans chaque service, 404 pour l'objet d'autrui | `assessment.e2e-spec.ts` | ✅ Phase 6 | Faible |
| Rendus de fichiers et liens | SR-FILE, SR-SSRF | PDF via ClamAV + type réel, lien GitHub validé sans requête serveur | `assessment.e2e-spec.ts`, `assessment.spec.ts` (Playwright) | ✅ Phase 6 | Faible |
| Certificats | SR-AZ-1, SR-DOS, SR-LOG | Identifiant 128 bits, vérification publique limitée par IP et minimale, révocation admin journalisée et en ajout seul | `assessment.e2e-spec.ts`, `assessment.spec.ts` | ✅ Phase 6 | Faible |
| Abus de la recherche | SR-DOS | Limite par IP, longueur de requête et nombre de résultats bornés | `learning.e2e-spec.ts` | ✅ Phase 5 | Faible |
| Prompt injection | SR-AI | Extraits encadrés comme données, aucun outil, sorties sans lien ni HTML, citations vérifiées | `test_service.py`, `ai.e2e-spec.ts`, `ai.test.ts` | ✅ Phase 7 | Moyen (intrinsèque) |
| Fuite par l'assistant, conversations et brouillons d'autrui | SR-AI, SR-AZ-2 | Droits en SQL avant l'appel au modèle, 404 pour l'objet d'autrui | `ai.e2e-spec.ts` | ✅ Phase 7 | Faible |
| Consommation IA | SR-AI, SR-DOS | Quotas atomiques, budget mensuel, délais, interrupteur | `ai.e2e-spec.ts` | ✅ Phase 7 | Faible |
