// When the Publish page should reload to pick up a post's new status. Pure, so it can be tested.

/** The publisher runs every minute and a post takes a few seconds: look again this long after a post is due. */
const FIRST_LOOK_MS = 30_000;
const EVERY_MS = 20_000;
/** Stop asking about a post this long after it was due (the next visit shows its status). */
const GIVE_UP_MS = 15 * 60_000;
/** Posts further away than this get their timer on a later visit. */
const HORIZON_MS = 6 * 60 * 60_000;

/** Milliseconds until the next refresh for posts still waiting to go out, or null when none is needed. */
export function nextStatusRefresh(dueAt: number[], now: number): number | null {
  let best: number | null = null;
  for (const due of dueAt) {
    if (!Number.isFinite(due) || now - due > GIVE_UP_MS || due - now > HORIZON_MS) continue;
    const wait = Math.max(due + FIRST_LOOK_MS - now, EVERY_MS);
    if (best === null || wait < best) best = wait;
  }
  return best;
}
