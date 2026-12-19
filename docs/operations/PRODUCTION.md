# Préparation à la production

**ItCamp n'est déployé nulle part.** La mise en ligne est une décision humaine : ce document liste ce qui est prêt, ce
qui reste à choisir et les étapes.

## Décisions à prendre

| Sujet | Pourquoi c'est bloquant |
|---|---|
| Hébergement, noms de domaine (site et médias), certificats TLS | rien ne peut être exposé sans HTTPS |
| Fournisseur d'email (SMTP) | l'inscription exige un email de confirmation |
| Base gérée ou archivage WAL | les sauvegardes actuelles ne tiennent pas le RPO de 1 h (BACKUP.md) |
| Copie des sauvegardes hors site | elles sont aujourd'hui sur la même machine |
| Destinataire des alertes | elles sont calculées mais envoyées à personne |
| Assistant IA : offre payante, autre fournisseur ou désactivé | avec l'offre gratuite de Gemini, les cours publiés (restreints compris) et les questions peuvent servir à améliorer les produits de Google |
| Données personnelles : responsable, registre, durées, mentions légales, déclaration (loi 09-08, RGPD si applicable) | obligation légale ; aucune conformité n'est revendiquée |
| Licence du code, adresse de signalement des vulnérabilités | SECURITY.md et README les laissent vides |

## Ce que fait `docker-compose.prod.yml`

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

- `edge` (nginx, HTTPS) est le seul service exposé. Il remplace l'en-tête `X-Forwarded-For` envoyé par le client.
- PostgreSQL, Redis, API, stockage et antivirus n'ont plus de port publié ; Mailpit est retiré.
- Mode production : cookies `Secure`, MFA obligatoire pour les administrateurs, refus des valeurs fictives et des URL
  sans HTTPS au démarrage, documentation OpenAPI désactivée.

Variables à ajouter au `.env` : `ITCAMP_DOMAIN`, `ITCAMP_MEDIA_DOMAIN`, `TLS_CERT_DIR` (dossier contenant
`fullchain.pem` et `privkey.pem`), `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`.

**Ne jamais exposer le service `web` sans ce proxy.** Next.js conserve l'en-tête `X-Forwarded-For` reçu : un client
pourrait se donner une autre adresse à chaque requête et contourner les limites par IP. Les limites par compte, elles,
restent actives.

## Mise en ligne

1. Générer un `.env` **neuf** sur le serveur (`node scripts/init-env.mjs`), jamais celui du poste de développement.
   Le garder lisible par le seul compte d'exploitation, ou utiliser un gestionnaire de secrets.
2. CI verte sur le commit déployé. Sauvegarde faite et restaurée à blanc.
3. Démarrer. `migrate` applique les migrations et met à jour le compte `itcamp_app`.
4. Seed de référence (rôles, permissions) : `pnpm db:seed` avec le compte de migration.
5. Créer le premier compte par l'inscription normale, puis lui donner le rôle (aucun compte par défaut) :
   `docker compose exec api node dist/cli/grant-role.js --email … --role super_admin --confirm`.
6. Contrôler : connexion et MFA, envoi d'un média, certificat, en-têtes HTTPS, alertes reçues.

## Retour en arrière

Redéployer l'image précédente. Les migrations livrées ajoutent des éléments et ne suppriment pas de données ; si une
version future en retire, prévoir la restauration de la sauvegarde faite à l'étape 2.

## Rotation des secrets

| Secret | Effet du changement |
|---|---|
| `SESSION_SECRET` | jetons CSRF invalidés : les utilisateurs doivent se reconnecter |
| `MFA_ENCRYPTION_KEY` | **secrets MFA illisibles** : chaque compte doit reconfigurer sa MFA. Pas de rotation progressive aujourd'hui |
| `APP_DATABASE_PASSWORD` | relancer `migrate` (met à jour le compte), puis `api` et `worker` |
| `POSTGRES_PASSWORD` | `ALTER ROLE` à faire à la main, puis `.env` |
| `S3_SECRET_ACCESS_KEY` | URLs présignées en cours invalidées |
| `AI_INTERNAL_TOKEN` | relancer `api`, `worker` et `ai-service` ensemble |
| `BACKUP_PASSPHRASE` | garder l'ancienne tant qu'une sauvegarde l'utilise |

## Dimensionnement

Voir [PERFORMANCE.md](../reports/PERFORMANCE.md). Ordre de grandeur mesuré sur le PC de développement : une instance de
l'API limitée à 1 processeur sature vers 85 requêtes par seconde, deux vers 125, PostgreSQL devenant alors la limite.
À mesurer de nouveau sur le matériel choisi.
