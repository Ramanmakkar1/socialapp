import { maybeQueueAiReply } from "@/lib/aiReplyQueue";
import { buildCommentDmMessage } from "@/lib/commentMessage";
import { getPool, query } from "@/lib/db";
import { applyOptOutCommand, isOptedOut, optOutCommand } from "@/lib/dmOptOut";
import { accountToken, isFollower } from "@/lib/followCheck";
import { recordLeadMagnetDelivery } from "@/lib/leadMagnets";
import { shortLinkFor } from "@/lib/links";
import { matchComment, type MatchableRule } from "@/lib/match";
import {
  extractEmail,
  extractMessageEvents,
  extractPhone,
  type MessageEvent,
} from "@/lib/messageParse";
import { nextAttemptDelayMs } from "@/lib/sendPolicy";
import { notifyContactCaptured } from "@/lib/webhookDelivery";

export type { MessageEvent };
export { extractEmail, extractMessageEvents, extractPhone };

export const FOLLOW_NUDGE_MESSAGE =
  "Looks like you're not following yet - follow us and reply 'done' again to get the link.";
export const MAX_FOLLOW_NUDGES = 2;

export function gatedLinkMessage(link: string): string {
  return "Thanks! Here's your link: " + link;
}

/**
 * gated_link   - the unlocked link (at most one per prompt; unique per contact + rule, migration 015)
 * gated_link_previous - an earlier link, renamed when a newer prompt unlocks the link again
 * follow_check - the link waiting for a follower check Instagram did not answer; the send
 *                worker re-checks with backoff and then sends the link, a nudge, or gives up
 * follow_nudge - "follow us first" reminder (at most MAX_FOLLOW_NUDGES per contact + rule)
 */
type DmEnqueueKind = "gated_link" | "follow_check" | "follow_nudge" | "story_reply" | "dm_keyword";

/**
 * SQL: link row `g` answers the prompt created at `promptAt`, so that prompt must not send another.
 * True while a link is waiting, and once one was (or may have been) delivered after the prompt. Only
 * a link that certainly never left (skipped before any attempt, or refused by Instagram on the
 * first one) does not count: the person can ask again.
 */
function linkAnswers(g: string, promptAt: string): string {
  return `(${g}.kind in ('gated_link', 'follow_check') and (
      ${g}.status = 'pending'
      or (${g}.created_at >= ${promptAt} and (
        ${g}.status = 'sent'
        or (${g}.kind = 'gated_link' and ((${g}.status = 'skipped' and ${g}.attempts > 0) or (${g}.status = 'failed' and ${g}.attempts > 1)))))))`;
}

/**
 * Idempotent enqueue per contact + rule. Concurrent webhooks are serialized by an advisory
 * lock, and the insert itself is ON CONFLICT DO NOTHING against the unique index, so two
 * deliveries of the same reply can never queue two links (bug h).
 */
