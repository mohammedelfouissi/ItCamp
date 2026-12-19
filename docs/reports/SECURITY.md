# Rapport de sécurité — Phase 8 (2026-12-19)

Tests menés sur un environnement local. Ce n'est ni un audit indépendant ni un test d'intrusion, et **aucune conformité
n'est revendiquée** (ASVS, RGPD, loi 09-08). Un audit externe est recommandé avant une ouverture au public.

## Ce qui a été fait

| Contrôle | Résultat |
|---|---|
| Analyse active ZAP de l'API, connectée comme apprenant, sur une copie de la base | 162 requêtes importées d'OpenAPI ; 0 échec, 3 avertissements, 119 contrôles passés |
| Exploration passive ZAP du site, après corrections | 502 URLs ; 0 échec, 9 avertissements, 59 contrôles passés |
| Tests d'accès (API e2e) | voir [TESTS.md](TESTS.md) : accès aux objets d'autrui, rôles, CSRF, sessions, limites |
| Compte SQL de l'application | création de table, modification et suppression dans l'audit refusées (test automatique) |
| Configuration de production démarrée en local (HTTPS, certificat d'essai) | redirection vers HTTPS, HSTS, API docs absentes, média sans signature refusé, fausses adresses IP sans effet sur les limites |
| Semgrep, Gitleaks, audit des dépendances, Trivy | à chaque exécution de la CI ; derniers résultats dans [PROJECT_STATUS](../../PROJECT_STATUS.md) |

ZAP n'a testé que les droits d'un apprenant : les routes des formateurs et des administrateurs ont surtout répondu 403.
Les routes qui ferment la session (déconnexion, mot de passe, MFA) sont retirées de l'analyse.

Reproduire : `bash tests/security/zap.sh <dossier>` avec la pile démarrée. L'analyse active écrit des données : la lancer
sur une copie de la base (BACKUP.md), **jamais sur une production**.

## Défauts trouvés et corrigés

| Défaut | Gravité | Correction |
|---|---|---|
| Un formulaire envoyé avant le chargement de JavaScript partait en `GET` : mot de passe dans l'adresse, donc dans l'historique et les logs | Moyenne | formulaires en `POST`, test sans JavaScript |
| Les pages 404 de chemins à extension (`/robots.txt`) n'avaient pas de CSP | Faible | CSP sur tous les chemins |
| `Cross-Origin-Opener-Policy` et `Cross-Origin-Resource-Policy` absents du site | Faible | ajoutés |
| Next.js conserve un `X-Forwarded-For` envoyé par le client : limites par IP contournables sans proxy devant | Moyenne | proxy `edge` qui remplace l'en-tête ; limites par compte déjà en place |
| Un seul compte PostgreSQL pour tout | Moyenne | compte `itcamp_app` restreint (ADR-0014) |
| Outil `gosu` vulnérable (CVE-2025-68121) et inutile dans l'image de sauvegarde | Faible (jamais exécuté) | retiré ; image analysée par Trivy dans la CI |
| Retrait simultané des deux derniers super administrateurs | Faible | verrou dans la transaction (non testé en concurrence) |
| Code MFA refusé à un téléphone en avance d'une seconde | Fonctionnel | 5 s d'avance admises ; rejeu toujours refusé, testé |

Défaut fonctionnel trouvé par les tests : un cours publié pouvait rester introuvable un instant, le temps de l'écart entre
l'horloge de l'API et celle de PostgreSQL. La publication utilise maintenant l'heure de PostgreSQL ; testé à ±5 s.

## Avertissements ZAP acceptés

| Avertissement | Raison |
|---|---|
| `style-src 'unsafe-inline'` | styles en ligne de React ; les scripts exigent un nonce |
| Cookie sans HttpOnly | `NEXT_LOCALE` : la langue choisie, aucune donnée sensible |
| `Cross-Origin-Embedder-Policy` absent | bloquerait les vidéos YouTube et Vimeo intégrées |
| Formulaire sans jeton anti-CSRF | le jeton part dans un en-tête, ajouté par l'application ; l'envoi HTML seul n'a aucun effet |
| Attribut contrôlé par l'utilisateur | valeurs des filtres du catalogue, échappées par React |
| 503 sur `/ai/flashcards`, type `text/html` à la racine de l'API | assistant volontairement arrêté ; page 404 hors de `/api/v1` |
| Autres (pages non mises en cache, application moderne, page de connexion détectée) | informations |

## Risques résiduels

La liste complète est dans [THREAT_MODEL](../../THREAT_MODEL.md), section 6. Les principaux :

- injection d'instructions dans l'assistant : réduite, jamais exclue ; l'impact se limite à une mauvaise réponse ;
- cours et questions envoyés à Google quand Gemini est actif ;
- images tierces (PostgreSQL, Redis, ClamAV, SeaweedFS, nginx) non analysées par la CI : à mettre à jour régulièrement ;
- déni de service volumétrique : à traiter par l'hébergeur ;
- changer `MFA_ENCRYPTION_KEY` oblige chacun à reconfigurer sa MFA.
