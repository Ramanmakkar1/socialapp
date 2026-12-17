import { timingSafeEqual } from "node:crypto";
import { isDbConfigured } from "@/lib/db";
import { publishDuePosts } from "@/lib/publisher";
import { runAutoPostFeeds } from "@/lib/autoPostFeeds";
import { drainWebhookQueue } from "@/lib/webhookDelivery";

function secretMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected || !secretMatches(request.headers.get("x-cron-secret"), expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!isDbConfigured()) {
    return Response.json({ status: "not_configured" });
  }
  let response: Response;
  try {
    const result = await publishDuePosts();
    response = Response.json({ status: "ok", ...result });
  } catch (err) {
    console.error("publish-posts job failed", err instanceof Error ? err.message : err);
    response = Response.json({ status: "error" }, { status: 500 });
  }
  // Outgoing webhooks queued by this run (and earlier retries). Never throws, and runs even when
  // publishing failed, so a publish problem never stalls webhook delivery (or the other way round).
  const webhooks = await drainWebhookQueue();
  if (webhooks.sent > 0) console.log("webhooks:", JSON.stringify(webhooks));
  // Auto Post: checks the few RSS / Atom feeds that are due (each at most once an hour, every feed
  // time-boxed). Never throws.
  const autopost = await runAutoPostFeeds();
  if (autopost.checked > 0) console.log("autopost:", JSON.stringify(autopost));
  return response;
}
