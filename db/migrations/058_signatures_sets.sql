-- Signatures and Sets (2026-12-17). Both are WORKSPACE data (user_id = the workspace owner, like
-- every other table).
--   signatures: short reusable caption endings; at most one per workspace is "auto add" and is
--               appended to the caption of every NEW post in the composer (src/lib/signatures.ts).
--   post_sets:  named composer presets: networks, picked accounts, captions, tags, first comment and
--               per-network options, never media or a date (src/lib/postSets.ts). The older
--               post_templates table (caption + first comment + tags) is left untouched.

create table if not exists socialapp.signatures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references socialapp.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  content text not null check (char_length(content) between 1 and 2000),
  auto_add boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists signatures_user_idx on socialapp.signatures (user_id, created_at);
-- Only one auto-add signature per workspace.
create unique index if not exists signatures_one_auto_idx on socialapp.signatures (user_id) where auto_add;

create table if not exists socialapp.post_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references socialapp.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- Cleaned by cleanSetContent() on the way in AND on the way out, so old shapes stay readable.
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists post_sets_user_idx on socialapp.post_sets (user_id, created_at);
-- Set names are unique per workspace (case-insensitive): "Save as set" with a used name updates it.
create unique index if not exists post_sets_user_name_idx on socialapp.post_sets (user_id, lower(name));

-- Prod runs the app as poskoo_app and migrations as postgres: hand the new tables to the app role.
-- Local databases may not have that role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.signatures owner to poskoo_app;
    alter table socialapp.post_sets owner to poskoo_app;
  end if;
end $$;
