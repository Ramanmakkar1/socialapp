// Channel preferences (migration 080): rename, disable / enable, move to a customer, and per-account
// posting time slots. Every write is scoped to the workspace owner's user_id, so an id from another
// workspace matches no row. Server only; callers check the workspace role (admin) first.
import { query } from "@/lib/db";
import { isValidTimeZone, nextSlotForAccounts, splitScheduleRows, type AccountSchedule, type AccountTargets, type ChannelSchedule } from "@/lib/postingSchedule";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_NAME = 80;
export const MAX_CUSTOMERS = 200;

export type Result = { ok: true } | { ok: false; error: string };
export type Customer = { id: string; name: string };

/** A sidebar channel id: a social_accounts uuid, or "yt-" + youtube_channels uuid. */
export function parseChannelId(raw: unknown): { table: "social_accounts" | "youtube_channels"; id: string } | null {
  if (typeof raw !== "string") return null;
  const yt = raw.startsWith("yt-");
  const id = yt ? raw.slice(3) : raw;
  if (!UUID_RE.test(id)) return null;
  return { table: yt ? "youtube_channels" : "social_accounts", id };
}

/** Trimmed, single-spaced name; "" = clear (null); too long or control characters = error. */
export function cleanName(raw: unknown): { ok: true; name: string | null } | { ok: false; error: string } {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (name === "") return { ok: true, name: null };
  if (name.length > MAX_NAME) return { ok: false, error: `Keep the name under ${MAX_NAME} characters.` };
  if (/[\u0000-\u001f\u007f]/.test(name)) return { ok: false, error: "The name has characters that are not allowed." };
  return { ok: true, name };
}

/** Days 1-7 (deduped, sorted) and "HH:MM" times (deduped, sorted, max 12). */
export function cleanSlots(days: unknown[], times: unknown[]): { days: number[]; times: string[] } {
  const d = [...new Set(days.map((v) => Number(String(v).trim())).filter((v) => Number.isInteger(v) && v >= 1 && v <= 7))].sort((a, b) => a - b);
  const t = [...new Set(times.map((v) => String(v).trim()).filter((v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)))].sort().slice(0, 12);
  return { days: d, times: t };
}

export async function renameChannel(userId: string, channelId: string, rawName: unknown): Promise<Result> {
  const ch = parseChannelId(channelId);
  if (!ch) return { ok: false, error: "Unknown channel." };
  const name = cleanName(rawName);
  if (!name.ok) return name;
  const rows = await query<{ id: string }>(`update socialapp.${ch.table} set display_name=$3, updated_at=now() where user_id=$1 and id=$2 returning id`, [userId, ch.id, name.name]);
  return rows.length ? { ok: true } : { ok: false, error: "Unknown channel." };
}

/** Disabled channels stay connected but are not offered in the composer and never published to. */
export async function setChannelDisabled(userId: string, channelId: string, disabled: boolean): Promise<Result> {
  const ch = parseChannelId(channelId);
  if (!ch) return { ok: false, error: "Unknown channel." };
  const rows = await query<{ id: string }>(
    `update socialapp.${ch.table} set disabled_at=${disabled ? "coalesce(disabled_at, now())" : "null"}, updated_at=now() where user_id=$1 and id=$2 returning id`,
    [userId, ch.id],
  );
  return rows.length ? { ok: true } : { ok: false, error: "Unknown channel." };
}

export async function listCustomers(userId: string): Promise<Customer[]> {
  try {
    return await query<Customer>("select id::text, name from socialapp.customers where user_id=$1 order by lower(name) limit $2", [userId, MAX_CUSTOMERS]);
  } catch {
    return []; // migration 080 not applied yet
  }
}

/** Creates a customer, or returns the existing one with the same name (case-insensitive). */
export async function createCustomer(userId: string, rawName: unknown): Promise<{ ok: true; customer: Customer } | { ok: false; error: string }> {
  const name = cleanName(rawName);
  if (!name.ok) return name;
  if (!name.name) return { ok: false, error: "Give the customer a name." };
  const existing = await query<Customer>("select id::text, name from socialapp.customers where user_id=$1 and lower(name)=lower($2)", [userId, name.name]);
  if (existing[0]) return { ok: true, customer: existing[0] };
  const count = await query<{ n: number }>("select count(*)::int as n from socialapp.customers where user_id=$1", [userId]);
  if ((count[0]?.n ?? 0) >= MAX_CUSTOMERS) return { ok: false, error: "Too many customers." };
  const rows = await query<Customer>(
    `insert into socialapp.customers (user_id, name) values ($1, $2)
     on conflict (user_id, lower(name)) do update set updated_at=now() returning id::text, name`,
    [userId, name.name],
  );
  return { ok: true, customer: rows[0] };
}

