// Server-only analytics queries + pure helpers (CSV export, growth series) for the analytics page and report.
import { isDbConfigured, query } from "@/lib/db";
import type { PostPerformanceRow } from "@/lib/analyticsCsv";

export const RANGE_OPTIONS = [7, 30, 90] as const;

/** A period as UTC instants: `from` inclusive, `to` exclusive. */
export type DateRange = { from: Date; to: Date };
/** Data functions take a day count ("last N days", as before) or an explicit range. */
export type RangeInput = number | DateRange;

const DAY_MS = 86_400_000;

/** A day count becomes [now - days, now); a range is passed through. */
export function resolveRange(input: RangeInput, now: Date = new Date()): DateRange {
  if (typeof input === "number") return { from: new Date(now.getTime() - input * DAY_MS), to: now };
  return input;
}

export type PeriodKey = "7" | "30" | "90" | "mtd" | "last_month";

export type Period = {
  key: PeriodKey;
  /** Short label for the period control, e.g. "30 days", "Month to date". */
  label: string;
  /** Phrase for copy, e.g. "last 30 days", "this month so far", "October 2026". */
  phrase: string;
  range: DateRange;
  /** Calendar days (UTC) covered, for daily series. */
  days: number;
  /** Last UTC day (YYYY-MM-DD) of the period, the end of daily series. */
  lastDay: string;
};

export const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: "7", label: "7 days" },
  { key: "30", label: "30 days" },
  { key: "90", label: "90 days" },
  { key: "mtd", label: "Month to date" },
  { key: "last_month", label: "Last month" },
];

/** Period picker value → period (UTC calendar months). Anything unknown falls back to 30 days. */
export function parsePeriod(value: string | null | undefined, now: Date = new Date()): Period {
  const today = now.toISOString().slice(0, 10);
  if (value === "mtd") {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { key: "mtd", label: "Month to date", phrase: "this month so far", range: { from, to: now }, days: now.getUTCDate(), lastDay: today };
  }
  if (value === "last_month") {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const days = Math.round((to.getTime() - from.getTime()) / DAY_MS);
    const name = from.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    return { key: "last_month", label: "Last month", phrase: name, range: { from, to }, days, lastDay: new Date(to.getTime() - DAY_MS).toISOString().slice(0, 10) };
  }
  const days = parseRangeDays(value);
  return { key: String(days) as PeriodKey, label: `${days} days`, phrase: `last ${days} days`, range: resolveRange(days, now), days, lastDay: today };
}

// Date-range picker value → days. Anything else falls back to 30.
export function parseRangeDays(value: string | null | undefined): number {
  if (value == null) return 30;
  const n = Number(value);
  if (Number.isInteger(n) && (RANGE_OPTIONS as readonly number[]).includes(n)) return n;
  return 30;
}

// Per-post metrics for the last `days` days or a {from,to} range, summed across every network the
// post was published to (post_targets.insights: Instagram's MediaInsights or the common shape in
// src/lib/networkInsights.ts). Optional filters: one connected account, one platform.
// Link clicks = tracked DM-rule links (since publishing) + the post's own caption short links (085).
// Tolerates missing columns/tables: returns [] on any query error.
const num = (key: string) => `case when jsonb_typeof(t.insights->'${key}') = 'number' then (t.insights->>'${key}')::numeric end`;
const metric = (key: string) => `sum(${num(key)})`;

