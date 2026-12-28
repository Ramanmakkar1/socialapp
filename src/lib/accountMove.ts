// Server only: a social account belongs to one Poskoo account at a time (one comment must never get two
// Auto-DMs). Someone who has just signed in to that social account may bring it to their own Poskoo
// account: at once when the other one is disconnected or expired, otherwise after "Connect it here".
//
// The other owner keeps their row, rules, contacts and posts: the row is disconnected and its
// external_id gets a "#moved-<row id>" ending, which frees the (platform, external_id) key. Nothing of
// theirs is readable by the new owner. Bringing the account back later revives that same row.
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import { channelMovedEmail } from "@/lib/emailTemplates";
import { inBackground } from "@/lib/emailNotify";
import { sendEmail } from "@/lib/email";
import { isReminderNetwork } from "@/lib/networks/reminder";
import { maskEmail } from "@/lib/referrals";

export const MOVE_COOKIE = "connect_move";
const MOVE_MAX_AGE_S = 10 * 60;
export const MOVED_MARK = "#moved-";

export type MovedAccount = { id: string; username: string | null; email: string | null; name: string | null };

/** Remembers "Connect it here" for this user and network during the sign-in round trip. */
export async function allowMove(userId: string, network: string): Promise<void> {
  (await cookies()).set(MOVE_COOKIE, `${network}:${userId}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MOVE_MAX_AGE_S,
  });
}

/** True (once) when this user pressed "Connect it here" for this network. */
export async function takeMovePermission(userId: string, network: string): Promise<boolean> {
  try {
    const store = await cookies();
    if (store.get(MOVE_COOKIE)?.value !== `${network}:${userId}`) return false;
    store.delete({ name: MOVE_COOKIE, path: "/" });
    return true;
  } catch {
    return false; // no request scope (jobs, tests)
  }
}

/** Reminder channels have no sign-in, so there is no proof that the person owns the account. */
const provesOwnership = (platform: string) => !isReminderNetwork(platform);

/** True when another Poskoo account uses this social account right now and the person has not chosen to move it. */
export async function isTakenByOther(userId: string, platform: string, externalId: string, move = false): Promise<boolean> {
  if (move && provesOwnership(platform)) return false;
  const rows = await query<{ user_id: string }>(
    `select user_id from socialapp.social_accounts where platform=$1 and external_id=$2${provesOwnership(platform) ? " and status='active'" : ""}`,
    [platform, externalId],
  );
  return Boolean(rows[0] && rows[0].user_id !== userId);
}

/** "ra•••@gmail.com" of the Poskoo account that has it, for people who forgot where they connected it. */
export async function takenByHint(platform: string, externalId: string): Promise<string | null> {
  try {
    const rows = await query<{ email: string | null }>(
      `select coalesce(c.email, u.email) as email from socialapp.social_accounts a join socialapp.users u on u.id = a.user_id
       left join socialapp.users c on c.id = u.created_by_user_id where a.platform=$1 and a.external_id=$2`,
      [platform, externalId],
    );
    return rows[0]?.email ? maskEmail(rows[0].email) : null;
  } catch {
    return null;
  }
}

/**
 * Call right before saving a freshly signed-in account. "taken" = in use elsewhere and not moved.
 * Otherwise the key is free for this user; `moved` is the other owner's row when there was one.
 */
export async function claimAccount(userId: string, platform: string, externalId: string, move = false): Promise<"taken" | { moved: MovedAccount | null }> {
  if (await isTakenByOther(userId, platform, externalId, move)) return "taken";
  if (!provesOwnership(platform)) return { moved: null };
  // One statement, so two sign-ins at the same moment can't both take the row. page_id goes too: raw
  // webhook events of that Page belong to the new owner from here on.
  const rows = await query<MovedAccount>(
    `with moved as (
       update socialapp.social_accounts set external_id = external_id || '${MOVED_MARK}' || id::text, page_id=null, status='disconnected',
         access_token_enc=null, refresh_token_enc=null, secret_enc=null, token_expires_at=null, updated_at=now()
       where platform=$1 and external_id=$2 and user_id <> $3 and ($4 or status <> 'active')
       returning id, user_id, username
     ), stopped as (
       update socialapp.dm_queue q set status='skipped', last_error='Account moved to another Poskoo account' from moved
       where q.social_account_id = moved.id and q.status='pending'
     )
     select moved.id, moved.username, coalesce(c.email, u.email) as email, u.name
     from moved join socialapp.users u on u.id = moved.user_id left join socialapp.users c on c.id = u.created_by_user_id`,
    [platform, externalId, userId, move],
  );
  // It was theirs before it moved away: bring the old row (rules, history) back instead of starting empty.
  await query(
    `update socialapp.social_accounts set external_id=$2, updated_at=now()
     where id = (select id from socialapp.social_accounts where platform=$1 and user_id=$3 and starts_with(external_id, $2 || '${MOVED_MARK}') order by updated_at desc limit 1)
       and not exists (select 1 from socialapp.social_accounts where platform=$1 and external_id=$2)`,
    [platform, externalId, userId],
  );
  return { moved: rows[0] ?? null };
}

/** After the save: people who wrote STOP stay opted out, and the previous owner is told by e-mail. */
export async function finishMove(moved: MovedAccount | null, newAccountId: string, networkLabel: string): Promise<void> {
  if (!moved) return;
  await query(
    `insert into socialapp.dm_opt_outs (social_account_id, recipient_external_id, keyword, opted_out_at)
     select $2, recipient_external_id, keyword, opted_out_at from socialapp.dm_opt_outs where social_account_id=$1
     on conflict do nothing`,
    [moved.id, newAccountId],
  );
  if (!moved.email) return;
  const { email, name, username } = moved;
  inBackground("channel_moved", async () => {
    const mail = channelMovedEmail({ name, platform: networkLabel, account: username });
    await sendEmail({ to: email, subject: mail.subject, html: mail.html, text: mail.text, tag: "channel_moved" });
  });
}