/** Deleting a customer keeps its channels (customer_id goes back to null). */
export async function deleteCustomer(userId: string, customerId: string): Promise<Result> {
  if (!UUID_RE.test(customerId)) return { ok: false, error: "Unknown customer." };
  const rows = await query<{ id: string }>("delete from socialapp.customers where user_id=$1 and id=$2 returning id", [userId, customerId]);
  return rows.length ? { ok: true } : { ok: false, error: "Unknown customer." };
}

/** Moves a connected account to a customer (null = no customer). Both must belong to the workspace. */
export async function assignCustomer(userId: string, channelId: string, customerId: string | null): Promise<Result> {
  const ch = parseChannelId(channelId);
  if (!ch || ch.table !== "social_accounts") return { ok: false, error: "This channel cannot be moved to a customer." };
  if (customerId !== null) {
    if (!UUID_RE.test(customerId)) return { ok: false, error: "Unknown customer." };
    const own = await query<{ id: string }>("select id from socialapp.customers where user_id=$1 and id=$2", [userId, customerId]);
    if (!own.length) return { ok: false, error: "Unknown customer." };
  }
  const rows = await query<{ id: string }>(
    "update socialapp.social_accounts set customer_id=$3, updated_at=now() where user_id=$1 and id=$2 returning id",
    [userId, ch.id, customerId],
  );
  return rows.length ? { ok: true } : { ok: false, error: "Unknown channel." };
}

/** The platforms an account can carry a schedule for: its own, plus "facebook" for an Instagram login holding a Page. */
function schedulePlatformsOf(row: { platform: string; auth_type: string | null; page_id: string | null }): string[] {
  return row.platform === "instagram" && row.auth_type === "facebook_login" && row.page_id ? ["instagram", "facebook"] : [row.platform];
}

/**
 * Saves one account's own time slots (replacing earlier ones). Empty days and times = remove them,
 * so the account follows its platform's schedule again.
 */
export async function saveAccountSchedule(
  userId: string,
  accountId: string,
  input: { platform: string; timezone: string; days: unknown[]; times: unknown[] },
): Promise<Result> {
  if (!UUID_RE.test(accountId)) return { ok: false, error: "Unknown channel." };
  if (!isValidTimeZone(input.timezone)) return { ok: false, error: "Unknown time zone." };
  const accounts = await query<{ platform: string; auth_type: string | null; page_id: string | null }>(
    "select platform, auth_type, page_id from socialapp.social_accounts where user_id=$1 and id=$2",
    [userId, accountId],
  );
  const account = accounts[0];
  if (!account || !schedulePlatformsOf(account).includes(input.platform)) return { ok: false, error: "Unknown channel." };
  const { days, times } = cleanSlots(input.days, input.times);
  if (days.length === 0 && times.length === 0) {
    await query("delete from socialapp.posting_schedules where user_id=$1 and social_account_id=$2 and platform=$3", [userId, accountId, input.platform]);
    return { ok: true };
  }
  // Half a schedule would silently stop "Add to queue" for this account: ask for both.
  if (days.length === 0) return { ok: false, error: "Pick at least one day." };
  if (times.length === 0) return { ok: false, error: "Add at least one time." };
  await query(
    `insert into socialapp.posting_schedules (user_id, platform, social_account_id, timezone, days, times)
     values ($1, $2, $3, $4, $5::int[], $6::text[])
     on conflict (social_account_id, platform) where social_account_id is not null do update
       set timezone=excluded.timezone, days=excluded.days, times=excluded.times, updated_at=now()`,
    [userId, input.platform, accountId, input.timezone, days, times],
  );
  return { ok: true };
}

/** Every per-account schedule of the workspace (for nextSlotForAccounts). */
export async function loadAccountSchedules(userId: string): Promise<AccountSchedule[]> {
  try {
    const rows = await query<{ platform: string; timezone: string; days: number[]; times: string[]; social_account_id: string }>(
      "select platform, timezone, days, times, social_account_id::text from socialapp.posting_schedules where user_id=$1 and social_account_id is not null",
      [userId],
    );
    return splitScheduleRows(rows).accounts;
  } catch {
    return [];
  }
}

type ScheduleRow = { platform: string; timezone: string; days: number[]; times: string[]; social_account_id?: string | null };

/**
 * Every posting schedule of the workspace, split into platform-wide and per-account ones. Readers
 * that only want platform schedules must use `.platform` (a plain `select ... where user_id=$1`
 * also returns the per-account rows since migration 080). Throws when the table is missing.
 */
