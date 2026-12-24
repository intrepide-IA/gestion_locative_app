-- Onílé : espace des locataires (contenu chiffré, clé absente du serveur, jetons gardés en empreinte seulement).
-- Lisible et modifiable uniquement par l'API (clé service_role) : aucune règle n'ouvre l'accès.
create table if not exists public.acces_locataires (
  id text primary key check (id ~ '^[0-9a-f]{32}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  invitation text not null,
  invitation_expire_le timestamptz not null,
  -- Empreinte du jeton d'accès ; vide tant que l'invitation n'a pas servi.
  jeton text,
  contenu jsonb not null,
  publie_le timestamptz not null default now(),
  ouvert_le timestamptz,
  vu_le timestamptz
);
create index if not exists acces_locataires_user on public.acces_locataires (user_id);
alter table public.acces_locataires enable row level security;
revoke all on public.acces_locataires from anon, authenticated;
