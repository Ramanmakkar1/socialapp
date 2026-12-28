// When the Publish page should reload to pick up a post's new status. Pure, so it can be tested.

/** "Post now" starts at once and a post takes a few seconds: look again this long after a post is due. */
const FIRST_LOOK_MS = 5_000;
const EVERY_MS = 10_000;
/** After this long, look less often (big videos can take several minutes). */
const SLOW_AFTER_MS = 5 * 60_000;
const SLOW_EVERY_MS = 20_000;
/** Stop asking about a post this long after it was due (the next visit shows its status). */
const GIVE_UP_MS = 15 * 60_000;
/** Posts further away than this get their timer on a later visit. */
const HORIZON_MS = 6 * 60 * 60_000;

/** Milliseconds until the next refresh for posts still waiting to go out, or null when none is needed. */
export function nextStatusRefresh(dueAt: number[], now: number): number | null {
  let best: number | null = null;
  for (const due of dueAt) {
    if (!Number.isFinite(due) || now - due > GIVE_UP_MS || due - now > HORIZON_MS) continue;
    const first = due + FIRST_LOOK_MS - now;
    const wait = first > 0 ? first : now - due > SLOW_AFTER_MS ? SLOW_EVERY_MS : EVERY_MS;
    if (best === null || wait < best) best = wait;
  }
  return best;
}

/**
 * The status the calendar shows. A post whose time has come waits up to a minute for the publisher:
 * people expect "Publishing" from that moment, not "Scheduled". Automatic retries stay "Scheduled".
 */
export function shownStatus(status: string, scheduledAt: Date | string | null, retrying: boolean, now: number): string {
  if (status !== "scheduled" || !scheduledAt || retrying) return status;
  const late = now - new Date(scheduledAt).getTime();
  return late >= 0 && late <= GIVE_UP_MS ? "publishing" : status;
}

export type FinishedPost = { id: string; status: string; where: string };

/** What to tell someone when posts they were waiting for are done (null = nothing finished). */
export function finishedNotice(before: string[], waiting: string[], finished: FinishedPost[]): { ok: boolean; text: string } | null {
  const still = new Set(waiting);
  const gone = new Set(before.filter((id) => !still.has(id)));
  const done = finished.filter((p) => gone.has(p.id));
  const failed = done.filter((p) => p.status === "failed");
  if (failed.length > 0) {
    return { ok: false, text: failed.length === 1 ? `Your post to ${failed[0].where} couldn’t be published. Open it to see why.` : `${failed.length} posts couldn’t be published. Open them to see why.` };
  }
  if (done.length === 0) return null;
  return { ok: true, text: done.length === 1 ? `Published to ${done[0].where}.` : `${done.length} posts published.` };
}
