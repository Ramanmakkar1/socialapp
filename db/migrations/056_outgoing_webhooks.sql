-- Outgoing webhooks (2026-11-29). A workspace OWNER (user_id = the owner, like every other table)
-- registers HTTPS endpoints and picks events; Poskoo POSTs signed JSON to them
-- (src/lib/webhooks.ts = payloads, signing, URL safety; src/lib/webhookDelivery.ts = queue + sender).
-- Deliveries are queued as rows and sent by the every-minute publish-posts job; rows older than
-- 30 days are pruned by that job.

create table if not exists socialapp.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references socialapp.users(id) on delete cascade,
  url text not null check (char_length(url) <= 2000),
  events text[] not null default '{}',
  -- Signing secret, encrypted with TOKEN_ENCRYPTION_KEY (src/lib/crypto.ts encryptToken).
  secret_enc text not null,
  enabled boolean not null default true,
  consecutive_failures int not null default 0,
  disabled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists webhook_endpoints_user_idx on socialapp.webhook_endpoints (user_id, created_at);

create table if not exists socialapp.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  endpoint_id uuid not null references socialapp.webhook_endpoints(id) on delete cascade,
  event_id text not null,
  type text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_status_code int,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The sender's queue scan, the per-endpoint "recent deliveries" list and the 30-day prune.
create index if not exists webhook_deliveries_due_idx on socialapp.webhook_deliveries (next_attempt_at) where status = 'pending';
create index if not exists webhook_deliveries_endpoint_idx on socialapp.webhook_deliveries (endpoint_id, created_at desc);
create index if not exists webhook_deliveries_created_idx on socialapp.webhook_deliveries (created_at);

-- Prod runs the app as poskoo_app and migrations as postgres: hand the new tables to the app role.
-- Local databases may not have that role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.webhook_endpoints owner to poskoo_app;
    alter table socialapp.webhook_deliveries owner to poskoo_app;
  end if;
end $$;
