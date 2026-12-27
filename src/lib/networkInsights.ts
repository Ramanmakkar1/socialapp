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
// Dispatcher: refresh post stats for every network whose adapter has `insights` (registry.ts),
// plus Facebook Pages and Threads (not in the registry: their stats functions take a token) and
// YouTube (its own table and token flow, refreshYouTubeInsights below).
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

type TokenStats = (token: string, id: string, fetchImpl?: Fetch) => Promise<Record<string, number> | null>;

/** Facebook Page and Threads stats as adapter-shaped functions (absent when the module has none). */
async function metaInsights(): Promise<Record<string, InsightsFn>> {
  const out: Record<string, InsightsFn> = {};
  const fb = ((await import("@/lib/facebookPublish")) as { fetchFacebookPostInsights?: (id: string, token: string, f?: Fetch) => Promise<Record<string, number> | null> }).fetchFacebookPostInsights;
  if (fb) out.facebook = (account, id, f) => fb(id, account.accessToken, f);
  const th = ((await import("@/lib/threadsPublish")) as { fetchThreadsInsights?: TokenStats }).fetchThreadsInsights;
  if (th) out.threads = (account, id, f) => th(account.accessToken, id, f);
  return out;
}

function inBackoff(platform: string, now: number): boolean {
  const b = backoffUntil.get(platform);
  return !!b && b.until > now;
}

function startBackoff(platform: string, now: number): void {
  const step = (backoffUntil.get(platform)?.step ?? 0) + 1;
  backoffUntil.set(platform, { until: now + Math.min(BACKOFF_BASE_MS * 2 ** (step - 1), BACKOFF_MAX_MS), step });
}

/**
 * Fetch stats for published targets from the last 30 days (once per 6-hourly run: the limit is 5.5 h,
 * so a run that starts a few seconds early does not skip a post until the next one).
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
    const meta = await metaInsights();
    insightsFor ??= (p) => table[p]?.insights ?? meta[p];
    platforms ??= [...Object.keys(table), ...Object.keys(meta)];
  }
  const loadAccount = deps.loadAccount ?? (await import("@/lib/networks/store")).loadAccountById;
  let ensureFresh = deps.ensureFresh;
  if (!ensureFresh) {
    // Facebook / Threads tokens are kept fresh by the refresh-tokens job; only registry networks refresh here.
    const [{ ensureFreshAccount }, { NETWORKS }] = await Promise.all([import("@/lib/networks/publish"), import("@/lib/networks/registry")]);
    ensureFresh = (a) => (a.platform in NETWORKS ? ensureFreshAccount(a) : Promise.resolve(a));
  }

  const result: RefreshNetworkInsightsResult = { updated: 0, failed: 0, backedOff: [] };
  const active = platforms.filter((p) => {
    if (p === "instagram" || !insightsFor!(p)) return false;
    if (inBackoff(p, now())) {
      result.backedOff.push(p);
      return false;
    }
    return true;
  });
  if (active.length === 0) return result;

  const rows = await q<DueTarget>(
    // external_post_id may hold the post URL; reply_ref.id (migration 070) is the network's own id.
    `select t.id, t.platform, coalesce(t.reply_ref->>'id', t.external_post_id) as external_post_id, t.social_account_id::text as social_account_id
     from socialapp.post_targets t
     join socialapp.social_accounts a on a.id = t.social_account_id
     where t.platform = any($1::text[])
       and t.status = 'published'
       and t.published_at > now() - interval '30 days'
       and t.external_post_id is not null
       and a.status = 'active'
       -- Personal LinkedIn posts and Threads need a read permission most connections do not have: asking is always refused.
       and (t.platform <> 'threads' or 'threads_manage_insights' = any(a.scopes))
       and (t.platform <> 'linkedin' or a.scopes && array['r_member_social', 'r_organization_social']::text[])
       and (t.insights_at is null or t.insights_at < now() - interval '330 minutes')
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
        startBackoff(row.platform, now());
        result.backedOff.push(row.platform);
      } else {
        // Permission / auth / bad id: wait the normal 6 h before asking about this post again.
        await touch(row.id).catch(() => undefined);
      }
      // Adapters strip tokens from their messages.
      console.error(`refreshNetworkInsights: ${row.platform} target ${row.id} failed (status ${errStatus(err) ?? "n/a"}): ${err instanceof Error ? err.message.slice(0, 300) : "unknown error"}`);
    }
  }
  return result;
}

export type RefreshYouTubeInsightsDeps = {
  query?: <T>(sql: string, params: unknown[]) => Promise<T[]>;
  /** Stats for one video with an access token (default: fetchYouTubeVideoStats in youtubeAuth.ts). */
  stats?: TokenStats;
  /** Encrypted refresh token → access token (default: decryptToken + refreshYouTubeToken). */
  accessTokenFor?: (refreshTokenEnc: string) => Promise<string>;
  fetchImpl?: Fetch;
  now?: () => number;
};

