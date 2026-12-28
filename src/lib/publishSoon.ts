// Server only: "Post now" and "Retry" start the publisher straight away instead of waiting for the next
// one-minute run. The minute job still runs and picks up anything missed: each target is claimed by one
// run only (FOR UPDATE SKIP LOCKED in src/lib/publisher.ts), so both together never post twice.
import { after } from "next/server";

/** Runs the publisher after the response is sent. Never throws. */
export function publishSoon(): void {
  const run = async () => {
    try {
      const { publishDuePosts } = await import("@/lib/publisher");
      await publishDuePosts(5);
    } catch (err) {
      console.error("publishSoon failed", err instanceof Error ? err.message : err);
    }
  };
  try {
    after(run);
  } catch {
    // Outside a request (tests, scripts): the minute job sends it.
  }
}
