// Run once a day (same cron as send-dms, with x-cron-secret).
import { timingSafeEqual } from "node:crypto";
import { purgeDisconnectedAccountData, purgeOldMetaEvents, retryPendingDeletions } from "@/lib/accountData";
import { isDbConfigured } from "@/lib/db";
import { notifyExpiredAccounts } from "@/lib/emailNotify";
import { UNATTACHED_KEEP_DAYS } from "@/lib/mediaLimits";
import { mediaReferenceTexts, releasePublishedMediaSweep } from "@/lib/mediaLifecycle";
import { cleanupUnusedMedia } from "@/lib/mediaStorage";
import { refreshExpiringTokens } from "@/lib/tokenRefresh";
import { refreshYouTubeChannels } from "@/lib/youtubeAccounts";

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
  try {
    const result = await refreshExpiringTokens();
    // "Reconnect <network>" e-mails for channels whose access expired (all networks, once per expiry).
    let reconnectEmails = 0;
    try {
      reconnectEmails = await notifyExpiredAccounts();
    } catch (err) {
      console.error("reconnect e-mails failed", err instanceof Error ? err.message : err);
    }
    // Daily: remove uploads older than 7 days that no post, idea, automation, bio page,
    // lead magnet or product mentions any more, then catch up on published posts' files.
    let media = { deleted: 0, freedBytes: 0 };
    try {
      media = await cleanupUnusedMedia(mediaReferenceTexts, UNATTACHED_KEEP_DAYS);
      const swept = await releasePublishedMediaSweep(500);
      media = { deleted: media.deleted + swept.deleted, freedBytes: media.freedBytes + swept.freedBytes };
    } catch (err) {
      console.error("media cleanup failed", err instanceof Error ? err.message : err);
    }
    const retention = await runRetention();
    return Response.json({ status: "ok", ...result, reconnectEmails, mediaDeleted: media.deleted, mediaFreedBytes: media.freedBytes, ...retention });
  } catch (err) {
    console.error("refresh-tokens job failed", err instanceof Error ? err.message : err);
    return Response.json({ status: "error" }, { status: 500 });
  }
}

// Platform-policy retention, each step independent so one failure doesn't stop the others:
// retry failed Meta data-deletion requests, purge raw Meta webhook payloads after 30 days, purge contacts /
// DM text / events of accounts disconnected for 30 days, refresh or delete stored YouTube channel data.
async function runRetention(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const steps: [string, () => Promise<unknown>][] = [
    ["deletionRetries", () => retryPendingDeletions()],
    ["metaEventsPurged", () => purgeOldMetaEvents()],
    ["disconnectedAccountsPurged", () => purgeDisconnectedAccountData()],
    ["youtubeChannels", () => refreshYouTubeChannels()],
  ];
  for (const [key, run] of steps) {
    try {
      out[key] = await run();
    } catch (err) {
      console.error(`${key} failed`, err instanceof Error ? err.message : err);
      out[key] = "error";
    }
  }
  return out;
}
