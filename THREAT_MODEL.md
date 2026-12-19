# ItCamp — Modèle de menaces (STRIDE)

Version 0.1 — 2026-12-14. Revue obligatoire à la fin de chaque phase et à chaque nouvelle surface d'attaque.

## 1. Actifs critiques

| Actif | Sensibilité | Justification |
|-------|-------------|---------------|
| Identifiants (hash de mots de passe, secrets TOTP, codes de récupération) | Critique | Compromission de comptes |
| Sessions actives | Critique | Usurpation |
| Comptes admin / super_admin | Critique | Contrôle total de la plateforme |
| Données personnelles (email, profil, progression, notes) | Haute | Vie privée, RGPD / loi 09-08 |
| Contenus non publiés et payants futurs | Moyenne | Propriété intellectuelle des formateurs |
| Réponses correctes des quiz | Moyenne | Intégrité des évaluations et certificats |
| Certificats | Moyenne | Réputation, fraude |
| Journaux d'audit | Haute | Non-répudiation |
| Clés API (Gemini, S3, SMTP) | Critique | Coûts, accès aux données |
| Index vectoriel | Moyenne | Peut contenir des extraits de contenus restreints |

## 2. Acteurs de menace

| Acteur | Capacité | Motivation |
|--------|----------|------------|
| Visiteur anonyme malveillant | Faible à moyenne, automatisation | Abus, spam, scraping, credential stuffing |
| Apprenant malveillant | Compte valide | Triche aux quiz, accès aux contenus d'autrui, élévation |
| Formateur malveillant ou compromis | Upload, contenus riches | XSS stockée, fichiers malveillants, prompt injection indirecte |
| Administrateur compromis | Élevée | Exfiltration massive |
| Attaquant de la chaîne logicielle | Dépendance npm/PyPI/image Docker compromise | Exécution de code |
| Bot volumétrique | Élevée | Déni de service |

## 3. Frontières de confiance et DFD

```mermaid
flowchart LR
  subgraph Internet[Zone Internet — non fiable]
    U[Utilisateur / Navigateur]
  end
  subgraph DMZ[Zone DMZ]
    N[Nginx TLS / WAF]
  end
  subgraph App[Zone applicative]
    W[web Next.js]
    A[api NestJS]
    K[worker]
    I[ai-service]
  end
  subgraph Data[Zone données — non exposée]
    P[(PostgreSQL)]
    R[(Redis)]
    S[(Stockage objet)]
  end
  subgraph Ext[Tiers]
    L[LLM provider]
    E[SMTP]
  end
  U -- TB1 HTTPS --> N
  N -- TB2 --> W
  N -- TB2 --> A
  A -- TB3 --> P
  A -- TB3 --> R
  A -- TB3 --> S
  U -- TB1 URL présignée --> S
  A -- TB4 --> I
  I -- TB5 HTTPS --> L
  K -- TB5 --> E
  K -- TB3 --> S
```

- **TB1** Internet ↔ proxy : toutes les entrées sont non fiables.
- **TB2** proxy ↔ applications : headers du proxy fiables uniquement depuis l'IP du proxy.
- **TB3** applications ↔ données : réseau Docker interne, comptes à moindre privilège.
- **TB4** API ↔ service IA : authentification par secret partagé interne, timeout, quota.
- **TB5** sortie vers tiers : egress limité, secrets jamais journalisés.

## 4. Points d'entrée

`/api/v1/*` (REST), pages Next.js (SSR), URLs présignées S3, webhooks (futurs), contenus uploadés, contenus riches
des formateurs, requêtes à l'assistant IA, documents indexés (injection indirecte), variables d'environnement et
images Docker (chaîne logicielle).

## 5. Analyse STRIDE

Probabilité (P) et impact (I) notés 1–3 ; risque = P × I (1–9).

