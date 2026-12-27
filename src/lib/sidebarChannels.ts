// Server only: the connected channels shown in the app sidebar (Buffer-style channel list).
import { isDbConfigured, query } from "@/lib/db";
import { isExtraNetwork } from "@/lib/networks/tokenNetworks";

import { assignChannelSlugs, channelHref, type SidebarChannel } from "@/lib/sidebarChannelsShared";
export { channelHref, type SidebarChannel };

/** Channel preference columns (migration 080); absent before it runs. */
type PrefCols = { display_name?: string | null; disabled_at?: Date | string | null; customer_id?: string | null; customer_name?: string | null };
type AccountRow = { id?: string; platform: string; username: string | null; page_name: string | null; status: string } & PrefCols;
type YoutubeRow = { id?: string; title: string; status: string } & PrefCols;

// Well above the largest plan (25 channels). Rows of disconnected channels count too, and a channel cut off here
// would vanish from the sidebar and its page would be "not found".
const MAX_ROWS = 200;

type CountRow = { platform: string; n: number };

/** Custom name / disabled / customer of a row, as optional SidebarChannel fields. */
function prefs(row: PrefCols): Partial<SidebarChannel> {
  return {
    ...(row.disabled_at ? { disabled: true } : {}),
    ...(row.customer_id ? { customerId: row.customer_id, customer: row.customer_name?.trim() || "Customer" } : {}),
  };
}

/**
 * Builds the sidebar list: one row per connected account, with the platform's scheduled-post count.
 * Slugs come from the network's own name, so renaming a channel never changes its URL.
 */
export function buildChannels(accounts: AccountRow[], youtube: YoutubeRow[], counts: CountRow[]): SidebarChannel[] {
  const countOf = (p: string) => counts.find((c) => c.platform === p)?.n ?? 0;
  const out: SidebarChannel[] = [];
  const custom: (string | null | undefined)[] = [];
  for (const a of accounts) {
    // LinkedIn (member name) and Google Business Profile (location title) are names, not handles: no "@" in front of it.
    const name =
      (a.username && (a.platform === "linkedin" || a.platform === "gbp" || a.platform === "fb_group" || isExtraNetwork(a.platform) ? a.username : `@${a.username.replace(/^@/, "")}`)) || a.page_name || a.platform;
    out.push({ platform: a.platform, name, status: a.status, scheduled: countOf(a.platform), ...(a.id ? { id: a.id } : {}), ...prefs(a) });
    custom.push(a.display_name);
  }
  for (const y of youtube) {
    out.push({ platform: "youtube", name: y.title || "YouTube channel", status: y.status, scheduled: countOf("youtube"), ...(y.id ? { id: `yt-${y.id}` } : {}), ...prefs(y) });
    custom.push(y.display_name);
  }
  return assignChannelSlugs(out).map((c, i) => {
    const display = custom[i]?.trim();
    return display && display !== c.name ? { ...c, name: display, originalName: c.name } : c;
  });
}

export async function getSidebarChannels(userId: string): Promise<SidebarChannel[]> {
  if (!isDbConfigured()) return [];
  let accounts: AccountRow[] = [];
  let youtube: YoutubeRow[] = [];
  let counts: CountRow[] = [];
  try {
    accounts = await query<AccountRow>(
      `select a.id::text, a.platform, a.username, a.page_name, a.status, a.display_name, a.disabled_at, a.customer_id::text, c.name as customer_name
         from socialapp.social_accounts a left join socialapp.customers c on c.id = a.customer_id
        where a.user_id=$1 order by a.created_at limit ${MAX_ROWS}`,
      [userId],
    ).catch(() =>
      // Channel preferences (migration 080) not applied yet.
      query<AccountRow>(`select id::text, platform, username, page_name, status from socialapp.social_accounts where user_id=$1 order by created_at limit ${MAX_ROWS}`, [userId]),
    );
  } catch {
    accounts = [];
  }
  try {
    youtube = await query<YoutubeRow>(
      `select id::text, title, status, display_name, disabled_at from socialapp.youtube_channels where user_id=$1 order by created_at limit ${MAX_ROWS}`,
      [userId],
    ).catch(() => query<YoutubeRow>(`select id::text, title, status from socialapp.youtube_channels where user_id=$1 order by created_at limit ${MAX_ROWS}`, [userId]));
  } catch {
    youtube = []; // table missing until the YouTube migration runs
  }
  try {
    counts = await query<CountRow>(
      `select t.platform, count(*)::int as n from socialapp.post_targets t
         join socialapp.scheduled_posts p on p.id = t.post_id
        where p.user_id=$1 and p.status='scheduled' group by t.platform`,
      [userId],
    );
  } catch {
    counts = [];
  }
  return buildChannels(accounts, youtube, counts);
}

/** The logged-in user's channel for a readable slug ("instagram-trailandtide"), or null. User-scoped. */
export async function findChannelBySlug(userId: string, slug: string): Promise<SidebarChannel | null> {
  const channels = await getSidebarChannels(userId);
  return channels.find((c) => c.slug === slug) ?? null;
}

/** The slug of one of the user's channels by its id (social_accounts uuid or "yt-" + uuid), or null. */
export async function channelSlugForId(userId: string, id: string): Promise<string | null> {
  const channels = await getSidebarChannels(userId);
  return channels.find((c) => c.id === id)?.slug ?? null;
}
