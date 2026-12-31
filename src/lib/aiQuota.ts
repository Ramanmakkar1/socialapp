// Per-user limits for user-started AI actions (caption ideas, DM message ideas):
// a short burst limit per minute (in memory, src/lib/rateLimit.ts) and a monthly quota (DB, migration 039).
// Plan gating (AI is a Pro / Agency feature) runs first, through src/lib/planFeatures.ts; it is only
// enforced once paid plans are on sale (see the ROLLOUT note there).
import { query } from "@/lib/db";
import { requirePlanFeature } from "@/lib/planFeatures";
import { planForUser, utcMonthRange } from "@/lib/planLimits";
import { rateLimit } from "@/lib/rateLimit";

export const AI_REQUESTS_PER_MINUTE = 10;
export const AI_REQUESTS_PER_MONTH = 300;

export type AiKind = "caption_ideas" | "dm_ideas" | "caption_variants" | "campaign" | "autopost";
export type AiQuotaResult = { ok: true } | { ok: false; error: string };

export function aiBurstMessage(retryAfterMs: number): string {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return `You're asking the AI very fast. Please wait ${seconds} second${seconds === 1 ? "" : "s"} and try again.`;
}

export function aiMonthlyMessage(limit: number): string {
  return `You've used all ${limit} AI suggestions for this month. They reset on the 1st (UTC). You can still write and schedule posts as usual.`;
}

function isMissingTable(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "42P01";
}

/**
 * Checks both limits and records the request when allowed. The monthly check and the insert are one
 * statement, so parallel clicks cannot go far past the quota.
 */
export async function consumeAiRequest(userId: string, kind: AiKind, now = new Date()): Promise<AiQuotaResult> {
  // Every user-started AI action (captions, per-network variants, DM ideas, campaign drafts) passes here.
  const gate = await requirePlanFeature(userId, "ai");
  if (!gate.ok) return { ok: false, error: gate.error };
  const burst = rateLimit(`ai:${userId}`, AI_REQUESTS_PER_MINUTE, 60_000, now.getTime());
  if (!burst.ok) return { ok: false, error: aiBurstMessage(burst.retryAfterMs) };
  const { start } = utcMonthRange(now);
  try {
    const record = (limit: number) => query<{ id: string }>(
      `insert into socialapp.ai_requests (user_id, kind)
       select $1, $2
        where (select count(*) from socialapp.ai_requests where user_id=$1 and created_at >= $3) < $4
       returning id`,
      [userId, kind, start.toISOString(), limit],
    );
    let rows = await record(AI_REQUESTS_PER_MONTH);
    // Admins have no monthly quota (2147483647 = the largest Postgres integer).
    if (!rows[0] && (await planForUser(userId)) === "Admin") rows = await record(2_147_483_647);
    return rows[0] ? { ok: true } : { ok: false, error: aiMonthlyMessage(AI_REQUESTS_PER_MONTH) };
  } catch (err) {
    if (isMissingTable(err)) {
      console.error("ai quota: socialapp.ai_requests missing (run db:migrate); allowing request");
      return { ok: true };
    }
    throw err;
  }
}
