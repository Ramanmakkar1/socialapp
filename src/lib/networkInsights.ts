// Common per-post analytics shape shared by every network (WP5 owns it).
// Adapters return this from `NetworkAdapter.insights(account, externalId, fetchImpl)`;
// the refresh job stores it in post_targets.insights (jsonb). Leave a metric out when the
// network does not report it: absent means "unknown", 0 means "really zero".

import type { Fetch, NetAccount } from "@/lib/networks/common";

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

// ---------------------------------------------------------------------------------------------
// Dispatcher: refresh post stats for every network whose adapter has `insights` (registry.ts).
// Instagram keeps its own loop (refreshRecentInsights in src/lib/insights.ts). Server only; the
// registry / db / store are imported lazily so adapters can import this file without a cycle.

export type InsightsFn = (account: NetAccount, externalId: string, fetchImpl?: Fetch) => Promise<Record<string, number> | null>;

type DueTarget = { id: string; platform: string; external_post_id: string; social_account_id: string };

export type RefreshNetworkInsightsDeps = {
  query?: <T>(sql: string, params: unknown[]) => Promise<T[]>;
  /** The adapter's insights function, or undefined when the network has none. */
  insightsFor?: (platform: string) => InsightsFn | undefined;
  /** Platforms to consider (default: every registry network except Instagram). */
  platforms?: string[];
  loadAccount?: (accountId: string) => Promise<NetAccount | null>;
  ensureFresh?: (account: NetAccount) => Promise<NetAccount>;
  fetchImpl?: Fetch;
  now?: () => number;
};

export type RefreshNetworkInsightsResult = { updated: number; failed: number; backedOff: string[] };

/** Per-network cool-down after a rate limit / outage, so one bad network is not hammered every run. */
const backoffUntil = new Map<string, { until: number; step: number }>();
const BACKOFF_BASE_MS = 15 * 60_000;
const BACKOFF_MAX_MS = 6 * 60 * 60_000;

export function resetInsightsBackoff(): void {
  backoffUntil.clear();
}

function errStatus(err: unknown): number | null {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : null;
}

/** 429, 5xx and "no response" are the network's problem: back off the whole network. */
export function isTransientInsightsError(err: unknown): boolean {
  const s = errStatus(err);
  return s === 429 || s === 0 || (s != null && s >= 500);
}

/**
 * Fetch stats for published targets from the last 30 days (at most every 6 hours per target).
 * One failing target or network never stops the others.
 */
export async function refreshNetworkInsights(limit = 100, deps: RefreshNetworkInsightsDeps = {}): Promise<RefreshNetworkInsightsResult> {
  const now = deps.now ?? Date.now;
  const q = deps.query ?? (await import("@/lib/db")).query;
  let insightsFor = deps.insightsFor;
  let platforms = deps.platforms;
  if (!insightsFor || !platforms) {
    const { NETWORKS } = await import("@/lib/networks/registry");
    const table = NETWORKS as Record<string, { insights?: InsightsFn }>;
    insightsFor ??= (p) => table[p]?.insights;
    platforms ??= Object.keys(table);
  }
  const loadAccount = deps.loadAccount ?? (await import("@/lib/networks/store")).loadAccountById;
  const ensureFresh = deps.ensureFresh ?? (await import("@/lib/networks/publish")).ensureFreshAccount;

  const result: RefreshNetworkInsightsResult = { updated: 0, failed: 0, backedOff: [] };
  const active = platforms.filter((p) => {
    if (p === "instagram" || !insightsFor!(p)) return false;
    const b = backoffUntil.get(p);
    if (b && b.until > now()) {
      result.backedOff.push(p);
      return false;
    }
    return true;
  });
  if (active.length === 0) return result;

  const rows = await q<DueTarget>(
    `select t.id, t.platform, t.external_post_id, t.social_account_id::text as social_account_id
     from socialapp.post_targets t
     join socialapp.social_accounts a on a.id = t.social_account_id
     where t.platform = any($1::text[])
       and t.status = 'published'
       and t.published_at > now() - interval '30 days'
       and t.external_post_id is not null
       and a.status = 'active'
       and (t.insights_at is null or t.insights_at < now() - interval '6 hours')
     order by t.insights_at nulls first, t.published_at desc
     limit $2`,
    [active, limit],
  );

  const stopped = new Set<string>();
  const accounts = new Map<string, NetAccount | null>();
  const touch = (id: string) => q(`update socialapp.post_targets set insights_at=now() where id=$1`, [id]);

  for (const row of rows) {
    if (stopped.has(row.platform)) continue;
    const fn = insightsFor!(row.platform);
    if (!fn) continue;
    try {
      if (!accounts.has(row.social_account_id)) {
        accounts.set(row.social_account_id, null); // a failed load / refresh is not retried this run
        const loaded = await loadAccount(row.social_account_id);
        if (loaded) accounts.set(row.social_account_id, await ensureFresh(loaded));
      }
      const account = accounts.get(row.social_account_id);
      if (!account) {
        await touch(row.id);
        continue;
      }
      const raw = await fn(account, row.external_post_id, deps.fetchImpl);
      if (raw == null) {
        await touch(row.id); // nothing to report (post deleted, stats not offered): try again in 6 h
        continue;
      }
      await q(`update socialapp.post_targets set insights=$2::jsonb, insights_at=now() where id=$1`, [row.id, JSON.stringify(normalizeInsights(raw))]);
      result.updated += 1;
      backoffUntil.delete(row.platform);
    } catch (err) {
      result.failed += 1;
      if (isTransientInsightsError(err)) {
        stopped.add(row.platform);
        const step = (backoffUntil.get(row.platform)?.step ?? 0) + 1;
        backoffUntil.set(row.platform, { until: now() + Math.min(BACKOFF_BASE_MS * 2 ** (step - 1), BACKOFF_MAX_MS), step });
        result.backedOff.push(row.platform);
      } else {
        // Permission / auth / bad id: wait the normal 6 h before asking about this post again.
        await touch(row.id).catch(() => undefined);
      }
      console.error(`refreshNetworkInsights: ${row.platform} target ${row.id} failed (status ${errStatus(err) ?? "n/a"})`);
    }
  }
  return result;
}
