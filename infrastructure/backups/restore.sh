#!/bin/sh
# Restauration d'ItCamp dans une base et un bucket NEUFS. Ne modifie jamais la base ni le bucket en service :
# la bascule (changer DATABASE_URL et S3_BUCKET_MEDIA) est une décision humaine, voir docs/operations/BACKUP.md.
#
# docker compose --profile ops run --rm backup restore.sh <fichier|latest> <base_neuve> [bucket_neuf]
set -eu
umask 077

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE requise}"
FILE="${1:?fichier de sauvegarde ou « latest »}"
TARGET="${2:?nom de la base à créer}"
BUCKET="${3:-}"
case "$TARGET" in *[!a-z0-9_]*) echo 'Nom de base invalide' >&2; exit 1 ;; esac
[ "$TARGET" != "$PGDATABASE" ] || { echo 'Refus : base en service' >&2; exit 1; }
[ "$BUCKET" != "$S3_BUCKET_MEDIA" ] || { echo 'Refus : bucket en service' >&2; exit 1; }

if [ "$FILE" = latest ]; then
  FILE="$(find /backups -maxdepth 1 -name 'itcamp-*.tar.enc' | sort -r | head -n 1)"
else
  FILE="/backups/$(basename "$FILE")"
fi
[ -f "$FILE" ] || { echo "Sauvegarde introuvable : $FILE" >&2; exit 1; }

START=$(date +%s)
WORK="$(mktemp -d -p /backups .travail-XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

EXPECTED="$(cat "$FILE.hmac")"
ACTUAL="$(openssl dgst -sha256 -mac HMAC -macopt "key:$BACKUP_PASSPHRASE" "$FILE" | awk '{print $NF}')"
[ "$EXPECTED" = "$ACTUAL" ] || { echo 'Empreinte incorrecte : fichier altéré ou mauvaise phrase secrète' >&2; exit 1; }
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$FILE" -out "$WORK/archive.tar"
tar -C "$WORK" -xf "$WORK/archive.tar"
rm "$WORK/archive.tar"

# Échoue si la base existe déjà : rien n'est écrasé.
createdb "$TARGET"
pg_restore --exit-on-error --no-owner --dbname "$TARGET" "$WORK/base.dump"
PGDATABASE="$TARGET" psql -XAtq -f /ops/counts.sql > "$WORK/comptes-restaures.txt"
if ! diff "$WORK/comptes.txt" "$WORK/comptes-restaures.txt"; then
  echo 'ÉCHEC : le nombre de lignes diffère de la sauvegarde' >&2
  exit 1
fi
echo "Base « $TARGET » restaurée : $(wc -l < "$WORK/comptes.txt") tables, nombres de lignes identiques."

if [ -n "$BUCKET" ]; then
  aws s3 mb --endpoint-url "$S3_ENDPOINT" "s3://$BUCKET"
  aws s3 sync --only-show-errors --endpoint-url "$S3_ENDPOINT" "$WORK/medias" "s3://$BUCKET"
  LOCAL="$(find "$WORK/medias" -type f | wc -l)"
  REMOTE="$(aws s3 ls --recursive --endpoint-url "$S3_ENDPOINT" "s3://$BUCKET" | wc -l)"
  [ "$LOCAL" -eq "$REMOTE" ] || { echo "ÉCHEC : $REMOTE fichiers sur $LOCAL" >&2; exit 1; }
  echo "Bucket « $BUCKET » restauré : $REMOTE fichiers."
fi
echo "Durée : $(($(date +%s) - START)) s"
