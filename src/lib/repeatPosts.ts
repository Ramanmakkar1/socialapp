// Repeating posts (migration 071). A post can repeat every N days / weeks / months, until a date or
// for a number of times. Only one occurrence exists ahead of time: when an occurrence finishes
// (published or failed), refreshPostStatus calls scheduleNextOccurrence, which copies the post, its
// targets and its thread parts to the next time. The unique (repeat_parent_id, scheduled_at) index
// plus `on conflict do nothing` make that copy happen once even when publisher runs overlap.
//
// This file is pure and client-safe (the composer's RepeatControl imports it); the DB part,
// scheduleNextOccurrence, lives in src/lib/repeatPostsDb.ts (server only).
export type RepeatEvery = "day" | "week" | "month";
export type RepeatRule = { every: RepeatEvery; interval: number; until: string | null; count: number | null; /** Browser time zone at save time; used when the workspace has none. */ timeZone?: string };

export const MAX_REPEAT_INTERVAL = 12;
export const MAX_REPEAT_COUNT = 365;

/** Composer / API input -> a valid rule, or null (no repeat). until = YYYY-MM-DD (inclusive, in the time zone). */
export function parseRepeatRule(raw: unknown): RepeatRule | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const every = o.every === "day" || o.every === "week" || o.every === "month" ? o.every : null;
  if (!every) return null;
  const interval = Math.round(Number(o.interval ?? 1));
  if (!Number.isFinite(interval) || interval < 1 || interval > MAX_REPEAT_INTERVAL) return null;
  const until = typeof o.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.until) && !Number.isNaN(Date.parse(`${o.until}T00:00:00Z`)) ? o.until : null;
  const countRaw = o.count === null || o.count === undefined || o.count === "" ? null : Math.round(Number(o.count));
  const count = countRaw !== null && Number.isFinite(countRaw) && countRaw >= 2 ? Math.min(countRaw, MAX_REPEAT_COUNT) : null;
  const timeZone = typeof o.timeZone === "string" && o.timeZone.length <= 60 && safeZone(o.timeZone) === o.timeZone ? o.timeZone : null;
  return { every, interval, until, count, ...(timeZone ? { timeZone } : {}) };
}

/** Problems a user must fix before saving ("until" before the first time, ...). */
export function repeatRuleError(rule: RepeatRule | null, firstAt: Date | null, timeZone = "UTC"): string | null {
  if (!rule) return null;
  if (!firstAt) return "Pick a time for the first post of the repeat.";
  if (rule.until && rule.until < wallDate(firstAt, timeZone)) return "The repeat end date is before the first post.";
  return null;
}

type Wall = { y: number; m: number; d: number; h: number; min: number; s: number };

export function wallOf(at: Date, timeZone: string): Wall {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: n("year"), m: n("month"), d: n("day"), h: n("hour") % 24, min: n("minute"), s: n("second") };
}

function wallDate(at: Date, timeZone: string): string {
  const w = wallOf(at, timeZone);
  return `${w.y}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}

/** The instant whose wall-clock time in `timeZone` is `w` (DST gaps move forward, like a phone alarm). */
function fromWall(w: Wall, timeZone: string): Date {
  const guess = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
  let at = guess;
  for (let i = 0; i < 3; i += 1) {
    const seen = wallOf(new Date(at), timeZone);
    const diff = Date.UTC(seen.y, seen.m - 1, seen.d, seen.h, seen.min, seen.s) - guess;
    if (diff === 0) break;
    at -= diff;
  }
  return new Date(at);
}

export function safeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/**
 * The next time after `prev`, keeping the same wall-clock time in the owner's time zone (a 9:00 post
 * stays at 9:00 across daylight saving). Months clamp to the month's last day (Jan 31 -> Feb 28).
 * Skips forward past `notBefore` (an occurrence that published late never schedules into the past).
 * null = the series is over (until / count reached). `done` = occurrences that already exist.
 */
export function nextOccurrenceAt(
  rule: RepeatRule,
  prev: Date,
  opts: { timeZone?: string | null; done?: number; notBefore?: Date; anchorDay?: number } = {},
): Date | null {
  const tz = safeZone(opts.timeZone);
  const done = opts.done ?? 1;
  if (rule.count !== null && done >= rule.count) return null;
  const start = wallOf(prev, tz);
  const anchorDay = opts.anchorDay ?? start.d;
  let step = 1;
  for (let guard = 0; guard < 2000; guard += 1, step += 1) {
    const w: Wall = { ...start };
    if (rule.every === "month") {
      const months = start.m - 1 + rule.interval * step;
      w.y = start.y + Math.floor(months / 12);
      w.m = (months % 12) + 1;
      const last = new Date(Date.UTC(w.y, w.m, 0)).getUTCDate();
      w.d = Math.min(anchorDay, last);
    } else {
      const days = rule.interval * step * (rule.every === "week" ? 7 : 1);
      const d = new Date(Date.UTC(start.y, start.m - 1, start.d + days));
      w.y = d.getUTCFullYear();
      w.m = d.getUTCMonth() + 1;
      w.d = d.getUTCDate();
    }
    const at = fromWall(w, tz);
    if (rule.until && wallDate(at, tz) > rule.until) return null;
    if (opts.notBefore && at.getTime() <= opts.notBefore.getTime()) continue;
    return at;
  }
  return null;
}

export function describeRepeatRule(rule: RepeatRule | null): string {
  if (!rule) return "Does not repeat";
  const unit = rule.interval === 1 ? { day: "day", week: "week", month: "month" }[rule.every] : `${rule.interval} ${rule.every}s`;
  let text = `Repeats every ${unit}`;
  if (rule.count) text += `, ${rule.count} times`;
  if (rule.until) text += `, until ${rule.until}`;
  return text;
}

/** Strict check for API callers (REST v1, MCP). null = fine; `null` input means "does not repeat". */
export function repeatInputError(raw: unknown): string | null {
  if (raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return "repeat must be an object: { every, interval, until, count }, or null.";
  const o = raw as Record<string, unknown>;
  if (o.every !== "day" && o.every !== "week" && o.every !== "month") return "repeat.every must be day, week or month.";
  if (o.interval !== undefined && (typeof o.interval !== "number" || !Number.isInteger(o.interval) || o.interval < 1 || o.interval > MAX_REPEAT_INTERVAL)) {
    return `repeat.interval must be a whole number from 1 to ${MAX_REPEAT_INTERVAL}.`;
  }
  if (o.until !== undefined && o.until !== null && (typeof o.until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(o.until) || Number.isNaN(Date.parse(`${o.until}T00:00:00Z`)))) {
    return "repeat.until must be a date like 2027-01-31.";
  }
  if (o.count !== undefined && o.count !== null && (typeof o.count !== "number" || !Number.isInteger(o.count) || o.count < 2 || o.count > MAX_REPEAT_COUNT)) {
    return `repeat.count must be a whole number from 2 to ${MAX_REPEAT_COUNT} (the first post included).`;
  }
  if (o.until && o.count) return "repeat takes until or count, not both.";
  return null;
}