async function enqueueGatedDm(params: {
  userId: string;
  socialAccountId: string;
  ruleId: string;
  contactId: string;
  recipientExternalId: string;
  kind: DmEnqueueKind;
  message: string;
  /** The gate prompt being answered (link and follower-check rows only). */
  promptId?: string;
  /** The automation matched as "any word": a link it already sent today counts as today's answer. */
  catchAll?: boolean;
}): Promise<boolean> {
  const { userId, socialAccountId, ruleId, contactId, recipientExternalId, kind, message, promptId, catchAll } = params;
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query(
      "select pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))",
      [contactId, ruleId],
    );
    if (kind === "story_reply" || kind === "dm_keyword") {
      // One automated answer per person and automation per day, however often they reply.
      const recent = await client.query(
        "select 1 as recent from socialapp.dm_queue where (kind=$3 or ($4::boolean and kind='gated_link')) and contact_id=$1 and rule_id=$2 and created_at > now() - interval '24 hours'",
        [contactId, ruleId, kind, catchAll ?? false],
      );
      if (recent.rows.length > 0) {
        await client.query("commit");
        return false;
      }
    } else if (kind === "follow_nudge") {
      const nudges = await client.query<{ n: number }>(
        "select count(*)::int as n from socialapp.dm_queue where contact_id=$1 and rule_id=$2 and kind='follow_nudge'",
        [contactId, ruleId],
      );
      if ((nudges.rows[0]?.n ?? 0) >= MAX_FOLLOW_NUDGES) {
        await client.query("commit");
        return false;
      }
    } else {
      const dup = await client.query(
        `select 1 as ok from socialapp.dm_queue g where g.contact_id=$1 and g.rule_id=$2
         and ${linkAnswers("g", "(select p.created_at from socialapp.dm_queue p where p.id=$3)")}`,
        [contactId, ruleId, promptId ?? null],
      );
      if (dup.rows.length > 0) {
        await client.query("commit");
        return false;
      }
      // The link of an earlier prompt keeps its history but frees the one-link-per-contact index.
      await client.query(
        "update socialapp.dm_queue set kind='gated_link_previous' where contact_id=$1 and rule_id=$2 and kind='gated_link'",
        [contactId, ruleId],
      );
    }
    const delayMs = kind === "follow_check" ? nextAttemptDelayMs(0) : 0;
    const inserted = await client.query(
      `insert into socialapp.dm_queue (user_id, social_account_id, rule_id, contact_id, comment_id, recipient_external_id, message, kind, next_attempt_at)
       values ($1,$2,$3,$4,null,$5,$6,$7, now() + ($8::int * interval '1 millisecond'))
       on conflict do nothing returning id`,
      [userId, socialAccountId, ruleId, contactId, recipientExternalId, message, kind, delayMs],
    );
    await client.query("commit");
    return inserted.rows.length > 0;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

type PendingGate = {
  prompt_id: string;
  rule_id: string;
  link_url: string;
  email_gate: boolean;
  follow_gate: boolean;
};

/**
 * The automation this person is answering: the most recent gate prompt that was actually
 * SENT to them from this account and is not unlocked yet, for a rule that is still active
 * and allowed on this account. Keyed on the prompts we sent, not on the contact's first
 * rule, so the reply unlocks the automation they replied to (bug i) and a returning lead
 * gets a second automation's link (bug k). A newer prompt can unlock the link again. Messages that
 * already carried the link (gate skipped: email known) are not prompts.
 */
const PENDING_GATE_SQL = `
  select q.id as prompt_id, q.rule_id, r.link_url, r.email_gate, r.follow_gate
  from socialapp.dm_queue q
  join socialapp.dm_rules r on r.id = q.rule_id
    and r.user_id = q.user_id
    and r.status = 'active'
    and (r.social_account_id is null or r.social_account_id = q.social_account_id)
  where q.contact_id = $1
    and q.social_account_id = $2
    and q.recipient_external_id = $3
    and q.kind in ('comment_reply', 'story_reply', 'dm_keyword')
    and q.status = 'sent'
    and (r.email_gate or r.follow_gate)
    and r.link_url is not null and r.link_url <> ''
    and not exists (
      select 1 from socialapp.dm_queue g
      where g.contact_id = q.contact_id and g.rule_id = q.rule_id
        and ${linkAnswers("g", "q.created_at")}
    )
    and not exists (
      select 1 from socialapp.short_links s
      where s.rule_id = q.rule_id and position('/l/' || s.code in q.message) > 0
    )
  order by q.sent_at desc nulls last, q.created_at desc
  limit 1
`;

async function linkFor(userId: string, ruleId: string, linkUrl: string): Promise<string> {
  try {
    return await shortLinkFor(userId, ruleId, linkUrl);
  } catch {
    return linkUrl;
  }
}

type TriggerRuleRow = MatchableRule & {
  dm_text: string;
  link_url: string | null;
  email_gate: boolean;
  follow_gate: boolean;
};

/** Email / phone found in the message, and which of them the contact did not have before. */
type SharedDetails = { email: string | null; phone: string | null; newEmail: boolean; newPhone: boolean };

/** Outgoing webhook when an email / phone shows up for the first time (never throws). */
function notifyDetailsShared(contactId: string, d: SharedDetails, ruleId: string | null): void {
  if (d.newEmail || d.newPhone) void notifyContactCaptured(contactId, d.newEmail ? "email_shared" : "phone_shared", ruleId);
}

/**
 * Story reply automation: a reply to one of the account's stories that matches an active
 * rule with the "story_reply" trigger gets the rule's DM (gates work like comment rules:
 * the person answers the prompt in the same chat). Returns true when a rule matched.
 */
async function handleStoryReply(account: { id: string; user_id: string }, event: MessageEvent, details: SharedDetails): Promise<boolean> {
  const rules = await query<TriggerRuleRow>(
    "select id, keywords, match_type, status, dm_text, link_url, email_gate, follow_gate from socialapp.dm_rules where user_id=$1 and status='active' and (social_account_id is null or social_account_id=$2) and 'story_reply' = any(triggers) order by created_at",
    [account.user_id, account.id],
  );
  const hit = matchComment(event.text, rules);
  if (!hit) return false;
  const rule = hit.rule;
  const contacts = await query<{ id: string; email: string | null; inserted?: boolean }>(
    `insert into socialapp.contacts(user_id, social_account_id, platform, external_id, username, source_rule_id, email, phone) values ($1,$2,'instagram',$3,$4,$5,$6,$7) on conflict (user_id, platform, external_id) do update set last_seen_at=now(), username=coalesce(excluded.username, socialapp.contacts.username), email=coalesce(excluded.email, socialapp.contacts.email), phone=coalesce(excluded.phone, socialapp.contacts.phone) returning id, email, (xmax = 0) as inserted`,
    [account.user_id, account.id, event.senderId, null, rule.id, details.email, details.phone],
  );
  const contact = contacts[0];
  if (!contact) return true;
  if (contact.inserted === true) void notifyContactCaptured(contact.id, "new_contact", rule.id);
  else notifyDetailsShared(contact.id, details, rule.id);
  const emailGate = rule.email_gate && !contact.email;
  const gated = emailGate || rule.follow_gate;
  const resolvedLink = !gated && rule.link_url ? await linkFor(account.user_id, rule.id, rule.link_url) : null;
  const message = buildCommentDmMessage({
    dmText: rule.dm_text,
    fromUsername: null,
    linkUrl: rule.link_url,
    emailGate,
    followGate: rule.follow_gate,
    resolvedLink,
  });
  await enqueueGatedDm({
    userId: account.user_id,
    socialAccountId: account.id,
    ruleId: rule.id,
    contactId: contact.id,
    recipientExternalId: event.senderId,
    kind: "story_reply",
    message,
  });
  return true;
}

/**
 * DM keyword automation (like CreatorFlow): an inbound DM that is not a story reply and
 * matches an active rule with the "dm" trigger gets the rule's DM once per conversation
 * per rule per day (gates work like comment rules: the person answers the prompt in the
 * same chat). Returns true when a rule matched. `skipCatchAll` leaves "any word" matches alone.
 */
async function handleDmKeyword(account: { id: string; user_id: string }, event: MessageEvent, details: SharedDetails, skipCatchAll = false): Promise<boolean> {
  const rules = await query<TriggerRuleRow>(
    "select id, keywords, match_type, status, dm_text, link_url, email_gate, follow_gate from socialapp.dm_rules where user_id=$1 and status='active' and (social_account_id is null or social_account_id=$2) and 'dm' = any(triggers) order by created_at",
    [account.user_id, account.id],
  );
  const hit = matchComment(event.text, rules);
  if (!hit || (skipCatchAll && hit.keyword === "*")) return false;
  const rule = hit.rule;
  const contacts = await query<{ id: string; email: string | null; inserted?: boolean }>(
    `insert into socialapp.contacts(user_id, social_account_id, platform, external_id, username, source_rule_id, email, phone) values ($1,$2,'instagram',$3,$4,$5,$6,$7) on conflict (user_id, platform, external_id) do update set last_seen_at=now(), username=coalesce(excluded.username, socialapp.contacts.username), email=coalesce(excluded.email, socialapp.contacts.email), phone=coalesce(excluded.phone, socialapp.contacts.phone) returning id, email, (xmax = 0) as inserted`,
    [account.user_id, account.id, event.senderId, null, rule.id, details.email, details.phone],
  );
  const contact = contacts[0];
  if (!contact) return true;
  if (contact.inserted === true) void notifyContactCaptured(contact.id, "new_contact", rule.id);
  else notifyDetailsShared(contact.id, details, rule.id);
  const emailGate = rule.email_gate && !contact.email;
  const gated = emailGate || rule.follow_gate;
  const resolvedLink = !gated && rule.link_url ? await linkFor(account.user_id, rule.id, rule.link_url) : null;
  const message = buildCommentDmMessage({
    dmText: rule.dm_text,
    fromUsername: null,
    linkUrl: rule.link_url,
    emailGate,
    followGate: rule.follow_gate,
    resolvedLink,
  });
  await enqueueGatedDm({
    userId: account.user_id,
    socialAccountId: account.id,
    ruleId: rule.id,
    contactId: contact.id,
    recipientExternalId: event.senderId,
    kind: "dm_keyword",
    message,
    catchAll: hit.keyword === "*",
  });
  return true;
}

export async function processMessageEvents(
  events: MessageEvent[],
): Promise<number> {
  let updated = 0;
  let hadFailure = false;
  for (const event of events) {
    try {
      const accounts = await query<{ id: string; user_id: string }>(
        "select id, user_id from socialapp.social_accounts where platform='instagram' and external_id=$1 and status='active'",
        [event.accountExternalId],
      );
      const account = accounts[0];
      if (!account) {
        continue;
      }
      // STOP / START (whole message) switch automated DMs off / on for this person (dmOptOut.ts).
      const command = optOutCommand(event.text);
      if (command) {
        const changed = await applyOptOutCommand(account, event.senderId, command, event.text);
        if (changed) updated += 1;
        // START from someone who never opted out is an ordinary message (it can be an automation's keyword).
        if (changed || command === "stop") continue;
      }
      // Opted out: no keyword replies, gated links, nudges or AI replies. Manual inbox replies still work.
      if (await isOptedOut(account.id, event.senderId)) {
        continue;
      }
      const email = extractEmail(event.text);
      const phone = extractPhone(event.text);
      const known = await query<{ id: string; email: string | null; phone: string | null }>(
        "select id, email, phone from socialapp.contacts where user_id=$1 and platform='instagram' and external_id=$2",
        [account.user_id, event.senderId],
      );
      const contactBefore = known[0];
      const pending = contactBefore
        ? (await query<PendingGate>(PENDING_GATE_SQL, [contactBefore.id, account.id, event.senderId]))[0]
        : undefined;
      const details: SharedDetails = {
        email,
        phone,
        newEmail: email !== null && !contactBefore?.email,
        newPhone: phone !== null && !contactBefore?.phone,
      };
      // The email a prompt asked for answers that prompt, even when the text also matches an automation.
      const answersEmailGate = Boolean(pending?.email_gate && email !== null);
      // Any other answer (like "done") goes to the prompt before an "any word" automation, but not before a real keyword.
      const gateReady = Boolean(pending && (!pending.email_gate || contactBefore?.email));
      if (!answersEmailGate) {
        if (event.storyReply ? await handleStoryReply(account, event, details) : await handleDmKeyword(account, event, details, gateReady)) {
          updated += 1;
          continue;
        }
      }
      const aiEligible = !event.storyReply && Boolean(event.text?.trim());
      if (email === null && phone === null && !pending) {
        if (!aiEligible) {
          continue;
        }
        // Plain message: make sure a contact row exists, then try an AI reply.
        const plain = await query<{ id: string }>(
          `insert into socialapp.contacts (user_id, social_account_id, platform, external_id, email, phone)
           values ($1, $5, 'instagram', $2, $3, $4)
           on conflict (user_id, platform, external_id) do update
           set email = coalesce(excluded.email, socialapp.contacts.email),
               phone = coalesce(excluded.phone, socialapp.contacts.phone),
               last_seen_at = now()
           returning id`,
          [account.user_id, event.senderId, null, null, account.id],
        );
        const plainContactId = plain[0]?.id ?? contactBefore?.id;
        if (plainContactId) {
          // Not awaited so the webhook still answers Meta quickly; maybeQueueAiReply never throws.
          void maybeQueueAiReply({
            userId: account.user_id,
            socialAccountId: account.id,
            accountExternalId: event.accountExternalId,
            contactId: plainContactId,
            senderId: event.senderId,
            text: event.text,
            hasPendingGate: false,
          });
        }
        continue;
      }
      const rows = await query<{ id: string }>(
        `insert into socialapp.contacts (user_id, social_account_id, platform, external_id, email, phone)
         values ($1, $5, 'instagram', $2, $3, $4)
         on conflict (user_id, platform, external_id) do update
         set email = coalesce(excluded.email, socialapp.contacts.email),
             phone = coalesce(excluded.phone, socialapp.contacts.phone),
             last_seen_at = now()
         returning id`,
        [account.user_id, event.senderId, email, phone, account.id],
      );
      updated += rows.length;
      const contactId = rows[0]?.id ?? contactBefore?.id;
      if (contactId) notifyDetailsShared(contactId, details, pending?.rule_id ?? null);
      if (!pending && contactId && aiEligible) {
        void maybeQueueAiReply({
          userId: account.user_id,
          socialAccountId: account.id,
          accountExternalId: event.accountExternalId,
          contactId,
          senderId: event.senderId,
          text: event.text,
          hasPendingGate: false,
        });
      }
      if (!pending || !contactId) {
        continue;
      }
      const emailOk = !pending.email_gate || Boolean(contactBefore?.email) || email !== null;
      if (!emailOk) {
        // Still waiting for the email the prompt asked for.
        continue;
      }
      const base = {
        userId: account.user_id,
        socialAccountId: account.id,
        ruleId: pending.rule_id,
        contactId,
        recipientExternalId: event.senderId,
        promptId: pending.prompt_id,
      };
      const linkMessage = gatedLinkMessage(await linkFor(account.user_id, pending.rule_id, pending.link_url));
      if (!pending.follow_gate) {
        if (await enqueueGatedDm({ ...base, kind: "gated_link", message: linkMessage })) await recordLeadMagnetDelivery(account.user_id, pending.rule_id, contactId);
        continue;
      }
      const creds = await accountToken(account.id);
      const following = creds ? await isFollower(event.senderId, creds.token, creds.authType) : null;
      if (following === true) {
        if (await enqueueGatedDm({ ...base, kind: "gated_link", message: linkMessage })) await recordLeadMagnetDelivery(account.user_id, pending.rule_id, contactId);
      } else if (following === false) {
        const nudged = await enqueueGatedDm({ ...base, kind: "follow_nudge", message: FOLLOW_NUDGE_MESSAGE });
        // No more reminders: an "any word" automation that waited for this prompt may answer.
        if (!nudged && !event.storyReply) await handleDmKeyword(account, event, { ...details, newEmail: false, newPhone: false });
      } else {
        // Instagram did not answer the follower check: keep a durable retry in the queue
        // (backoff, then a clear give-up) instead of dropping it or failing the webhook (bug g).
        console.error("processMessageEvents: follower check unavailable, queued a retry for contact", contactId);
        await enqueueGatedDm({ ...base, kind: "follow_check", message: linkMessage });
      }
    } catch (err) {
      console.error("processMessageEvents event failed", event.mid ?? event.senderId, err instanceof Error ? err.message : err);
      hadFailure = true;
    }
  }
  if (hadFailure) {
    throw new Error("message event processing incomplete");
  }
  return updated;
}
