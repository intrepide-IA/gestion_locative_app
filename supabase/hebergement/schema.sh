#!/bin/sh
# Applique les migrations (rejouables) une fois les tables de comptes créées par GoTrue.
set -eu
i=0
until [ "$(psql -tAc "select to_regclass('auth.users') is not null and to_regprocedure('auth.uid()') is not null")" = t ]; do
  i=$((i + 1))
  [ "$i" -gt 60 ] && { echo 'Tables de comptes absentes après 2 minutes.' >&2; exit 1; }
  sleep 2
done
for f in /onile/migrations/*.sql; do
  echo "$f"
  psql -q -v ON_ERROR_STOP=1 --single-transaction -f "$f"
done
# Filet de sécurité : une table publique sans RLS serait lisible par tout le monde.
ouvertes=$(psql -tAc "select string_agg(relname, ', ') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")
[ -z "$ouvertes" ] || { echo "Tables sans RLS : $ouvertes" >&2; exit 1; }
echo 'Schéma à jour.'
