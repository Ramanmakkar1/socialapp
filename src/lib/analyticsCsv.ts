// Client-safe analytics helpers (types + CSV export). No database imports here, so client components can use it.
import { PLATFORMS } from "@/lib/platforms";

/** Display name for a post_targets.platform id ("linkedin" → "LinkedIn"); unknown ids are capitalised. */
export function platformName(id: string): string {
  const known = (PLATFORMS as Record<string, { label: string } | undefined>)[id];
  return known?.label ?? id.charAt(0).toUpperCase() + id.slice(1);
}

/** One published target of a post (one network / account). */
export type PostNetworkRow = {
  platform: string;
  /** Handle or channel title; null when the account was removed. */
  account: string | null;
  reach: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  saved: number | null;
  shares: number | null;
};

export type PostPerformanceRow = {
  id: string;
  caption: string;
  publishedAt: string | null;
  platforms: string[];
  reach: number | null;
  impressions: number | null;
  likes: number | null;
  comments: number | null;
  saved: number | null;
  /** Shares / reposts / boosts across networks (absent in rows from older callers). */
  shares?: number | null;
  /** Likes + comments + saves on the targets that report reach (Instagram): the engagement-rate numerator. */
  reachEngagements?: number | null;
  linkClicks: number;
  /** The post's Auto-DM and the part of linkClicks that came from it (posts can share one Auto-DM). */
  ruleId?: string | null;
  ruleClicks?: number;
  /** Per-network numbers behind the totals (absent in rows from older callers). */
  networks?: PostNetworkRow[] | null;
};

export const PERFORMANCE_CSV_HEADERS = [
  "Post",
  "Published (UTC)",
  "Platforms",
  "Reach",
  "Views",
  "Likes",
  "Comments",
  "Saves",
  "Shares",
  "Link clicks",
];

export function performanceCsvRows(rows: PostPerformanceRow[]): (string | number | null)[][] {
  return rows.map((r) => [
    r.caption,
    r.publishedAt ?? "",
    r.platforms.map(platformName).join(", "),
    r.reach,
    r.impressions,
    r.likes,
    r.comments,
    r.saved,
    r.shares ?? null,
    r.linkClicks,
  ]);
}

export const NETWORK_CSV_HEADERS = ["Post", "Published (UTC)", "Platform", "Account", "Reach", "Views", "Likes", "Comments", "Saves", "Shares"];

/** One CSV line per post and network. Link clicks are per post, so they stay in the per-post export. */
export function networkCsvRows(rows: PostPerformanceRow[]): (string | number | null)[][] {
  return rows.flatMap((r) =>
    (r.networks ?? []).map((n) => [r.caption, r.publishedAt ?? "", platformName(n.platform), n.account ?? "", n.reach, n.views, n.likes, n.comments, n.saved, n.shares]),
  );
}

// RFC 4180 CSV: quotes fields containing commas/quotes/newlines, CRLF line endings. Text that a
// spreadsheet would run as a formula (starts with = + - @) gets a leading apostrophe.
export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const esc = (v: string | number | null): string => {
    if (v == null) return "";
    const s = typeof v === "string" && /^[\s\u0000-\u001F]*[=+\-@]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(",")];
  for (const row of rows) lines.push(row.map(esc).join(","));
  return lines.join("\r\n");
}
