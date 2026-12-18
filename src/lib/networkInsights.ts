// Common per-post analytics shape shared by every network (WP5 owns it).
// Adapters return this from `NetworkAdapter.insights(account, externalId, fetchImpl)`;
// the refresh job stores it in post_targets.insights (jsonb). Leave a metric out when the
// network does not report it: absent means "unknown", 0 means "really zero".

export const INSIGHT_METRICS = ["impressions", "views", "likes", "comments", "shares", "saves", "clicks"] as const;
export type InsightMetric = (typeof INSIGHT_METRICS)[number];

export type NetworkInsights = Partial<Record<InsightMetric, number>>;

/** Keep only known metrics with finite, non-negative numeric values (numeric strings accepted). */
export function normalizeInsights(raw: unknown): NetworkInsights {
  const out: NetworkInsights = {};
  if (!raw || typeof raw !== "object") return out;
  const src = raw as Record<string, unknown>;
  for (const key of INSIGHT_METRICS) {
    const v = src[key];
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (Number.isFinite(n) && n >= 0) out[key] = Math.round(n);
  }
  return out;
}
