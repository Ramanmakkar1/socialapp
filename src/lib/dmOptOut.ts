// Server only: STOP / START handling for automated Instagram DMs (migration 062).
// Meta Developer Policies 5.2: give people an ongoing way to opt out and honour it immediately.
// An opt-out is per connected account and per person (Instagram-scoped id); manual inbox
// replies stay allowed, every automated kind is skipped (messages.ts before queueing,
// sender.ts again before sending).
import { getPool, query } from "@/lib/db";

const OPT_OUT_WORDS = new Set(["stop", "unsubscribe", "stopp", "arret", "arrêt"]);
const OPT_IN_WORDS = new Set(["start"]);

export const OPT_OUT_CONFIRMATION = "You won't get automated messages from us again. Reply START to opt back in.";
export const OPT_IN_CONFIRMATION = "You're opted back in to automated messages. Reply STOP at any time to opt out.";
/** dm_queue.kind of the confirmation; sent even when the person has opted out. */
export const OPT_OUT_CONFIRM_KIND = "opt_out_confirm";
export const OPTED_OUT_SKIP_ERROR = "Not sent: this person replied STOP and opted out of automated messages.";

/** "stop" / "start" when the WHOLE message is one of the keywords (any case, surrounding spaces and punctuation ignored). */
export function optOutCommand(text: string | null | undefined): "stop" | "start" | null {
  if (!text) return null;
  const word = text.trim().replace(/^[\s.!?,;:'"]+|[\s.!?,;:'"]+$/g, "").toLowerCase();
  if (OPT_OUT_WORDS.has(word)) return "stop";
  if (OPT_IN_WORDS.has(word)) return "start";
  return null;
}

/** dm_queue kinds that are automated (everything except replies a person typed in the inbox and the STOP/START confirmation). */
export function isAutomatedKind(kind: string): boolean {
  return kind !== "manual_reply" && kind !== OPT_OUT_CONFIRM_KIND;
}

export async function isOptedOut(socialAccountId: string, recipientExternalId: string): Promise<boolean> {
  const rows = await query<{ opted_out: number }>(
    "select 1 as opted_out from socialapp.dm_opt_outs where social_account_id=$1 and recipient_external_id=$2",
    [socialAccountId, recipientExternalId],
  );
  return rows.length > 0;
}

/**
 * Applies STOP or START from `recipientExternalId` to `account`. STOP: records the opt-out,
 * skips every pending automated DM to that person from this account and queues ONE
 * confirmation (only when they were not opted out already). START: removes the opt-out and
 * confirms (only when they were opted out). Returns true when the state changed.
 */
export async function applyOptOutCommand(
  account: { id: string; user_id: string },
  recipientExternalId: string,
  command: "stop" | "start",
  keyword: string,
): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    let changed: boolean;
    if (command === "stop") {
      const ins = await client.query(
        `insert into socialapp.dm_opt_outs (social_account_id, recipient_external_id, keyword)
         values ($1, $2, $3) on conflict (social_account_id, recipient_external_id) do nothing returning social_account_id`,
        [account.id, recipientExternalId, keyword.trim().slice(0, 40)],
      );
      changed = ins.rows.length > 0;
      await client.query(
        `update socialapp.dm_queue set status='skipped', last_error=$3
         where social_account_id=$1 and recipient_external_id=$2 and status='pending' and kind not in ('manual_reply', '${OPT_OUT_CONFIRM_KIND}')`,
        [account.id, recipientExternalId, OPTED_OUT_SKIP_ERROR],
      );
    } else {
      const del = await client.query(
        "delete from socialapp.dm_opt_outs where social_account_id=$1 and recipient_external_id=$2 returning social_account_id",
        [account.id, recipientExternalId],
      );
      changed = del.rows.length > 0;
    }
    if (changed) {
      // Keep a contact row so the opt-out shows in Contacts.
      const contact = await client.query<{ id: string }>(
        `insert into socialapp.contacts (user_id, social_account_id, platform, external_id)
         values ($1, $2, 'instagram', $3)
         on conflict (user_id, platform, external_id) do update set last_seen_at = now()
         returning id`,
        [account.user_id, account.id, recipientExternalId],
      );
      await client.query(
        `insert into socialapp.dm_queue (user_id, social_account_id, rule_id, contact_id, comment_id, recipient_external_id, message, kind, next_attempt_at)
         values ($1, $2, null, $3, null, $4, $5, '${OPT_OUT_CONFIRM_KIND}', now())`,
        [account.user_id, account.id, contact.rows[0]?.id ?? null, recipientExternalId, command === "stop" ? OPT_OUT_CONFIRMATION : OPT_IN_CONFIRMATION],
      );
    }
    await client.query("commit");
    return changed;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
