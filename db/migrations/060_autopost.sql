-- Auto Post (2026-12-17). A workspace OWNER (user_id = the owner, like every other table) adds
-- RSS / Atom feeds; new items become posts (src/lib/autoPost.ts = feed parsing, "what is new"
-- rules, templates; src/lib/autoPostFeeds.ts = fetcher, worker, settings). The every-minute
-- publish-posts job checks each enabled feed at most once an hour.

create table if not exists socialapp.autopost_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references socialapp.users(id) on delete cascade,
  title text not null check (char_length(title) <= 120),
  url text not null check (char_length(url) <= 2000),
  -- Networks to post to, and the picked accounts per network ({"bluesky": ["<social_accounts id>"]});
  -- a network without an entry goes to the oldest active account, like the composer.
  platforms text[] not null default '{}',
  accounts jsonb not null default '{}'::jsonb,
  -- Caption template with {title}, {link} and {summary}; also the fallback when AI cannot write.
  template text not null default E'{title}\n\n{link}' check (char_length(template) <= 2000),
  use_ai boolean not null default false,
  attach_image boolean not null default false,
  start_with_latest boolean not null default false,
  action text not null default 'draft' check (action in ('draft', 'queue', 'now')),
  enabled boolean not null default true,
  -- False until the first successful check has recorded the items that were already in the feed.
  baseline_done boolean not null default false,
  -- Only items published after this moment are posted (set when the feed is added or its URL changes).
  watch_from timestamptz not null default now(),
  next_check_at timestamptz not null default now(),
  last_checked_at timestamptz,
  last_item_title text,
  last_item_url text,
  last_item_at timestamptz,
  last_error text,
  consecutive_failures int not null default 0,
  disabled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists autopost_feeds_user_idx on socialapp.autopost_feeds (user_id, created_at);
-- The worker's "which feeds are due" scan.
create index if not exists autopost_feeds_due_idx on socialapp.autopost_feeds (next_check_at) where enabled;

-- One row per feed item ever seen. The unique index is what makes "never post an item twice" hold
-- even when two job runs overlap: only the run whose INSERT created the row may post the item.
create table if not exists socialapp.autopost_items (
  id bigserial primary key,
  feed_id uuid not null references socialapp.autopost_feeds(id) on delete cascade,
  -- sha256 of the item's guid / id, else its link, else title + date (src/lib/autoPost.ts itemKey).
  item_hash text not null,
  title text,
  url text,
  -- pending = claimed by a run; seen = was already in the feed when it was added; skipped = not used
  -- (too old, or over the per-check cap); posted = post created (post_id); failed = could not create.
  status text not null default 'pending' check (status in ('pending', 'seen', 'skipped', 'posted', 'failed')),
  post_id uuid references socialapp.scheduled_posts(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (feed_id, item_hash)
);

-- The 90-day prune of items that left their feed.
create index if not exists autopost_items_seen_idx on socialapp.autopost_items (last_seen_at);

-- Where a post came from when it was not written in the composer ('autopost'). Null = composer / API.
alter table socialapp.scheduled_posts add column if not exists created_via text;

-- Prod runs the app as poskoo_app and migrations as postgres: hand the new tables to the app role.
-- Local databases may not have that role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.autopost_feeds owner to poskoo_app;
    alter table socialapp.autopost_items owner to poskoo_app;
  end if;
end $$;
