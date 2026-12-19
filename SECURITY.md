# Politique de sécurité

## Signaler une vulnérabilité

Ne créez pas d'issue publique. Contactez le mainteneur du dépôt en privé (adresse à définir avant toute
mise en ligne publique) avec : description, étapes de reproduction, impact estimé, version concernée.
Un accusé de réception est visé sous 72 heures.

## Périmètre des tests

Les tests actifs (scans DAST, tests de charge, fuzzing) ne sont autorisés que sur un environnement local
ou un environnement de staging explicitement désigné. Toute action sur un environnement de production
nécessite une autorisation écrite.

## Pratiques en place

- Aucun secret dans le dépôt ; `.env` généré localement par `scripts/init-env.mjs` ; Gitleaks en CI.
- Configuration validée au démarrage, refus des valeurs fictives en production.
- En-têtes HTTP de sécurité (Helmet), CORS en liste blanche, erreurs RFC 9457 sans stack trace.
- Logs structurés avec masquage des données sensibles.
- Journal d'audit en ajout seul (trigger PostgreSQL et droits du compte SQL de l'application).
- Conteneurs non-root, `no-new-privileges`, capacités supprimées, ports liés à `127.0.0.1`.
- CI : audit des dépendances, Semgrep, Trivy, SBOM CycloneDX, Dependabot.

Résultats des tests : [rapport de sécurité](docs/reports/SECURITY.md). Le détail des exigences et des menaces est dans [SECURITY_REQUIREMENTS.md](SECURITY_REQUIREMENTS.md) et
[THREAT_MODEL.md](THREAT_MODEL.md). Aucune conformité (ASVS, RGPD, loi 09-08) n'est revendiquée à ce stade.
