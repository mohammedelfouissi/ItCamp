# ADR-0004 — Sessions serveur opaques pour le navigateur
Statut : accepté — 2026-12-14
## Contexte
Le navigateur est le client principal. Les JWT compliquent la révocation et poussent au stockage côté client.
## Décision
Token aléatoire 256 bits dans un cookie `__Host-itc_sid` (HttpOnly, Secure, SameSite=Lax). Le hash SHA-256 est la clé en Redis (cache) et en PostgreSQL (`sessions`, source de vérité). Rotation à la connexion et à l'élévation. Révocation immédiate.
## Conséquences
Compatible multi-instances (état partagé). Les clients non navigateur éventuels utiliseront des tokens d'accès courts dédiés (décision future).
