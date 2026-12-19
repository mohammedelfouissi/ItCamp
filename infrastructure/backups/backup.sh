#!/bin/sh
# Sauvegarde chiffrée d'ItCamp : base PostgreSQL et médias validés (bucket principal).
# Lancement : docker compose --profile ops run --rm backup
# Le fichier produit est chiffré (AES-256, clé dérivée de BACKUP_PASSPHRASE) et accompagné de son empreinte.
# La phrase secrète n'est jamais écrite dans la sauvegarde : sans elle, la restauration est impossible.
set -eu
umask 077

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE requise}"
[ "${#BACKUP_PASSPHRASE}" -ge 20 ] || { echo 'BACKUP_PASSPHRASE : 20 caractères au moins' >&2; exit 1; }
KEEP="${BACKUP_KEEP:-14}"
DEST=/backups
NAME="itcamp-$(date -u +%Y%m%dT%H%M%SZ).tar.enc"
WORK="$(mktemp -d -p "$DEST" .travail-XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

export WORK
psql -XAtq -f /ops/dump.sql > "$WORK/comptes.txt"
[ -f "$WORK/ok" ] && [ -s "$WORK/comptes.txt" ] || { echo 'ÉCHEC : pg_dump' >&2; exit 1; }

mkdir "$WORK/medias"
if [ "${BACKUP_MEDIA:-1}" = 1 ]; then
  aws s3 sync --only-show-errors --endpoint-url "$S3_ENDPOINT" "s3://$S3_BUCKET_MEDIA" "$WORK/medias"
fi

# Une erreur de tar ne doit pas passer inaperçue dans le tube : archive d'abord, chiffrement ensuite.
tar -C "$WORK" -cf "$WORK/archive.tar" base.dump comptes.txt medias
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE \
  -in "$WORK/archive.tar" -out "$WORK/$NAME"
# HMAC : détecte une sauvegarde altérée (AES-CBC seul ne l'authentifie pas).
openssl dgst -sha256 -mac HMAC -macopt "key:$BACKUP_PASSPHRASE" "$WORK/$NAME" | awk '{print $NF}' > "$WORK/$NAME.hmac"
mv "$WORK/$NAME.hmac" "$WORK/$NAME" "$DEST/"

# Rotation : garde les BACKUP_KEEP plus récentes.
find "$DEST" -maxdepth 1 -name 'itcamp-*.tar.enc' | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do
  rm -f "$old" "$old.hmac"
done
echo "Sauvegarde terminée : $NAME ($(du -h "$DEST/$NAME" | cut -f1))"
