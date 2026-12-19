# Guide d'exploitation

Chaque section correspond à une alerte de `infrastructure/monitoring/alerts.yml`. Les commandes valent pour
l'environnement Docker Compose ; en production, adapter au gestionnaire de conteneurs choisi.

## Supervision

```bash
docker compose --profile monitoring up -d
```

| Outil | Adresse (127.0.0.1 seulement) | Usage |
|---|---|---|
| Grafana | http://localhost:3001 (`admin` / `GRAFANA_ADMIN_PASSWORD` du `.env`) | tableau de bord « ItCamp » |
| Prometheus | http://localhost:9090/alerts | état des alertes |
| Jaeger | http://localhost:16686 | traces, si `OTEL_DOCKER_ENDPOINT=http://jaeger:4318` |

Les alertes sont calculées mais **envoyées à personne** : aucun destinataire n'est configuré (décision à prendre,
voir [PRODUCTION.md](PRODUCTION.md)).

Pour suivre une requête signalée par un utilisateur, demander l'en-tête `X-Request-Id` (ou le champ `requestId` de
l'erreur) puis : `docker compose logs api | grep <identifiant>`.

## Service injoignable

1. `docker compose ps` puis `docker compose logs --tail 100 api worker`.
2. « Configuration invalide » : la variable fautive est nommée, sans sa valeur. Corriger puis relancer.
3. `curl -i http://localhost:4000/api/v1/health/ready` : un 503 signale PostgreSQL ou Redis injoignable.
4. Après un déploiement : revenir à l'image précédente. Les migrations sont additives ; vérifier les notes de la
   migration avant tout retour en arrière du schéma.

## Erreurs serveur

1. Tableau « Part des réponses 5xx », puis « Routes les plus lentes » pour trouver la route.
2. `docker compose logs api | grep '"level":50'` : chaque erreur porte son identifiant de requête.
3. Erreurs PostgreSQL de délai (`57014`) : voir « Lenteurs ».

## Lenteurs

1. Processeur et retard de la boucle d'événements élevés : ajouter une instance de l'API. Les sessions, les limites
   et les files sont dans Redis et PostgreSQL ; deux instances ont été testées ensemble.
2. Sinon, chercher la requête SQL la plus longue dans Jaeger, puis `EXPLAIN (ANALYZE, BUFFERS)` sur une copie restaurée.
3. Garder `DATABASE_POOL_MAX` × nombre d'instances (API et worker) sous `max_connections` de PostgreSQL, moins 10.

## Assistant indisponible

L'assistant est facultatif : le reste de la plateforme n'est pas touché.

1. `docker compose logs ai-service`. `429` : limite du fournisseur atteinte. `503` ou délai : panne du fournisseur.
2. Si cela dure, un administrateur coupe l'assistant dans « Administration » ; l'interface l'indique aux apprenants.

## File en retard

1. `docker compose logs --tail 200 worker`.
2. ClamAV absent : les fichiers restent en quarantaine (jamais publiés sans analyse). `docker compose restart clamav`,
   puis attendre le chargement des signatures.
3. Beaucoup de vidéos : augmenter `WORKER_CONCURRENCY` ou le nombre de workers.

## Incident de sécurité

1. Compte compromis : « Administration », suspendre le compte. Ses sessions sont révoquées.
2. Secret divulgué : le remplacer **chez son émetteur** d'abord, puis dans le gestionnaire de secrets.
   Changer `SESSION_SECRET` ou `MFA_ENCRYPTION_KEY` a des effets : voir PRODUCTION.md, « Rotation des secrets ».
3. Vérifier la chaîne du journal d'audit dans « Administration ». Faire une sauvegarde **avant** toute correction.
4. Un incident touchant des données personnelles peut imposer une notification légale : décision du responsable.
