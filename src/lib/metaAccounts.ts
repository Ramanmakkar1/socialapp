// Server only: stores Instagram accounts connected through Facebook Login for Business,
// and the short-lived "choose an account" hand-off when the user has more than one.
import { claimAccount, finishMove, isTakenByOther } from "@/lib/accountMove";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { query } from "@/lib/db";
import {
  MetaApiError,
  missingAutoDmScopes,
  missingWebhookScopes,
  subscribeInstagramAccount,
  subscribePage,
  webhookErrorText,
  type MetaPageWithInstagram,
  type WebhookError,
} from "@/lib/metaLogin";

/** Cookie holding the encrypted long-lived user token while the user picks an account. */
export const PICK_COOKIE = "ig_pick";
export const PICK_MAX_AGE_S = 15 * 60;

type PickPayload = { u: string; t: string; s: string[]; m: string | null; e: number };

export function encodePick(userId: string, userToken: string, scopes: string[], metaUserId: string | null, now = Date.now()): string {
  const payload: PickPayload = { u: userId, t: userToken, s: scopes, m: metaUserId, e: now + PICK_MAX_AGE_S * 1000 };
  return encryptToken(JSON.stringify(payload));
}

/** The pick hand-off for this user, or null when missing, expired, tampered or for another user. */
export function decodePick(raw: string | undefined, userId: string, now = Date.now()): { userToken: string; scopes: string[]; metaUserId: string | null } | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(decryptToken(raw)) as PickPayload;
    if (p.u !== userId || typeof p.t !== "string" || !Array.isArray(p.s) || typeof p.e !== "number" || p.e < now) return null;
    return { userToken: p.t, scopes: p.s.filter((x) => typeof x === "string"), metaUserId: typeof p.m === "string" ? p.m : null };
  } catch {
    return null;
  }
}

/** Where the callbacks send the user when the Instagram account belongs to another Poskoo user
 * (ConnectChannelDialog shows "This Instagram account is already connected to another Poskoo account."). */
export const INSTAGRAM_TAKEN_PATH = "/app/publish?net=instagram&connect_error=taken";

/** The same with who has it (masked) and which Meta sign-in was used, so "Connect it here" repeats that one. */
export function instagramTakenPath(hint: string | null, via: "instagram" | "facebook"): string {
  return `${INSTAGRAM_TAKEN_PATH}&via=${via}${hint ? `&by=${encodeURIComponent(hint)}` : ""}`;
}

/** True when another Poskoo account uses this Instagram account and the person has not chosen to move it here. */
export async function isInstagramTakenByOther(userId: string, igUserId: string, move = false): Promise<boolean> {
  return isTakenByOther(userId, "instagram", igUserId, move);
}

/**
 * Saves (or re-connects) an account connected through Instagram Login (instagram.com OAuth).
 * In use by another Poskoo account: "taken", unless `move` (src/lib/accountMove.ts; the upsert's WHERE
 * also guards the race between the ownership check and the write). Then switches on comment and DM
 * webhooks: "no_webhooks" = saved and fine for publishing, but that step failed.
 */
export async function saveInstagramLoginAccount(
  userId: string,
  input: { igUserId: string; username: string | null; accessToken: string; expiresIn: number | string; scopes: string[]; appUserId: string | null },
  move = false,
): Promise<"ok" | "no_webhooks" | "taken"> {
  const claim = await claimAccount(userId, "instagram", input.igUserId, move);
  if (claim === "taken") return "taken";
  const saved = await query<{ id: string }>(
    `insert into socialapp.social_accounts (user_id, platform, external_id, username, access_token_enc, token_expires_at, scopes, status)
     values ($1,'instagram',$2,$3,$4, now() + ($5 || ' seconds')::interval, $6, 'active')
     on conflict (platform, external_id) do update set username=excluded.username, access_token_enc=excluded.access_token_enc, token_expires_at=excluded.token_expires_at, scopes=excluded.scopes, status='active', auth_type='instagram_login', page_id=null, page_name=null, updated_at=now()
     where social_accounts.user_id = excluded.user_id
     returning id`,
    [userId, input.igUserId, input.username, encryptToken(input.accessToken), String(input.expiresIn), input.scopes],
  );
  if (saved.length === 0) return "taken";
  await finishMove(claim.moved, saved[0].id, "Instagram");
  // App-scoped id = the user_id Meta sends in deauthorize/data-deletion signed_requests (migration 012).
  if (input.appUserId) {
    await query("update socialapp.social_accounts set app_user_id=$3 where platform='instagram' and external_id=$1 and user_id=$2", [
      input.igUserId,
      userId,
      input.appUserId,
    ]).catch(() => undefined);
  }
  try {
    await subscribeInstagramAccount(input.igUserId, input.accessToken);
  } catch {
    console.error("subscribeInstagramAccount failed for account", saved[0].id);
    await recordWebhookError(saved[0].id, "ig_subscribe_failed").catch(() => undefined);
    return "no_webhooks";
  }
  await recordWebhookError(saved[0].id, null).catch(() => undefined);
  return "ok";
}