export async function loadWorkspaceSchedules(userId: string): Promise<{ platform: ChannelSchedule[]; accounts: AccountSchedule[] }> {
  const rows = await query<ScheduleRow>(
    "select platform, timezone, days, times, social_account_id::text from socialapp.posting_schedules where user_id=$1",
    [userId],
  ).catch(() =>
    // Migration 080 not applied yet: every row is a platform schedule.
    query<ScheduleRow>("select platform, timezone, days, times from socialapp.posting_schedules where user_id=$1", [userId]),
  );
  return splitScheduleRows(rows);
}

/**
 * `targets` with the default account (the oldest connected one, where the post will go) filled in for each
 * network without a pick, so that channel's own time slots count too: the composer has no picker, and sends
 * no id, when a network has a single account.
 */
export async function withDefaultAccounts(userId: string, targets: AccountTargets): Promise<AccountTargets> {
  if (Object.values(targets).every((ids) => ids && ids.length > 0)) return targets;
  const rows = await query<{ platform: string; id: string }>(
    `select distinct on (n.platform) n.platform, a.id::text as id
       from socialapp.social_accounts a
       cross join lateral (values (a.platform), (case when a.platform='instagram' and a.auth_type='facebook_login' and a.page_id is not null then 'facebook' end)) n(platform)
      where a.user_id=$1 and a.status='active' and a.access_token_enc is not null and (to_jsonb(a)->>'disabled_at') is null and n.platform is not null
      order by n.platform, a.created_at`,
    [userId],
  ).catch(() => []);
  return Object.fromEntries(
    Object.entries(targets).map(([platform, ids]) => {
      const fallback = rows.find((r) => r.platform === platform)?.id;
      return [platform, ids && ids.length > 0 ? ids : fallback ? [fallback] : []];
    }),
  );
}

/**
 * The times upcoming posts of the workspace already use: scheduled, or waiting for approval (without
 * `exceptPostId`, the post being queued again). Empty when they can't be read.
 */
export async function takenPostTimes(userId: string, exceptPostId: string | null = null): Promise<number[]> {
  try {
    const rows = await query<{ scheduled_at: Date }>(
      `select scheduled_at from socialapp.scheduled_posts
       where user_id=$1 and status in ('scheduled','pending_approval') and scheduled_at > now() and ($2::uuid is null or id <> $2::uuid)`,
      [userId, exceptPostId],
    );
    return rows.map((r) => new Date(r.scheduled_at).getTime());
  } catch {
    return [];
  }
}

/**
 * "Add to queue" for a post going to `targets` (network → picked account ids; [] = the default
 * account): the earliest slot no other post uses, each picked account using its own time slots and falling back to
 * its platform's schedule. Null when no schedule applies (or the table is missing).
 */
export async function nextQueueSlotForAccounts(userId: string, targets: AccountTargets, nowMs: number = Date.now(), exceptPostId: string | null = null): Promise<Date | null> {
  try {
    const { platform, accounts } = await loadWorkspaceSchedules(userId);
    const slot = nextSlotForAccounts(await withDefaultAccounts(userId, targets), platform, accounts, nowMs, await takenPostTimes(userId, exceptPostId));
    return slot === null ? null : new Date(slot);
  } catch {
    return null;
  }
}

/**
 * Of `postIds`, the posts that go to one of the customer's channels: a target picked on one of its
 * accounts, or a target with no account picked on a network where the customer has an account
 * (Facebook Pages come from the customer's Facebook-login Instagram accounts). Calendar filter.
 */
export async function postIdsForCustomer(userId: string, customerId: string, postIds: string[]): Promise<Set<string>> {
  if (!UUID_RE.test(customerId) || postIds.length === 0) return new Set();
  const rows = await query<{ id: string }>(
    `with acc as (
       select id, platform, auth_type, page_id from socialapp.social_accounts where user_id=$1 and customer_id=$2
     ), nets as (
       select platform from acc union select 'facebook' from acc where platform='instagram' and auth_type='facebook_login' and page_id is not null
     )
     select distinct t.post_id::text as id
       from socialapp.post_targets t join socialapp.scheduled_posts p on p.id = t.post_id
      where p.user_id=$1 and t.post_id = any($3::uuid[])
        and (t.social_account_id in (select id from acc)
             or (t.social_account_id is null and t.youtube_channel_id is null and t.platform in (select platform from nets)))`,
    [userId, customerId, postIds.filter((id) => UUID_RE.test(id))],
  );
  return new Set(rows.map((r) => r.id));
}
