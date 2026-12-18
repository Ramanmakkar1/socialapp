-- Calendar preferences (2026-12-18, WP4), Settings → Preferences (src/lib/userPrefs.ts).
-- timezone: IANA zone the calendar shows; null = the browser's zone (the behaviour before this).
-- week_start: first day of the week in the week and month views, 0 = Sunday, 1 = Monday.
--   The default 0 keeps the existing calendar unchanged (it always started weeks on Sunday).
alter table socialapp.users add column if not exists timezone text
  check (timezone is null or char_length(timezone) between 1 and 64);
alter table socialapp.users add column if not exists week_start smallint not null default 0
  check (week_start in (0, 1));
