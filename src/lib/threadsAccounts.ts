import { claimAccount, finishMove } from "@/lib/accountMove";
import { encryptToken } from "@/lib/crypto";
import { query } from "@/lib/db";

/** Threads long-lived tokens last 60 days. */
const DEFAULT_LIFETIME_SECONDS = 5184000;

/**
 * Saves (or re-connects) one Threads account with its long-lived token (encrypted). False when nothing
 * was saved because another Poskoo account uses it (and `move` is off).
 */
export async function saveThreadsAccount(
  userId: string,
  input: { externalId: string; username: string | null; accessToken: string; expiresIn: number; scopes: string[] },
  move = false,
): Promise<boolean> {
  const claim = await claimAccount(userId, "threads", input.externalId, move);
  if (claim === "taken") return false;
  const saved = await query<{ id: string }>(
    `insert into socialapp.social_accounts (user_id, platform, external_id, username, access_token_enc, token_expires_at, scopes, status)
     values ($1,'threads',$2,$3,$4, now() + ($5 || ' seconds')::interval, $6, 'active')
     on conflict (platform, external_id) do update set user_id=excluded.user_id, username=excluded.username, access_token_enc=excluded.access_token_enc, token_expires_at=excluded.token_expires_at, scopes=excluded.scopes, status='active', updated_at=now()
     where social_accounts.user_id = excluded.user_id
     returning id`,
    // No expires_in in Meta's answer: an expiry of now() would make the daily token job mark the account expired.
    [userId, input.externalId, input.username, encryptToken(input.accessToken), String(input.expiresIn || DEFAULT_LIFETIME_SECONDS), input.scopes],
  );
  if (!saved[0]) return false;
  await finishMove(claim.moved, saved[0].id, "Threads");
  return true;
}
