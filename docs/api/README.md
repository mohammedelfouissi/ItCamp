# API

La référence complète est générée à partir du code, hors production :

- page interactive : http://localhost:4000/api/docs
- OpenAPI : http://localhost:4000/api/docs/openapi.json

## Règles communes

- Base : `/api/v1`. JSON en entrée et en sortie. Un champ inconnu est refusé (400).
- **Session** : cookie `itc_sid` posé par `POST /auth/login` (`__Host-itc_sid` en HTTPS). Pas de jeton à stocker.
- **Écritures** : en-tête `X-CSRF-Token` égal au cookie `itc_csrf`, et `Origin` du site.
- **Erreurs** : `application/problem+json` (RFC 9457) avec `status`, `detail`, `requestId` et, pour les cas à traiter, un
  `code` stable (`version_conflict`, `mfa_invalid_code`, `overloaded`…).
- **404** pour un objet qui n'existe pas *ou* que vous n'avez pas le droit de voir ; **403** pour une action interdite.
- **429** et **503** portent un `Retry-After` quand une nouvelle tentative a du sens.
- **Modifications concurrentes** : envoyez `expectedVersion` ; 409 si quelqu'un est passé avant.
- `X-Request-Id` : renvoyé dans chaque réponse, retrouvé dans les logs.

## Familles de routes

| Préfixe | Usage |
|---|---|
| `/auth` | inscription, connexion, sessions, mot de passe, MFA |
| `/catalog`, `/search` | lecture publique, limitée aux droits du visiteur |
| `/learning` | inscriptions, progression, notes, favoris, quiz, révisions, certificats |
| `/authoring` | cours, leçons, évaluations, corrections |
| `/media` | envoi direct signé, lecture signée |
| `/ai` | assistant et brouillons |
| `/admin` | comptes, audit, catalogue, certificats, assistant |
| `/health` | `live` et `ready` |
