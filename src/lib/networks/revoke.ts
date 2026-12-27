// Server only: when a channel is disconnected or deleted, also withdraw Poskoo's access at the network, so
// connecting again asks for permission. Best effort: a failure never blocks the disconnect.
// Docs: developers.tiktok.com/docs/en/oauth-revoke-a-user-access-token,
// docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token
import { decryptToken } from "@/lib/crypto";
import { query } from "@/lib/db";
import type { Fetch } from "@/lib/networks/common";
import { TIKTOK_API, isTikTokConfigured, tiktokConfig } from "@/lib/networks/tiktok";
import { isXConfigured, xConfig } from "@/lib/networks/x";

function revokeRequest(platform: string, token: string): { url: string; headers?: Record<string, string>; body: Record<string, string> } | null {
  if (platform === "tiktok" && isTikTokConfigured()) {
    const c = tiktokConfig();
    return { url: `${TIKTOK_API}/v2/oauth/revoke/`, body: { client_key: c.clientKey, client_secret: c.clientSecret, token } };
  }
  if (platform === "x" && isXConfigured()) {
    const c = xConfig();
    const basic = Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.clientSecret)}`).toString("base64");
    return { url: "https://api.x.com/2/oauth2/revoke", headers: { Authorization: `Basic ${basic}` }, body: { token } };
  }
  return null;
}

/** Call before the stored tokens are wiped. */
export async function revokeNetworkAccess(accountId: string, fetchImpl: Fetch = fetch): Promise<void> {
  try {
    const [row] = await query<{ platform: string; access_token_enc: string | null }>(
      "select platform, access_token_enc from socialapp.social_accounts where id=$1 and platform in ('tiktok','x')",
      [accountId],
    );
    if (!row?.access_token_enc) return;
    const req = revokeRequest(row.platform, decryptToken(row.access_token_enc));
    if (!req) return;
    const res = await fetchImpl(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", ...req.headers },
      body: new URLSearchParams(req.body).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) console.warn(`revokeNetworkAccess: ${row.platform} answered ${res.status} for account ${accountId}`);
  } catch (err) {
    console.warn("revokeNetworkAccess failed for account", accountId, err instanceof Error ? err.name : "unknown error");
  }
}
