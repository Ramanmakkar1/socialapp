begin;

-- Caption link shortening: links in a post's caption become Poskoo short links (/l/<code>) at publish
-- time, so clicks can be counted per post. One code per (post, original URL): every network the post
-- goes to shares it, and republishing / retrying reuses it.
alter table socialapp.short_links add column if not exists post_id uuid
  references socialapp.scheduled_posts(id) on delete cascade;

create unique index if not exists short_links_post_target_uidx
  on socialapp.short_links (post_id, target_url) where post_id is not null;

-- Workspace default (off until the user turns it on in Settings).
alter table socialapp.users add column if not exists shorten_links boolean not null default false;

-- Per-post override from the composer: null = follow the workspace default.
alter table socialapp.scheduled_posts add column if not exists shorten_links boolean;

-- No new tables, so no "owner to poskoo_app" block (056-060 need it only for tables they create);
-- existing tables keep their owner and grants.

commit;
