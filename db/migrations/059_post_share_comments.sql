-- Shareable post preview + review comments (2026-12-17). A workspace member creates a secret link
-- (/share/<token>) for one post; anyone holding it sees the post as each network will show it and can
-- leave review comments, optionally anchored to a text selection in a caption.
-- (src/lib/postShare.ts = tokens + queries; src/lib/shareAnchors.ts = cleaning, anchors, highlights.)
-- Like every other table, user_id is the workspace OWNER.

create table if not exists socialapp.post_share_links (
  id uuid primary key default gen_random_uuid(),
  -- One link row per post: turning the link off and on again replaces the token in place.
  post_id uuid not null unique references socialapp.scheduled_posts(id) on delete cascade,
  user_id uuid not null references socialapp.users(id) on delete cascade,
  -- sha256 of the URL token. The token itself is never stored: it is derived from token_nonce with a
  -- server-side secret (src/lib/postShare.ts shareTokenFor), so this table alone cannot rebuild a link.
  token_hash text not null unique,
  token_nonce text not null,
  enabled boolean not null default true,
  created_by_user_id uuid references socialapp.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists post_share_links_user_idx on socialapp.post_share_links (user_id);

create table if not exists socialapp.post_share_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references socialapp.scheduled_posts(id) on delete cascade,
  user_id uuid not null references socialapp.users(id) on delete cascade,
  -- One level of replies: a reply points at a top-level comment (enforced in src/lib/postShare.ts).
  parent_id uuid references socialapp.post_share_comments(id) on delete cascade,
  -- Set when a signed-in workspace member wrote it ("Team" pill); null for outside reviewers.
  author_user_id uuid references socialapp.users(id) on delete set null,
  author_name text not null check (char_length(author_name) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  -- Text-selection anchor (all four set, or all null for a general comment). anchor_target is 'main'
  -- for the shared caption or a network id for that network's own caption; start/end are UTF-16
  -- offsets into it and anchor_quote is the selected text, used to detect later caption edits.
  anchor_target text check (anchor_target is null or char_length(anchor_target) <= 40),
  anchor_start int,
  anchor_end int,
  anchor_quote text check (anchor_quote is null or char_length(anchor_quote) <= 1000),
  resolved_at timestamptz,
  resolved_by_user_id uuid references socialapp.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (
    (anchor_target is null and anchor_start is null and anchor_end is null and anchor_quote is null)
    or (anchor_target is not null and anchor_start >= 0 and anchor_end > anchor_start and anchor_quote is not null)
  )
);

-- The comment list of one post, its replies, and the calendar's "open comments" count.
create index if not exists post_share_comments_post_idx on socialapp.post_share_comments (post_id, created_at);
create index if not exists post_share_comments_parent_idx on socialapp.post_share_comments (parent_id) where parent_id is not null;
create index if not exists post_share_comments_open_idx on socialapp.post_share_comments (user_id, post_id) where resolved_at is null and parent_id is null;

-- Prod runs the app as poskoo_app and migrations as postgres: hand the new tables to the app role.
-- Local databases may not have that role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'poskoo_app') then
    alter table socialapp.post_share_links owner to poskoo_app;
    alter table socialapp.post_share_comments owner to poskoo_app;
  end if;
end $$;
