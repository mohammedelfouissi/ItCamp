# ADR-0008 — Recherche PostgreSQL d'abord
Statut : accepté — 2026-12-14
## Décision
Full-text search PostgreSQL (`tsvector`, configurations `french`/`english`/`simple`) + `pg_trgm` pour la tolérance aux fautes. Recherche sémantique via pgvector (Phase 7), optionnelle. Pas de moteur externe (Elasticsearch, Meilisearch) tant que les mesures k6 ne le justifient pas.
