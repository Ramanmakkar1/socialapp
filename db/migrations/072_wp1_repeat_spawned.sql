-- Repeating posts (WP1, 2026-12-18): repeat_spawned_at marks an occurrence whose next occurrence was
-- already inserted. Without it a later status refresh of an old occurrence (a delayed thread part, a
-- reminder being ticked) would re-create a next occurrence the user deleted to stop the series.

alter table socialapp.scheduled_posts add column if not exists repeat_spawned_at timestamptz;
