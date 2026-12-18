// Server only: daily token upkeep for the new networks (called from refreshExpiringTokens).
// TikTok / X / Bluesky access tokens live hours, so the publisher refreshes them on demand right
// before posting; this daily pass keeps the (rotating) refresh tokens alive and flags dead ones.
// Pinterest (30-day access) and LinkedIn (60-day access) are refreshed when they get close.
import { query as dbQuery } from "@/lib/db";
import { NETWORK_IDS, NetworkAuthError, type NetAccount, type NetworkId, type TokenSet } from "@/lib/networks/common";
import { NETWORKS } from "@/lib/networks/registry";
import { markAccountExpired as dbMarkExpired, refreshUnderLock as dbRefreshUnderLock } from "@/lib/networks/store";

/** Every network whose adapter can refresh (TikTok, X, Pinterest, Reddit, VK, Kick, Whop, ...). */
export const REFRESHABLE: NetworkId[] = NETWORK_IDS.filter((id) => Boolean(NETWORKS[id].refresh));

export type NetworkRefreshDeps = {
  query?: <T>(sql: string, params: unknown[]) => Promise<T[]>;
  refreshUnderLock?: (id: string, needs: (a: NetAccount) => boolean, refresh: (a: NetAccount) => Promise<TokenSet>) => Promise<NetAccount>;
  markAccountExpired?: (id: string) => Promise<void>;
  refreshFor?: (platform: NetworkId) => ((account: NetAccount) => Promise<TokenSet>) | undefined;
};

export type NetworkRefreshResult = { refreshed: number; failed: number; expired: number };

export async function refreshNetworkTokens(limit = 100, deps: NetworkRefreshDeps = {}): Promise<NetworkRefreshResult> {
  const query = deps.query ?? dbQuery;
  const refreshUnderLock = deps.refreshUnderLock ?? dbRefreshUnderLock;
  const markAccountExpired = deps.markAccountExpired ?? dbMarkExpired;
  const refreshFor = deps.refreshFor ?? ((p: NetworkId) => {
    const fn = NETWORKS[p]?.refresh;
    return fn ? (a: NetAccount) => fn(a) : undefined;
  });
  const out: NetworkRefreshResult = { refreshed: 0, failed: 0, expired: 0 };
  let rows: { id: string; platform: NetworkId; has_refresh: boolean; expired: boolean }[] = [];
  try {
    rows = await query(
      `select id, platform, (refresh_token_enc is not null) as has_refresh, (token_expires_at < now()) as expired from socialapp.social_accounts
       where platform = any($1::text[]) and status='active' and token_expires_at is not null
         and token_expires_at < now() + interval '5 days'
       order by token_expires_at limit $2`,
      [REFRESHABLE, limit],
    );
  } catch (err) {
    // Columns from migration 040 missing: nothing to refresh yet.
    console.error("refreshNetworkTokens: query failed", err instanceof Error ? err.message : err);
    return out;
  }
  for (const row of rows) {
    const refresh = refreshFor(row.platform);
    if (!refresh) continue;
    if (!row.has_refresh && row.platform !== "bluesky") {
      // No refresh token (e.g. LinkedIn apps without programmatic refresh): the member reconnects
      // once the access token has actually run out.
      if (row.expired) {
        await markAccountExpired(row.id).catch(() => undefined);
        out.expired += 1;
      }
      continue;
    }
    try {
      await refreshUnderLock(row.id, () => true, refresh);
      out.refreshed += 1;
    } catch (err) {
      if (err instanceof NetworkAuthError && err.tokenDead) {
        await markAccountExpired(row.id).catch(() => undefined);
        out.expired += 1;
      } else {
        console.error(`refreshNetworkTokens: ${row.platform} refresh failed for account`, row.id);
        out.failed += 1;
      }
    }
  }
  return out;
}
