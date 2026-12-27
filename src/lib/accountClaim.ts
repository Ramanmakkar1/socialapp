// Someone can sign up with an address they do not own. When the real owner later proves it (Google sign-in or
// a password reset), whatever the stranger set up must stop working, not only their password and sessions.

const CLAIMED_REASON = "Paused because the owner of this email address took over the account. Switch it on again if it is yours.";

/**
 * CTEs that shut the ways into an account left open by whoever created it: API keys, team members and open
 * invites, outgoing webhooks, Auto Post feeds and the payout (UPI) details. `source` is an earlier CTE with
 * the claimed user's id; it is empty when nothing was claimed, and then these change nothing. One statement,
 * so an account is never half claimed.
 */
export function revokeStrangerAccessCtes(source: string): string {
  const uid = `(select id from ${source})`;
  return `
     claim_sessions as (delete from socialapp.sessions where user_id in ${uid}),
     claim_keys as (update socialapp.api_keys set revoked_at=now() where revoked_at is null and user_id in ${uid}),
     claim_members as (delete from socialapp.workspace_members where owner_user_id in ${uid}),
     claim_invites as (delete from socialapp.workspace_invites where accepted_at is null and owner_user_id in ${uid}),
     claim_webhooks as (update socialapp.webhook_endpoints set enabled=false, disabled_reason='${CLAIMED_REASON}' where enabled and user_id in ${uid}),
     claim_feeds as (update socialapp.autopost_feeds set enabled=false, disabled_reason='${CLAIMED_REASON}' where enabled and user_id in ${uid}),
     claim_payouts as (delete from socialapp.seller_payouts where user_id in ${uid})`;
}
