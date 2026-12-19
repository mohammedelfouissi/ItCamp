-- Copie et nombres de lignes pris sur le même instantané : comparables même si la plateforme est utilisée.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT pg_export_snapshot() AS snapshot \gset
\setenv SNAPSHOT :snapshot
\! pg_dump --snapshot="$SNAPSHOT" --format=custom --compress=6 --no-owner --no-privileges --file "$WORK/base.dump" && touch "$WORK/ok"
\i /ops/counts.sql
COMMIT;
