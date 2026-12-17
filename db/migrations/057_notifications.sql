-- In-app notifications (2026-12-17). The bell in the dashboard top bar lists what happened in a
-- workspace: a post went live or failed, a post is waiting for approval or was decided, a channel
-- needs reconnecting (src/lib/notifications.ts). Rows are keyed by the workspace OWNER (user_id),
-- like every other table. recipient_user_id = null means "everyone in the workspace".
-- "Read" is one timestamp per person and workspace (notification_seen): opening the bell marks
-- everything up to now as read. Rows older than 60 days are pruned when the bell is opened.

create table if not exists socialapp.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references socialapp.users(id) on delete cascade,
  recipient_user_id uuid references socialapp.users(id) on delete cascade,
  kind text not null check (char_length(kind) <= 40),
  title text not null check (char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 600),
  -- In-app path only ("/app/..."), checked in src/lib/notifications.ts cleanHref.
  href text check (href is null or char_length(href) <= 500),
  -- Same event twice (job retried, two workers) = one notification.
  dedupe_key text check (dedupe_key is null or char_length(dedupe_key) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on socialapp.notifications (user_id, created_at desc);
create unique index if not exists notifications_dedupe_idx on socialapp.notifications (user_id, dedupe_key) where dedupe_key is not null;

create table if not exists socialapp.notification_seen (
  viewer_user_id uuid not null references socialapp.users(id) on delete cascade,
  owner_user_id uuid not null references socialapp.users(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (viewer_user_id, owner_user_id)
);

-- Prod runs the app as poskoo_app and migrations as postgres: hand the new tables to the app role.
-- Local databases may not have that role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.notifications owner to poskoo_app;
    alter table socialapp.notification_seen owner to poskoo_app;
  end if;
end $$;
