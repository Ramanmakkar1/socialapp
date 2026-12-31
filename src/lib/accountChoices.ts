// The connected accounts the composer can post to, per network (multi-account targeting).
// Only networks with two or more active accounts need a picker; with one, it is used as before.
// Client-safe (the composer imports it); the database loader is in accountChoicesServer.ts.

export type AccountChoice = { id: string; name: string; /** Customer (client) the account belongs to (migration 080). */ customer?: string };
export type AccountChoices = Partial<Record<string, AccountChoice[]>>;

export type SocialAccountChoiceRow = {
  id: string;
  platform: string;
  username: string | null;
  page_name: string | null;
  auth_type: string | null;
  page_id: string | null;
  /** Migration 080: custom name, disabled switch, customer name (joined). */
  display_name?: string | null;
  disabled_at?: Date | string | null;
  customer_name?: string | null;
};
export type YouTubeChoiceRow = { id: string; title: string | null; display_name?: string | null; disabled_at?: Date | string | null };

const HANDLE_NETWORKS = new Set(["instagram", "threads", "tiktok", "x", "bluesky", "mastodon", "pinterest", "ig_personal"]);

function display(row: SocialAccountChoiceRow): string {
  if (row.display_name?.trim()) return row.display_name.trim();
  const name = row.username?.trim() || row.page_name?.trim() || row.platform;
  return row.username && HANDLE_NETWORKS.has(row.platform) ? `@${name.replace(/^@/, "")}` : name;
}

/**
 * Rows must be active accounts, oldest first (the order the publisher falls back to). Disabled
 * accounts (Channel preferences) are left out. Each choice carries its customer name, for grouping.
 */
export function buildAccountChoices(social: SocialAccountChoiceRow[], youtube: YouTubeChoiceRow[]): AccountChoices {
  const out: AccountChoices = {};
  const add = (platform: string, choice: AccountChoice) => (out[platform] ??= []).push(choice);
  for (const row of social) {
    if (row.disabled_at) continue;
    const customer = row.customer_name?.trim() ? { customer: row.customer_name.trim() } : {};
    add(row.platform, { id: row.id, name: display(row), ...customer });
    // A Facebook Page is reached through the Instagram (Facebook login) account that holds it.
    if (row.platform === "instagram" && row.auth_type === "facebook_login" && row.page_id) {
      add("facebook", { id: row.id, name: row.page_name?.trim() || "Facebook Page", ...customer });
    }
  }
  for (const row of youtube) {
    if (row.disabled_at) continue;
    add("youtube", { id: row.id, name: row.display_name?.trim() || row.title?.trim() || "YouTube channel" });
  }
  for (const [platform, list] of Object.entries(out)) if (!list || list.length < 2) delete out[platform];
  return out;
}

/**
 * Google Business locations are usually different clients' businesses, so with several connected none is
 * picked for the user: a post must never land on a client's page because its location was the oldest.
 */
export const PICK_REQUIRED: readonly string[] = ["gbp"];

/** The accounts selected when the composer opens: the saved pick, else the account used today (the first). */
export function initialPicks(choices: AccountChoices, saved: Partial<Record<string, string[]>> | undefined): Record<string, string[]> {
  const picks: Record<string, string[]> = {};
  for (const [platform, list] of Object.entries(choices)) {
    if (!list?.length) continue;
    const valid = (saved?.[platform] ?? []).filter((id) => list.some((c) => c.id === id));
    picks[platform] = valid.length > 0 ? valid : PICK_REQUIRED.includes(platform) ? [] : [list[0].id];
  }
  return picks;
}

/**
 * Saved picks the composer cannot show as they are: an account of the post is not among the connected
 * ones any more, or its network has no picker (a single account). They are sent back unchanged until the
 * user picks again, so the server names the account that needs reconnecting instead of the post quietly
 * moving to another account.
 */
export function heldPicks(choices: AccountChoices, saved: Partial<Record<string, string[]>> | undefined): Record<string, string[]> {
  const held: Record<string, string[]> = {};
  for (const [platform, ids] of Object.entries(saved ?? {})) {
    if (!ids?.length) continue;
    const list = choices[platform];
    if (!list?.length || ids.some((id) => !list.some((c) => c.id === id))) held[platform] = ids;
  }
  return held;
}

/** The caption limit for the picked accounts: the strictest of theirs; undefined when none is known. */
export function pickedCaptionMax(ids: string[] | undefined, maxByAccount: Record<string, number>): number | undefined {
  const known = (ids ?? []).map((id) => maxByAccount[id]).filter((n) => n > 0);
  return known.length > 0 ? Math.min(...known) : undefined;
}

/**
 * A picker list grouped by customer, for the composer: accounts without a customer first, then each
 * customer A-Z. Order inside a group is kept (oldest first), so list[0] stays the default pick.
 */
export function groupChoicesByCustomer(list: AccountChoice[]): { customer: string | null; choices: AccountChoice[] }[] {
  const groups = new Map<string, AccountChoice[]>();
  for (const c of list) {
    const key = c.customer ?? "";
    const g = groups.get(key);
    if (g) g.push(c);
    else groups.set(key, [c]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)))
    .map(([customer, choices]) => ({ customer: customer || null, choices }));
}
