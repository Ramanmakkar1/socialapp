// Run on a schedule (same cron secret as refresh-tokens).
import { timingSafeEqual } from "node:crypto";
import { isDbConfigured } from "@/lib/db";
import { refreshRecentInsights, snapshotAccountFollowers } from "@/lib/insights";
import { refreshNetworkInsights, refreshYouTubeInsights } from "@/lib/networkInsights";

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
    // Every network runs on its own: a failure in one never hides the others' results.
    const [ig, snapshots, networks, youtube] = await Promise.allSettled([refreshRecentInsights(), snapshotAccountFollowers(), refreshNetworkInsights(), refreshYouTubeInsights()]);
    for (const r of [ig, snapshots, networks, youtube]) {
      if (r.status === "rejected") console.error("refresh-insights step failed", r.reason instanceof Error ? r.reason.message : r.reason);
    }
    if (ig.status === "rejected" && snapshots.status === "rejected" && networks.status === "rejected") {
      return Response.json({ status: "error" }, { status: 500 });
    }
    return Response.json({
      status: "ok",
      updated: ig.status === "fulfilled" ? ig.value.updated : 0,
      snapshotted: snapshots.status === "fulfilled" ? snapshots.value.snapshotted : 0,
      networks: networks.status === "fulfilled" ? networks.value : null,
      youtube: youtube.status === "fulfilled" ? youtube.value : null,
    });
  } catch (err) {
    console.error("refresh-insights job failed", err instanceof Error ? err.message : err);
    return Response.json({ status: "error" }, { status: 500 });
  }
}