| ID | STRIDE | Menace | P | I | R | Contre-mesures | Phase |
|----|--------|--------|---|---|---|----------------|-------|
| T01 | S | Credential stuffing / password spraying | 3 | 3 | 9 | Rate limiting IP+compte, Argon2id, MFA, mots de passe compromis refusés, alertes | 2 |
| T02 | S | Vol de session (XSS, réseau) | 2 | 3 | 6 | Cookie HttpOnly Secure `__Host-`, CSP, HSTS, rotation | 2 |
| T03 | S | Fixation de session | 1 | 3 | 3 | Rotation à la connexion | 2 |
| T04 | T | XSS stockée via contenu de formateur | 2 | 3 | 6 | Blocs JSON typés, pas de HTML brut, DOMPurify, CSP à nonce | 3 |
| T05 | T | Falsification de scores de quiz | 3 | 2 | 6 | Score serveur, réponses jamais envoyées avant la fin, tentatives signées côté serveur | 6 |
| T06 | T | Mass assignment (ex. `role` dans le profil) | 2 | 3 | 6 | `whitelist` + `forbidNonWhitelisted`, DTO explicites | 1–2 |
| T07 | T | Altération des journaux d'audit | 1 | 3 | 3 | Ajout seul, chaînage de hash, privilèges SQL | 2 |
| T08 | R | Contestation d'une action admin | 2 | 2 | 4 | Audit avec acteur, IP, corrélation | 2 |
| T09 | I | IDOR/BOLA sur notes, soumissions, progression | 3 | 3 | 9 | Contrôle objet dans les services, tests horizontaux | 2+ |
| T10 | I | Énumération de comptes | 3 | 1 | 3 | Réponses uniformes, timing constant | 2 |
| T11 | I | Fuite de fichiers privés | 2 | 3 | 6 | Bucket privé, URLs signées courtes après contrôle | 4 |
| T12 | I | Fuite via IA (contexte non autorisé) | 2 | 3 | 6 | Filtrage permissions avant retrieval, métadonnées ACL par chunk | 7 |
| T13 | I | Secrets dans logs / erreurs / bundle front | 2 | 3 | 6 | Redaction Pino, RFC 9457 sans stack, seules variables `NEXT_PUBLIC_*` exposées | 1 |
| T14 | D | Saturation login / recherche / IA | 3 | 2 | 6 | Throttler, pagination bornée, timeouts, quotas IA | 2–7 |
| T15 | D | Zip bomb / vidéo géante | 2 | 2 | 4 | Limites de taille, ratio de décompression, quotas worker | 4 |
| T16 | D | DDoS volumétrique | 2 | 3 | 6 | CDN/WAF en production (hors application) | 8 |
| T17 | E | Élévation verticale (learner → admin) | 2 | 3 | 6 | Guard global deny-by-default, permissions serveur, tests | 2 |
| T18 | E | Upload exécutable / RCE via FFmpeg | 1 | 3 | 3 | Worker isolé non-root, FFmpeg à jour, formats limités, pas de réseau sortant | 4 |
| T19 | E | SSRF via URL externe | 2 | 3 | 6 | Liste blanche, blocage IP privées, pas de fetch arbitraire | 4 |
| T20 | E | Prompt injection indirecte menant à une action | 2 | 2 | 4 | LLM sans outils privilégiés, sortie non exécutée | 7 |
| T21 | T/E | Dépendance compromise | 2 | 3 | 6 | Lockfile figé, SCA, Trivy, SBOM, Dependabot, revue | 1 |
| T22 | I | Exposition de PostgreSQL/Redis | 1 | 3 | 3 | Ports non publiés hors dev, réseau interne, mots de passe | 1 |
| T23 | T | CSRF sur actions mutantes | 2 | 2 | 4 | SameSite, vérification Origin, token double-submit | 2 |
| T24 | I | Cache deception / poisoning | 1 | 2 | 2 | `Cache-Control: private, no-store` sur réponses authentifiées, clé de cache maîtrisée | 2 |

## 6. Registre des risques

