# Rapport de tests

Résultats du 2026-12-19, Windows 10, Node 26.15.0, services du `docker-compose.yml`. Les résultats de la CI sont dans
[PROJECT_STATUS](../../PROJECT_STATUS.md).

| Suite | Commande | Résultat |
|---|---|---|
| Format, lint, types, build | `pnpm format:check && pnpm lint && pnpm typecheck && pnpm build` | réussis |
| Unitaires contenu, API, web | `pnpm test` | 48, 46 et 43 passés |
| Service IA | `uv run pytest`, `ruff`, `mypy` (`apps/ai-service`) | 21 passés, fournisseurs simulés |
| API de bout en bout, PostgreSQL et Redis réels | `pnpm --filter @itcamp/api test:e2e:cov` | 78 passés, 2 ignorés (FFmpeg absent de Windows, exécutés dans la CI) |
| Navigateur (Chrome), axe, CSP | `pnpm --filter @itcamp/web test:e2e` | 17 passés sur 18 ; le dernier (débordement d'une page d'administration) passe après correction |
| Exemples de code du parcours de démonstration | `node scripts/demo/export.mjs \| python -I scripts/demo/check.py` | 20 sur 20 conformes à leur sortie |
| Charge | `tests/load` | voir [PERFORMANCE](PERFORMANCE.md) |
| Sécurité dynamique | `tests/security/zap.sh` | voir [SECURITY](SECURITY.md) |
| Sauvegarde et restauration | `infrastructure/backups` | voir [BACKUP](../operations/BACKUP.md) |

## Couverture de l'API par les tests de bout en bout

Lignes couvertes : 81,65 % au total. Seuil bloquant de 80 % sur l'ensemble des modules critiques réunis.

| Module | Lignes | Module | Lignes |
|---|---|---|---|
| security | 98,3 % | assessment | 84,5 % |
| audit | 95,1 % | courses | 83,0 % |
| ai | 94,0 % | auth | 81,3 % |
| learning | 90,8 % | media | 59,3 % |
| admin | 90,3 % | | |

`media` est mesuré sans le transcodage vidéo, faute de FFmpeg sous Windows. La couverture du web n'est pas mesurée.

## Ce que ces tests vérifient

- **Droits** : accès anonyme, rôle insuffisant, données d'autrui (404), élévation de rôle, MFA exigée, réauthentification.
- **Compte** : inscription, vérification, réinitialisation, limites de tentatives, rejeu d'un code MFA, suspension.
- **Cours** : rédaction, relecture, publication programmée, versions, visibilités, recherche.
- **Apprentissage** : progression conservée, quiz et correction, certificats, révisions espacées, notes, favoris.
- **Fichiers** : type réel vérifié, antivirus, quarantaine, accès privé.
- **Assistant** : droits, sources, quotas, panne du service.
- **Exploitation** : métriques, droits du compte PostgreSQL restreint, deux instances de l'API.

## Défauts trouvés par ces tests en Phase 8

- Cours publié introuvable un instant quand les horloges de l'API et de PostgreSQL diffèrent.
- Clic perdu sur un bouton pressé avant que la page soit prête (vu avec WebKit) : le bouton attend maintenant.
- Page d'administration du catalogue trop large à 320 px avec des titres longs.

## Ce qui n'est pas testé

- Firefox sur ce poste : Windows refuse de lancer ce navigateur de test. La CI passe tous les parcours avec Firefox et WebKit,
  sauf les mesures de vitesse, propres à Chromium. WebKit pour Windows plante dans le parcours d'évaluation, pas sous Linux.
- Safari réel, téléphones réels, lecteur d'écran.
- Retrait simultané des deux derniers super administrateurs (verrou présent, jamais éprouvé en concurrence).
- Les réponses de Gemini dans les tests automatiques : seulement des essais manuels (PROJECT_STATUS, Phase 7).
