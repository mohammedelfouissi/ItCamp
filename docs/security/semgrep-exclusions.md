# Exclusions Semgrep

Analyse : `p/typescript`, `p/nodejsscan`, `p/owasp-top-ten` (job CI « SAST (Semgrep) », bloquant).
Toute exclusion est listée ici avec sa justification et revue à chaque phase.

| Règle | Portée | Justification | Revue |
|-------|--------|---------------|-------|
| `njsscan.good.good_helmet_checks.helmet_header_check_csp`, `helmet_header_hsts`, `helmet_header_referrer_policy` | CI (`--exclude-rule`) | Règles « good » : elles signalent la **présence** d'en-têtes de sécurité (CSP, HSTS, Referrer-Policy) configurés dans `apps/api/src/setup.ts`. Aucun défaut. | à chaque phase |
| `pnpm-minimum-release-age`, `pnpm-trust-policy`, `pnpm-block-exotic-sub-dependencies`, `npm-missing-minimum-release-age` | CI (`--exclude-rule`) | Réglages disponibles à partir de pnpm 10.16 / 10.21 / 10.26 ; le projet utilise pnpm 9.15.9, qui les ignorerait. Migration suivie par SC-01 (BACKLOG). En attendant : lockfile figé, `pnpm audit` en CI, Dependabot avec délai de 7 jours. | à la migration pnpm |
| `njsscan.generic.hardcoded_secrets.node_secret` | 2 lignes de tests (`// nosemgrep`) | Valeurs fictives utilisées pour vérifier qu'un secret n'apparaît jamais dans un message d'erreur et pour tester la politique de mot de passe. | — |
| `python.django.security.injection.raw-html-format` | 1 ligne de `apps/ai-service/itcamp_ai/prompts.py` (`nosemgrep`) | Faux positif : les balises délimitent les données dans le texte envoyé au modèle ; ce texte n'est jamais rendu dans une page. | à chaque phase |

## Constats corrigés (2026-12-14)

| Règle | Correction |
|-------|------------|
| `gcm-no-tag-length` | `authTagLength: 16` explicite au chiffrement et au déchiffrement AES-256-GCM (`security/crypto.ts`) |
| `github-actions-mutable-action-tag` (11) | toutes les actions épinglées par SHA de commit, version en commentaire (Dependabot les met à jour) |
| `dependabot-missing-cooldown` (3) | `cooldown: { default-days: 7 }` sur chaque écosystème |
| `regex_dos` (faux positif : expression littérale) | remplacé par `includes()` |
