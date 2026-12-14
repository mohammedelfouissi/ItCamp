# ADR-0005 — Logs structurés Pino
Statut : accepté — 2026-12-14
## Décision
`nestjs-pino` + `pino-http` : JSON en production, `pino-pretty` en développement uniquement. `X-Request-Id` accepté s'il est un UUID valide, sinon généré ; renvoyé dans la réponse. Redaction des champs sensibles (`req.headers.authorization`, `req.headers.cookie`, `*.password`, `*.token`, `*.secret`, `*.totp`).
## Conséquences
Corrélation API ↔ worker via l'identifiant transmis dans les jobs (Phase 4). Export OTel en Phase 8.