export async function getPostPerformance(
  userId: string,
  period: RangeInput,
  accountId: string | null = null,
  platform: string | null = null,
): Promise<PostPerformanceRow[]> {
  if (!isDbConfigured()) return [];
  const { from, to } = resolveRange(period);
  const params = [userId, from, to, accountId, platform];
  const rpSql = (captionClicks: boolean) => `with rp as (
        select p.id, p.caption, p.dm_rule_id,
          max(t.published_at) as published_ts,
          array_agg(distinct t.platform) as platforms,
          -- One entry per published target, for the per-network breakdown under each post.
          jsonb_agg(jsonb_build_object(
            'platform', t.platform,
            'account', coalesce(nullif(a.username, ''), nullif(y.title, '')),
            'reach', ${num("reach")},
            'views', coalesce(${num("views")}, ${num("impressions")}),
            'likes', ${num("likes")},
            'comments', ${num("comments")},
            'saved', coalesce(${num("saved")}, ${num("saves")}),
            'shares', ${num("shares")}
          ) order by t.platform, t.published_at) as networks,
          ${metric("reach")}::bigint as reach,
          sum(coalesce(
            case when jsonb_typeof(t.insights->'views') = 'number' then (t.insights->>'views')::numeric end,
            case when jsonb_typeof(t.insights->'impressions') = 'number' then (t.insights->>'impressions')::numeric end
          ))::bigint as views,
          ${metric("likes")}::bigint as likes,
          ${metric("comments")}::bigint as comments,
          sum(coalesce(
            case when jsonb_typeof(t.insights->'saved') = 'number' then (t.insights->>'saved')::numeric end,
            case when jsonb_typeof(t.insights->'saves') = 'number' then (t.insights->>'saves')::numeric end
          ))::bigint as saved,
          ${metric("shares")}::bigint as shares,
          -- Likes + comments + saves on the targets that report reach (engagement rate = this / reach).
          sum(case when jsonb_typeof(t.insights->'reach') = 'number' then
            coalesce(case when jsonb_typeof(t.insights->'likes') = 'number' then (t.insights->>'likes')::numeric end, 0)
            + coalesce(case when jsonb_typeof(t.insights->'comments') = 'number' then (t.insights->>'comments')::numeric end, 0)
            + coalesce(case when jsonb_typeof(t.insights->'saved') = 'number' then (t.insights->>'saved')::numeric end, 0)
          end)::bigint as reach_engaged
        from socialapp.scheduled_posts p
        join socialapp.post_targets t on t.post_id = p.id
        left join socialapp.social_accounts a on a.id = t.social_account_id
        left join socialapp.youtube_channels y on y.id = t.youtube_channel_id
        where p.user_id = $1
          and t.status = 'published'
          and t.published_at >= $2 and t.published_at < $3
          and ($4::uuid is null or t.social_account_id = $4::uuid or t.youtube_channel_id = $4::uuid)
          and ($5::text is null or t.platform = $5::text)
        group by p.id
        )
        select rp.id, rp.caption,
          to_char(rp.published_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "publishedAt",
          rp.platforms,
          rp.networks,
          rp.reach::int as reach,
          rp.views::int as impressions,
          rp.likes::int as likes,
          rp.comments::int as comments,
          rp.saved::int as saved,
          rp.shares::int as shares,
          rp.reach_engaged::int as "reachEngagements",
          coalesce((select count(*)::int from socialapp.link_clicks c
            join socialapp.short_links s on s.code = c.code
            where s.user_id = $1 and s.rule_id = rp.dm_rule_id
              and c.clicked_at >= rp.published_ts), 0)${captionClicks ? `
          + coalesce((select count(*)::int from socialapp.link_clicks c
            join socialapp.short_links s on s.code = c.code
            where s.post_id = rp.id), 0)` : ""} as "linkClicks"
        from rp
        order by rp.published_ts desc
        limit 200`;
  try {
    return await query<PostPerformanceRow>(rpSql(true), params);
  } catch {
    // Before migration 085 (no short_links.post_id): the same numbers without caption link clicks.
    try {
      return await query<PostPerformanceRow>(rpSql(false), params);
    } catch {
      return [];
    }
  }
}

export type GrowthSnapshotRow = { day: string; account: string; followers: number };

// Latest follower snapshot per account per day (UTC) in the last `days` days (today included)
// or the UTC days of a {from,to} range, optionally for one account.
export async function getGrowthSnapshots(userId: string, period: RangeInput, accountId: string | null = null): Promise<GrowthSnapshotRow[]> {
  if (!isDbConfigured()) return [];
  const { firstDay, lastDay } = growthDays(period);
  try {
    return await query<GrowthSnapshotRow>(
      `select to_char((taken_at at time zone 'UTC')::date, 'YYYY-MM-DD') as day,
        account_id::text as account,
        max(followers)::int as followers
       from socialapp.account_snapshots
       where user_id = $1
         and (taken_at at time zone 'UTC')::date between $2::date and $3::date
         and ($4::uuid is null or account_id = $4::uuid)
       group by 1, 2
       order by 1, 2`,
      [userId, firstDay, lastDay, accountId]
    );
  } catch {
    return [];
  }
}

