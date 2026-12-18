-- Repeating posts (WP1, 2026-12-18). repeat_rule = {"every": "day"|"week"|"month", "interval": 1-12,
-- "until": ISO date or null, "count": total occurrences or null} (src/lib/repeatPosts.ts).
-- After an occurrence publishes, the next one is inserted as a new scheduled post pointing at the
-- series' first post (repeat_parent_id). The unique key makes that insert happen once even when two
-- publisher runs overlap (insert ... on conflict do nothing).

alter table socialapp.scheduled_posts add column if not exists repeat_rule jsonb;
alter table socialapp.scheduled_posts add column if not exists repeat_parent_id uuid
  references socialapp.scheduled_posts(id) on delete set null;

create unique index if not exists scheduled_posts_repeat_occurrence_uidx
  on socialapp.scheduled_posts (repeat_parent_id, scheduled_at) where repeat_parent_id is not null;
