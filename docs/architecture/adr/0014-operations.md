# ADR-0014 — Exploitation : compte SQL restreint, métriques, traces, sauvegardes

Statut : accepté (2026-12-19). Complète ADR-0003 (Prisma) et ADR-0005 (logs).

## Contexte

La Phase 8 demande supervision, sauvegardes restaurables et tests de charge, sans service payant et sur des postes
modestes. Le compte PostgreSQL unique (P2-12) restait un risque : une injection SQL aurait pu modifier le schéma ou
désactiver la protection du journal d'audit.

## Décisions

1. **Deux comptes SQL.** Les migrations utilisent le compte propriétaire. L'API et le worker utilisent `itcamp_app` :
   lecture et écriture des données, aucun droit sur le schéma, ni `UPDATE` ni `DELETE` sur `audit_logs`. Le compte est
   créé ou mis à jour par `database/scripts/app-role.ts`, après chaque migration. Les tests e2e tournent avec lui.
2. **Métriques Prometheus sur un port à part** (`METRICS_PORT`, 9464 dans Docker), jamais publié ni servi par l'API.
   Les étiquettes contiennent la route déclarée, jamais l'URL, un identifiant ou une adresse.
3. **Traces OpenTelemetry facultatives** : rien n'est chargé ni envoyé sans `OTEL_EXPORTER_OTLP_ENDPOINT`. La chaîne de
   requête et l'adresse du client sont effacées des traces.
4. **Prometheus, Grafana et Jaeger dans un profil Compose** (`monitoring`) : absents du démarrage normal. Le destinataire
   des alertes reste à choisir (PRODUCTION.md).
5. **Sauvegarde logique chiffrée** (`pg_dump` et médias, AES-256 avec HMAC). La restauration se fait toujours dans une
   base et un bucket neufs, comparés table par table, puis un changement de configuration bascule dessus. Rien
   d'existant n'est écrasé.
6. **Instances d'API interchangeables** : sessions, limites et files sont dans PostgreSQL et Redis. Un test le vérifie
   avec deux instances.
7. **Cours publiés en mémoire** : un instantané publié ne change jamais, il est gardé décodé (64 Mo au plus par
   instance). Les droits et la version en vigueur sont toujours relus en base.

## Conséquences

- Une sauvegarde logique ne tient pas le RPO de 1 h : il faudra l'archivage WAL ou une base gérée (BACKUP.md).
- Une nouvelle table est couverte automatiquement par les droits par défaut ; une table à protéger comme l'audit doit
  être ajoutée à `app-role.ts`.
- Les métriques sont par instance : Prometheus doit connaître chacune d'elles.

## Écarté

Service de supervision hébergé (coût, données sorties) ; `/metrics` sur le port public (fuite d'information) ;
instrumentation Express d'OpenTelemetry (une trace par intergiciel, sans information utile).