/** First and last UTC day (YYYY-MM-DD) of a period: N days ending today, or the days a range touches. */
export function growthDays(period: RangeInput, now: Date = new Date()): { firstDay: string; lastDay: string } {
  if (typeof period === "number") {
    const lastDay = now.toISOString().slice(0, 10);
    const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (Math.max(1, period) - 1) * DAY_MS).toISOString().slice(0, 10);
    return { firstDay, lastDay };
  }
  return {
    firstDay: period.from.toISOString().slice(0, 10),
    lastDay: new Date(Math.max(period.from.getTime(), period.to.getTime() - 1)).toISOString().slice(0, 10),
  };
}

export type GrowthDay = { day: string; followers: number };

// Pure: forward-fill each account's latest snapshot and sum across accounts, one row per day.
// `rows` must be sorted by day asc within each account (the query guarantees this).
export function buildGrowthSeries(today: string, days: number, rows: GrowthSnapshotRow[]): GrowthDay[] {
  const base = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];
  const dayList: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    dayList.push(new Date(base.getTime() - i * 86400000).toISOString().slice(0, 10));
  }
  const byAccount = new Map<string, GrowthSnapshotRow[]>();
  for (const row of rows) {
    const list = byAccount.get(row.account) ?? [];
    list.push(row);
    byAccount.set(row.account, list);
  }
  return dayList.map((day) => {
    let total = 0;
    for (const list of byAccount.values()) {
      let latest: number | null = null;
      for (const row of list) {
        if (row.day <= day) latest = row.followers;
        else break;
      }
      if (latest != null) total += latest;
    }
    return { day, followers: total };
  });
}

// CSV helpers + the row type live in the client-safe analyticsCsv.ts; re-exported here for server callers.
export { NETWORK_CSV_HEADERS, PERFORMANCE_CSV_HEADERS, networkCsvRows, performanceCsvRows, toCsv } from "@/lib/analyticsCsv";
export type { PostNetworkRow, PostPerformanceRow } from "@/lib/analyticsCsv";

export type InsightsChannel = { id: string; platform: string; username: string | null };

/**
 * Channels for the Insights filter: connected accounts plus YouTube channels (their own table), and
 * the platforms the workspace has published to. Returns empty lists on any query error.
 */
export async function getInsightsFilters(userId: string): Promise<{ channels: InsightsChannel[]; platforms: string[] }> {
  if (!isDbConfigured()) return { channels: [], platforms: [] };
  try {
    const [accounts, youtube, platforms] = await Promise.all([
      query<InsightsChannel>(
        "select id::text, platform, username from socialapp.social_accounts where user_id=$1 and status in ('active','expired') order by platform, created_at",
        [userId],
      ),
      query<InsightsChannel>(
        "select id::text, 'youtube' as platform, nullif(title, '') as username from socialapp.youtube_channels where user_id=$1 and status='active' order by created_at",
        [userId],
      ).catch(() => []),
      query<{ platform: string }>(
        `select distinct t.platform from socialapp.post_targets t join socialapp.scheduled_posts p on p.id = t.post_id
         where p.user_id=$1 and t.status='published' order by 1`,
        [userId],
      ),
    ]);
    return { channels: [...accounts, ...youtube], platforms: platforms.map((r) => r.platform) };
  } catch {
    return { channels: [], platforms: [] };
  }
}

/** Sum of one metric over rows; null when no row reports it (unknown, not zero). */
export function sumMetric(rows: PostPerformanceRow[], key: "reach" | "impressions" | "likes" | "comments" | "saved" | "shares"): number | null {
  return rows.some((r) => r[key] != null) ? rows.reduce((acc, r) => acc + (r[key] ?? 0), 0) : null;
}
