-- Automated-DM opt-out (2026-12-18, Meta Developer Policies 5.2: an ongoing way to opt out that is
-- honoured immediately). A person who replies STOP / UNSUBSCRIBE / STOPP / ARRET (whole message,
-- any case) to a connected Instagram account gets one confirmation and then no more automated DMs
-- from THAT account (keyword replies, gated links, follow nudges, AI replies, comment replies).
-- START removes the row. Manual replies from the inbox are still allowed.
-- Written by src/lib/dmOptOut.ts (called from src/lib/messages.ts); enforced again at send time by
-- src/lib/sender.ts. Rows go away with the account (on delete cascade).

create table if not exists socialapp.dm_opt_outs (
  social_account_id uuid not null references socialapp.social_accounts(id) on delete cascade,
  -- Instagram-scoped id of the person (dm_queue.recipient_external_id / contacts.external_id).
  recipient_external_id text not null,
  -- The keyword they sent (STOP, UNSUBSCRIBE, ...), for support questions.
  keyword text,
  opted_out_at timestamptz not null default now(),
  primary key (social_account_id, recipient_external_id)
);

create index if not exists dm_opt_outs_recipient_idx on socialapp.dm_opt_outs (recipient_external_id);
