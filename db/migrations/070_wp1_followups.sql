-- Thread chains / follow-up comments (WP1, 2026-12-18). A post can carry extra parts that go out
-- after the main post on the same account: replies on thread networks (X, Threads, Bluesky,
-- Mastodon, ...) or comments under the post (Instagram, Facebook, LinkedIn). src/lib/postChain.ts.
--
-- scheduled_posts.thread keeps what the composer saved ([{text, media, delayMinutes}]) so a draft
-- reopens with its parts. post_target_followups holds one row per part per target; savePost
-- rewrites them together with the targets (cascade), the publisher claims them one at a time.

alter table socialapp.scheduled_posts add column if not exists thread jsonb;

-- What a reply to the main post needs ({id, meta}: Bluesky uri + cid, Nostr event id, ...).
-- external_post_id can be a web URL, which is not enough to reply to.
alter table socialapp.post_targets add column if not exists reply_ref jsonb;

create table if not exists socialapp.post_target_followups (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references socialapp.post_targets(id) on delete cascade,
  -- 0 = first follow-up (replies to the main post), 1 = replies to part 0, ...
  idx int not null check (idx >= 0 and idx < 50),
  text text not null default '',
  media jsonb not null default '[]'::jsonb,
  -- Wait this long after the previous part went out.
  delay_minutes int not null default 0 check (delay_minutes >= 0 and delay_minutes <= 10080),
  -- pending -> publishing (claimed) -> published | failed; skipped = an earlier part failed.
  status text not null default 'pending' check (status in ('pending', 'publishing', 'published', 'failed', 'skipped')),
  external_id text,
  meta jsonb,
  error text,
  claimed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (target_id, idx)
);

create index if not exists post_target_followups_open_idx on socialapp.post_target_followups (target_id, idx)
  where status in ('pending', 'publishing');

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.post_target_followups owner to poskoo_app;
  end if;
end $$;
