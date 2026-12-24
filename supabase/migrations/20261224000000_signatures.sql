-- Onílé : contrats à signer à distance (contenu chiffré, clé absente du serveur).
-- Lisible et modifiable uniquement par l'API (clé service_role) : aucune règle n'ouvre l'accès.
create table if not exists public.signatures (
  -- demandes/<id> ou reponses/<id> ; la clé primaire garantit une seule réponse par lien.
  chemin text primary key check (chemin ~ '^(demandes|reponses)/[0-9a-f]{32}$'),
  contenu jsonb not null,
  cree_le timestamptz not null default now()
);
create index if not exists signatures_cree on public.signatures (cree_le);
alter table public.signatures enable row level security;
revoke all on public.signatures from anon, authenticated;
