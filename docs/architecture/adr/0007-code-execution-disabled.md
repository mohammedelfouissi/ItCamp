# ADR-0007 — Exécution de code des apprenants désactivée
Statut : accepté — 2026-12-14
## Décision
Aucune exécution de code utilisateur dans l'API ou le worker. Feature flag `code_execution` à `false`. Une future implémentation exigera un bac à sable dédié (microVM type Firecracker ou gVisor), sans réseau, avec quotas, et une revue de sécurité avant activation.
