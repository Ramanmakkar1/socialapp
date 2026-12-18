-- Data retention and deletion fixes for platform review (2026-12-18).
-- * data_deletion_requests: Meta deletion callbacks now cover Instagram, Facebook and Threads, and a
--   failed deletion is retried by the daily refresh-tokens job (src/lib/accountData.ts
--   retryPendingDeletions). meta_user_id holds the signed_request user id only while the request is
--   unfinished and is cleared when it completes.
-- * social_accounts.disconnected_at: set when an account becomes 'disconnected' (Disconnect button,
--   Meta deauthorize), cleared on reconnect. Contacts, DM text and webhook events of accounts that stay
--   disconnected for 30 days are purged by the daily job (purgeDisconnectedAccountData).
-- * events: owner user_id is set by the Meta webhook when the account is known; rows are deleted with
--   the user and purged after 30 days (purgeOldMetaEvents).
-- * youtube_channels.refreshed_at: channel title / avatar are re-fetched at least every 30 days
--   (YouTube API Services Developer Policies III.E.4); a disconnected channel keeps no title or avatar.

alter table socialapp.data_deletion_requests add column if not exists meta_user_id text;
alter table socialapp.data_deletion_requests add column if not exists attempts int not null default 0;
alter table socialapp.data_deletion_requests add column if not exists last_error text;
create index if not exists data_deletion_requests_pending_idx
  on socialapp.data_deletion_requests (requested_at) where status = 'received';

alter table socialapp.social_accounts add column if not exists disconnected_at timestamptz;
update socialapp.social_accounts set disconnected_at = coalesce(updated_at, now())
  where status = 'disconnected' and disconnected_at is null;

create or replace function socialapp.social_accounts_disconnected_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'disconnected' then
    if tg_op = 'INSERT' or old.status is distinct from 'disconnected' or new.disconnected_at is null then
      new.disconnected_at := coalesce(new.disconnected_at, now());
    end if;
  else
    new.disconnected_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists social_accounts_disconnected_at on socialapp.social_accounts;
create trigger social_accounts_disconnected_at
  before insert or update of status on socialapp.social_accounts
  for each row execute function socialapp.social_accounts_disconnected_at();

create index if not exists social_accounts_disconnected_idx
  on socialapp.social_accounts (disconnected_at) where status = 'disconnected';

-- Deleting a user deletes their raw webhook events too (was "set null", which kept them forever).
alter table socialapp.events drop constraint if exists events_user_id_fkey;
alter table socialapp.events
  add constraint events_user_id_fkey foreign key (user_id) references socialapp.users(id) on delete cascade;
create index if not exists events_user_idx on socialapp.events (user_id) where user_id is not null;

alter table socialapp.youtube_channels add column if not exists refreshed_at timestamptz not null default now();
update socialapp.youtube_channels set title = '', avatar_url = null where status = 'disconnected';
