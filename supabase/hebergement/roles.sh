#!/bin/sh
# Rôles attendus par GoTrue, PostgREST et les migrations : les mêmes que chez Supabase.
set -eu
psql -v ON_ERROR_STOP=1 -v mdp="$MDP_SERVICES" -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password :'mdp';
grant anon, authenticated, service_role to authenticator;

create role supabase_auth_admin login createrole noinherit password :'mdp';
create schema auth authorization supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth;
grant usage on schema auth to anon, authenticated, service_role;

revoke create on schema public from public;
grant usage on schema public to anon, authenticated, service_role;
-- Comme chez Supabase : l'accès aux lignes est décidé par les règles RLS de chaque table.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
SQL