/**
 * Daily token job: switches webhooks on for Instagram Login accounts connected before
 * saveInstagramLoginAccount did it. Only a refusal by Meta is recorded; a timeout or 5xx says nothing
 * about an account that may already be subscribed. Never throws.
 */
export async function resubscribeInstagramAccount(accountId: string, igUserId: string, token: string): Promise<void> {
  try {
    await subscribeInstagramAccount(igUserId, token);
    await recordWebhookError(accountId, null);
  } catch (err) {
    console.error("resubscribeInstagramAccount failed for account", accountId);
    if (err instanceof MetaApiError && err.status < 500) await recordWebhookError(accountId, "ig_subscribe_failed").catch(() => undefined);
  }
}

/**
 * Saves (or re-connects) one Instagram professional account with its Page token (encrypted),
 * then installs the app on the Page so comment and DM webhooks arrive. subscribed is false when the
 * webhook subscription failed or the comment / message permissions were not granted (the account still
 * works for publishing; the caller can warn).
 * Returns { taken: true } (and writes nothing) when another Poskoo account uses it and `move` is off.
 */
export async function saveFacebookLoginAccount(
  userId: string,
  page: MetaPageWithInstagram,
  scopes: string[],
  metaUserId: string | null,
  move = false,
): Promise<{ taken: true } | { taken?: false; subscribed: boolean }> {
  const claim = await claimAccount(userId, "instagram", page.igUserId, move);
  if (claim === "taken") return { taken: true };
  const saved = await query<{ id: string }>(
    `insert into socialapp.social_accounts (user_id, platform, external_id, username, access_token_enc, token_expires_at, scopes, status, auth_type, page_id, page_name)
     values ($1,'instagram',$2,$3,$4, null, $5, 'active', 'facebook_login', $6, $7)
     on conflict (platform, external_id) do update set username=excluded.username, access_token_enc=excluded.access_token_enc, token_expires_at=null, scopes=excluded.scopes, status='active', auth_type='facebook_login', page_id=excluded.page_id, page_name=excluded.page_name, updated_at=now()
     where social_accounts.user_id = excluded.user_id
     returning id`,
    [userId, page.igUserId, page.igUsername || null, encryptToken(page.pageToken), scopes, page.pageId, page.pageName],
  );
  if (saved.length === 0) return { taken: true };
  await finishMove(claim.moved, saved[0].id, "Instagram");
  if (metaUserId) {
    // App-scoped Facebook user id = the user_id in deauthorize / data-deletion signed_requests (migration 012).
    await query("update socialapp.social_accounts set app_user_id=$3 where platform='instagram' and external_id=$1 and user_id=$2", [
      page.igUserId,
      userId,
      metaUserId,
    ]).catch(() => undefined);
  }
  let error: WebhookError | null = null;
  try {
    await subscribePage(page.pageId, page.pageToken);
  } catch {
    console.error("subscribePage failed for page", page.pageId);
    error = missingWebhookScopes(scopes).length > 0 ? "missing_permission" : "subscribe_failed";
  }
  // Without comment and message access Auto-DM can't work, whatever the Page subscription said.
  if (missingAutoDmScopes(scopes).length > 0) error = "auto_dm_unavailable";
  // Remembered on the account so Settings keeps showing why auto-DMs can't run (not only a one-time banner).
  await recordWebhookError(saved[0].id, error).catch(() => undefined);
  return { subscribed: error === null };
}

/** Saves (or clears, with null) the webhook error in social_accounts.meta. */
export async function recordWebhookError(accountId: string, error: WebhookError | null): Promise<void> {
  if (error) {
    await query(
      "update socialapp.social_accounts set meta = meta || jsonb_build_object('webhook_error', $2::text, 'webhook_error_at', now()) where id=$1",
      [accountId, error],
    );
  } else {
    await query("update socialapp.social_accounts set meta = meta - 'webhook_error' - 'webhook_error_at' where id=$1 and meta ? 'webhook_error'", [accountId]);
  }
}

/** Connected Instagram accounts whose Auto-DM and inbox can't work, with the reason (Auto-DM and Inbox pages). */
export async function webhookNotices(userId: string): Promise<{ id: string; username: string | null; text: string }[]> {
  const rows = await query<{ id: string; username: string | null; meta: unknown }>(
    "select id, username, meta from socialapp.social_accounts where user_id=$1 and platform='instagram' and status='active' and meta ? 'webhook_error' order by created_at",
    [userId],
  );
  return rows.flatMap((r) => {
    const text = webhookErrorText(r.meta);
    return text ? [{ id: r.id, username: r.username, text }] : [];
  });
}