/**
 * YouTube video stats (views, likes, comments) for published targets from the last 30 days. YouTube
 * channels live in youtube_channels with a refresh token, so they get their own pass. Same rules as
 * the dispatcher: one read per 6-hourly run per video, back-off on 429 / 5xx, one failure never stops the rest.
 */
export async function refreshYouTubeInsights(limit = 50, deps: RefreshYouTubeInsightsDeps = {}): Promise<RefreshNetworkInsightsResult> {
  const now = deps.now ?? Date.now;
  const result: RefreshNetworkInsightsResult = { updated: 0, failed: 0, backedOff: [] };
  if (inBackoff("youtube", now())) return { ...result, backedOff: ["youtube"] };
  const yt = (await import("@/lib/youtubeAuth")) as { fetchYouTubeVideoStats?: TokenStats; refreshYouTubeToken: (refreshToken: string) => Promise<string> };
  const stats = deps.stats ?? yt.fetchYouTubeVideoStats;
  if (!stats) return result;
  const q = deps.query ?? (await import("@/lib/db")).query;
  const accessTokenFor = deps.accessTokenFor ?? (async (enc: string) => yt.refreshYouTubeToken((await import("@/lib/crypto")).decryptToken(enc)));

  const rows = await q<{ id: string; external_post_id: string; channel: string; refresh_token_enc: string }>(
    `select t.id, t.external_post_id, y.id::text as channel, y.refresh_token_enc
     from socialapp.post_targets t
     join socialapp.youtube_channels y on y.id = t.youtube_channel_id
     where t.platform = 'youtube'
       and t.status = 'published'
       and t.published_at > now() - interval '30 days'
       and t.external_post_id is not null
       and y.status = 'active'
       and (t.insights_at is null or t.insights_at < now() - interval '330 minutes')
     order by t.insights_at nulls first, t.published_at desc
     limit $1`,
    [limit],
  );
  const touch = (id: string) => q(`update socialapp.post_targets set insights_at=now() where id=$1`, [id]);
  const tokens = new Map<string, string | null>();
  for (const row of rows) {
    try {
      if (!tokens.has(row.channel)) {
        tokens.set(row.channel, null); // a failed token refresh is not retried this run
        tokens.set(row.channel, await accessTokenFor(row.refresh_token_enc));
      }
      const token = tokens.get(row.channel);
      const raw = token ? await stats(token, row.external_post_id, deps.fetchImpl) : null;
      if (raw == null) {
        await touch(row.id);
        continue;
      }
      await q(`update socialapp.post_targets set insights=$2::jsonb, insights_at=now() where id=$1`, [row.id, JSON.stringify(normalizeInsights(raw))]);
      result.updated += 1;
      backoffUntil.delete("youtube");
    } catch (err) {
      result.failed += 1;
      console.error(`refreshYouTubeInsights: target ${row.id} failed (status ${errStatus(err) ?? "n/a"})`);
      if (isTransientInsightsError(err)) {
        startBackoff("youtube", now());
        result.backedOff.push("youtube");
        break;
      }
      await touch(row.id).catch(() => undefined);
    }
  }
  return result;
}
