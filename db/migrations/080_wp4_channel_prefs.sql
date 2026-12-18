-- Channel preferences (2026-12-18, WP4). Per connected account: a custom display name, a
-- disabled switch (kept connected, never offered or published to), a customer (client) it belongs
-- to, and its own posting time slots.
--   src/lib/channelPrefs.ts      = validation + workspace-scoped updates
--   src/lib/postingSchedule.ts   = nextSlotForAccounts (account slots, else the platform schedule)

-- Customers (agency clients) that group channels. Owned by the workspace owner (user_id), like
-- every other table.
create table if not exists socialapp.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references socialapp.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists customers_user_name_key on socialapp.customers (user_id, lower(name));

alter table socialapp.social_accounts add column if not exists display_name text
  check (display_name is null or char_length(display_name) between 1 and 80);
alter table socialapp.social_accounts add column if not exists disabled_at timestamptz;
alter table socialapp.social_accounts add column if not exists customer_id uuid
  references socialapp.customers(id) on delete set null;
create index if not exists social_accounts_customer_idx on socialapp.social_accounts (customer_id) where customer_id is not null;

alter table socialapp.youtube_channels add column if not exists display_name text
  check (display_name is null or char_length(display_name) between 1 and 80);
alter table socialapp.youtube_channels add column if not exists disabled_at timestamptz;

-- Per-account posting time slots. social_account_id null = the platform-wide schedule (as before);
-- set = the slots of that one account (the Facebook Page reached through an Instagram login account
-- shares its id, hence platform in the key). The old unique (user_id, platform) becomes partial, so
-- writers of platform rows must say `on conflict (user_id, platform) where social_account_id is null`.
alter table socialapp.posting_schedules add column if not exists social_account_id uuid
  references socialapp.social_accounts(id) on delete cascade;
alter table socialapp.posting_schedules drop constraint if exists posting_schedules_user_id_platform_key;
create unique index if not exists posting_schedules_platform_key
  on socialapp.posting_schedules (user_id, platform) where social_account_id is null;
create unique index if not exists posting_schedules_account_key
  on socialapp.posting_schedules (social_account_id, platform) where social_account_id is not null;

-- Prod runs the app as poskoo_app and migrations as postgres: hand the new table to the app role.
-- Local databases may not have that role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.customers owner to poskoo_app;
  end if;
end $$;
