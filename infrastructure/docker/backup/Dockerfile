# Outils de sauvegarde et de restauration (docs/operations/BACKUP.md) : client PostgreSQL 17, OpenSSL, client S3.
FROM postgres:17-alpine
# gosu : changement d'utilisateur de l'image PostgreSQL, inutile ici et porteur de failles de sa version de Go.
RUN apk add --no-cache aws-cli openssl && rm /usr/local/bin/gosu
COPY infrastructure/backups/ /ops/
RUN chmod 755 /ops/*.sh && mkdir /backups && chown postgres:postgres /backups
ENV PATH=/ops:$PATH AWS_DEFAULT_REGION=us-east-1 AWS_EC2_METADATA_DISABLED=true HOME=/tmp
VOLUME /backups
USER postgres
ENTRYPOINT []
CMD ["backup.sh"]
