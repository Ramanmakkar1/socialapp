begin;

alter table socialapp.dm_rules add column if not exists ai_replies boolean not null default false;
alter table socialapp.dm_rules add column if not exists ai_business_info text;
alter table socialapp.dm_rules add column if not exists booking_url text;

commit;