| Risque | Score | Statut | Propriétaire | Risque résiduel attendu |
|--------|-------|--------|--------------|-------------------------|
| T01 credential stuffing | 9 | **Mitigé (Phase 2)** : limites par compte et par IP (429), argon2id, liste de mots de passe courants, MFA TOTP (obligatoire pour les rôles privilégiés en production) ; testé e2e | Sécurité | Faible |
| T02 vol de session | 6 | **Mitigé (Phase 2)** : jeton opaque haché, cookie HttpOnly/SameSite (`__Host-` + Secure en HTTPS), CSP web à nonce, expirations ; HSTS à activer au déploiement HTTPS | Sécurité | Faible |
| T03 fixation de session | 3 | **Mitigé (Phase 2)** : rotation à la connexion, après MFA et après changement de mot de passe ; testé e2e | Sécurité | Faible |
| T06 mass assignment | 6 | **Mitigé (Phase 2)** : DTO whitelist + forbidNonWhitelisted ; test e2e (`roles` refusé) | Backend | Faible |
| T07 / T08 audit | 3–4 | **Mitigé (Phase 2)** : trigger append-only + chaînage par hash, acteur/IP/request-id, vérification via l'admin ; **Phase 8** : le compte SQL de l'application ne peut ni modifier ni supprimer une entrée (testé) | DevSecOps | Faible |
| T09 IDOR/BOLA | 9 | **Mitigé (Phases 2–3)** : sessions, et cours/leçons/versions (un formateur ne voit ni ne modifie le cours d'un autre : 404) ; testé e2e ; à tester sur chaque nouvelle ressource | Backend | Faible si tests systématiques |
| XSS stocké via le contenu des cours | 9 | **Mitigé (Phase 3)** : blocs JSON au schéma strict, aucun HTML d'auteur rendu, liens limités à https et chemins internes, KaTeX MathML `trust: false`, CSP à nonce sans `unsafe-eval` ; testé (unitaires + Playwright CSP) | Frontend | Faible |
| Publication non relue / auto-approbation | 6 | **Mitigé (Phase 3)** : workflow côté serveur, relecteur ≠ propriétaire, publication réservée à `course:publish` (rôle privilégié avec MFA), journal d'audit et historique des statuts en ajout seul ; testé e2e | Backend | Faible |
| Perte de contenu (écrasement concurrent) | 4 | **Mitigé (Phase 3)** : verrou optimiste (409 `version_conflict`), versions en ajout seul et restauration | Backend | Faible |
| Upload malveillant (malware, polyglotte, faux type) | 9 | **Mitigé (Phase 4)** : envoi direct dans un bucket de quarantaine privé, ClamAV en premier, type réel par octets magiques, liste blanche sans SVG/HTML/archives, quarantaine + événement de sécurité ; testé e2e (EICAR déguisé en PDF, faux type) et Playwright | Sécurité | Faible (dépend des signatures ClamAV) |
| Bombe de décompression / fichier hors norme | 6 | **Mitigé (Phase 4)** : tailles max par type signées dans l'URL d'envoi, 50 MP max par image, durée max des vidéos, délais FFmpeg, worker limité en CPU/mémoire, `/tmp` borné | Backend | Faible |
| Fuite de métadonnées (EXIF/GPS) | 4 | **Mitigé (Phase 4)** : images ré-encodées par FFmpeg sans métadonnées ; testé e2e | Backend | Faible |
| Injection de commande via FFmpeg | 6 | **Mitigé (Phase 4)** : `spawn` sans shell, arguments fixes, chemins générés par le serveur | Backend | Faible |
| SSRF via URL de vidéo | 6 | **Mitigé (Phase 4)** : aucune récupération serveur ; YouTube/Vimeo par identifiant validé | Backend | Très faible |
| Partage de liens de médias | 3 | **Accepté** : URLs signées de 15 min au plus, régénérées à chaque lecture ; pas de DRM | Produit | Faible |
| T10 énumération | 3 | **Mitigé (Phase 2)** : réponses identiques (inscription, connexion, mot de passe oublié), coût argon2 identique ; temps non mesuré statistiquement | Sécurité | Faible |
| T17 élévation verticale | 6 | **Mitigé (Phase 2)** : guard deny-by-default, permissions serveur, pas d'auto-attribution, rôles admin réservés au super admin réauthentifié ; testé e2e | Sécurité | Faible |
| T23 CSRF | 4 | **Mitigé (Phase 2)** : SameSite=Lax, Origin/Sec-Fetch-Site, double-submit signé ; testé e2e | Sécurité | Faible |
| T09 IDOR sur notes, favoris, collections, progression | 9 | **Mitigé (Phase 5)** : toutes les requêtes filtrent par `user_id` de la session ; objet d'autrui → 404 ; aucune route ne prend un identifiant d'utilisateur ; testé e2e (lecture, modification, suppression, rangement dans la collection d'autrui) | Backend | Faible |
| Fuite de contenu RESTRICTED/PRIVATE via la recherche | 6 | **Mitigé (Phase 5)** : filtre de visibilité dans la requête SQL elle-même ; leçons RESTRICTED/PRIVATE seulement pour les inscrits ; extraits seulement si le visiteur peut lire la leçon ; UNLISTED jamais listé ; testé e2e | Backend | Faible |
| Contournement de l'inscription (cours fermé) | 6 | **Mitigé (Phase 5)** : auto-inscription refusée hors PUBLIC/UNLISTED ; accès accordé seulement par l'équipe du cours, journalisé ; PRIVATE répond 404 ; médias lisibles seulement pour un inscrit | Backend | Faible |
| Saturation par la recherche ou les écritures de progression | 4 | **Mitigé (Phase 5)** : limite par IP pour la recherche, par compte pour les écritures, requêtes bornées (q ≤ 100, ≤ 50 résultats), plafonds par utilisateur (1 000 notes par cours, 1 000 favoris, 50 collections) | Backend | Faible |
| Usurpation d'IP pour contourner la limite par IP | 3 | **Mitigé sous condition (Phase 8)** : Next.js conserve l'en-tête reçu, donc le site doit être derrière `edge` (nginx), qui le remplace ; vérifié en local. Limite par compte non contournable | DevOps | Faible |
| Injection CSS (`style-src 'unsafe-inline'`) | 2 | **Accepté** : nécessaire aux styles en ligne de React/next-font ; scripts strictement à nonce | Frontend | Faible |
| T05 falsification de score | 6 | **Mitigé (Phase 6)** : score calculé par le serveur sur l'instantané figé de la tentative ; le client n'envoie que des réponses au schéma strict (champ en trop → 400) ; échéance contrôlée par le serveur (délai de grâce 5 s) ; testé e2e | Backend | Faible |
| Fuite des bonnes réponses | 6 | **Mitigé (Phase 6)** : vue publique calculée sans clé, classement toujours mélangé, corrigés seulement selon la politique du quiz après soumission ; testé e2e (aucune clé dans la réponse de démarrage, politique « jamais ») | Backend | Faible |
| T09 IDOR sur tentatives, soumissions, decks, cartes, certificats | 9 | **Mitigé (Phase 6)** : chaque objet est chargé puis comparé à l'utilisateur de session ou à l'équipe du cours ; sinon 404 ; testé e2e | Backend | Faible |
| Falsification ou énumération de certificats | 6 | **Mitigé (Phase 6)** : identifiant de 128 bits aléatoires, vérification publique limitée par IP et sans email ni motif de révocation, révocation réservée à `certificate:revoke` (admin avec MFA) et journalisée ; mention « interne, non accrédité » | Sécurité | Faible |
| Fichier ou lien malveillant dans un rendu | 6 | **Mitigé (Phase 6)** : PDF seulement, même chaîne ClamAV + type réel que la médiathèque ; lien GitHub validé sans jamais être récupéré par le serveur (pas de SSRF) ; rien n'est exécuté (ADR-0007) ; lien ouvert avec `rel="noopener noreferrer nofollow"` | Sécurité | Faible |
| Publication d'un quiz hors relecture éditoriale | 3 | **Accepté (ADR-0012)** : réservé à l'équipe du cours, journalisé ; contenu visible des seuls inscrits | Produit | Faible |
| T12 fuite d'un cours fermé par l'IA | 6 | **Mitigé (Phase 7)** : droits vérifiés dans la requête SQL de recherche, avant tout appel au modèle ; portée revérifiée à chaque question ; testé e2e (cours restreint, inscription retirée) et avec Gemini | Backend | Faible |
| Injection de prompt directe ou indirecte | 6 | **Réduit (Phase 7)** : contenus encadrés comme données, modèle sans outil ni secret, liens et HTML retirés des réponses ; 2 essais réels réussis avec Gemini, ce qui ne prouve pas une résistance générale | Sécurité | Moyen (risque intrinsèque, impact limité à une mauvaise réponse) |
| Coût ou saturation par l'IA | 6 | **Mitigé (Phase 7)** : limite par minute, quotas par compte, budget mensuel, réservation atomique, délais bornés ; testé e2e | Backend | Faible |
| Données envoyées à un fournisseur externe | 6 | **Accepté sous condition** : avec Gemini, les cours publiés (restreints et privés compris) et les questions partent chez Google ; offre gratuite réservée aux essais ; avertissement dans l'interface, interrupteur administrateur | Produit | Moyen ; décision à prendre avant production |
| T13 fuite de secrets | 6 | **Mitigé partiellement (Phases 1 et 8)** : redaction des logs, erreurs sans stack, formulaires en `POST` (aucun mot de passe dans l'adresse, même sans JavaScript), traces sans chaîne de requête | DevSecOps | Faible |
| T21 chaîne logicielle | 6 | **Mitigé partiellement (Phase 1)** : lockfile, CI avec audit et Gitleaks | DevSecOps | Moyen (risque intrinsèque) |
| T22 exposition DB | 3 | **Mitigé (Phase 1)** : ports liés à 127.0.0.1 en dev | DevOps | Faible |
| T16 DDoS | 6 | Accepté au niveau applicatif, à traiter par l'infra | Infra | Dépend du fournisseur |
| Autres | — | Ouverts, planifiés par phase | — | — |

## 7. Hypothèses de sécurité

- Le poste de développement et le compte GitHub sont protégés par leur propriétaire (MFA GitHub recommandé).
- Les tests actifs (ZAP, k6 stress) ne sont exécutés que sur l'environnement local ou un staging explicitement autorisé.
