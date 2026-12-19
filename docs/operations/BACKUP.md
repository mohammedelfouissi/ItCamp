# Sauvegarde et restauration

## Ce qui est sauvegardé

Base PostgreSQL (tout) et bucket des médias validés, dans un seul fichier chiffré (AES-256, clé dérivée de
`BACKUP_PASSPHRASE` ; HMAC-SHA-256 pour détecter une altération). Ne sont **pas** sauvegardés : la quarantaine (fichiers
non validés), Redis (caches, limites, tâches en cours) et **les secrets du `.env`**.

Conserver à part, hors de la machine : `BACKUP_PASSPHRASE` (sans elle la sauvegarde est illisible) et
`MFA_ENCRYPTION_KEY` (sans elle les utilisateurs doivent reconfigurer leur MFA).

## Sauvegarder

```bash
docker compose --profile ops run --rm backup
```

Les fichiers sont dans le volume `itcamp_backup-data`, donc **sur la même machine** : un disque perdu emporte les deux.
Copier régulièrement ailleurs :

```bash
docker compose --profile ops run --rm -v "$PWD/copies:/copies" backup sh -c 'cp /backups/itcamp-* /copies/'
```

`BACKUP_KEEP` (14 par défaut) sauvegardes sont gardées. Aucune planification n'est installée : ajouter une tâche
planifiée sur l'hôte. Avec une sauvegarde par jour, jusqu'à 24 heures de données peuvent être perdues.

## Restaurer

La restauration crée une base et un bucket **neufs** ; elle refuse ceux en service et une base existante.

```bash
docker compose --profile ops run --rm backup restore.sh latest itcamp_restauree itcamp-media-restaure
```

Le script vérifie l'empreinte, restaure, puis compare le nombre de lignes de chaque table et le nombre de fichiers.
Pour basculer :

1. Arrêter `api` et `worker` (`docker compose stop api worker`).
2. Mettre `POSTGRES_DB=itcamp_restauree` et `S3_BUCKET_MEDIA=itcamp-media-restaure` dans `.env`.
3. `docker compose up -d` : `migrate` applique les migrations et recrée les droits du compte de l'application.
4. Contrôler `/api/v1/health/ready`, une connexion, un cours, une vidéo, puis la chaîne du journal d'audit.

Serveur neuf : installer le dépôt, remettre le `.env`, démarrer `postgres` et `seaweedfs`, copier le fichier dans le
volume, puis suivre les mêmes étapes.

## Essais du 2026-12-19

| Essai | Résultat |
|---|---|
| Sauvegarde (60 tables, 60 fichiers, 1,5 Mo) | 6 s |
| Restauration base et médias sur le même serveur | 9 s, lignes et fichiers identiques |
| Restauration de la base sur un serveur PostgreSQL neuf, puis démarrage de l'API dessus avec le compte restreint | 3 s ; `ready`, catalogue et recherche répondent |
| Fichier altéré d'un bit ; mauvaise phrase secrète | refusés |
| Base ou bucket en service ; base existante | refusés |

## Objectifs (NFR-9)

- **RTO 4 h** : la restauration prend quelques secondes sur ce petit volume. Non mesuré avec un volume réel.
- **RPO 1 h : non atteint** par ces sauvegardes complètes. Il faut l'archivage continu des journaux (WAL) ou une base
  gérée avec restauration à un instant donné. C'est un choix d'hébergement, à faire avant la production.
