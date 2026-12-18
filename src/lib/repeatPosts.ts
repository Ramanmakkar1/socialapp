// Repeating posts (migration 071). A post can repeat every N days / weeks / months, until a date or
// for a number of times. Only one occurrence exists ahead of time: when an occurrence finishes
// (published or failed), refreshPostStatus calls scheduleNextOccurrence, which copies the post, its
// targets and its thread parts to the next time. The unique (repeat_parent_id, scheduled_at) index
// plus `on conflict do nothing` make that copy happen once even when publisher runs overlap.
//
// The pure helpers (parseRepeatRule, nextOccurrenceAt, describeRepeatRule) are client-safe; the DB
// part is loaded lazily by the publisher.
export type RepeatEvery = "day" | "week" | "month";
export type RepeatRule = { every: RepeatEvery; interval: number; until: string | null; count: number | null };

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
  return { every, interval, until, count };
}

/** Problems a user must fix before saving ("until" before the first time, ...). */
export function repeatRuleError(rule: RepeatRule | null, firstAt: Date | null, timeZone = "UTC"): string | null {
  if (!rule) return null;
  if (!firstAt) return "Pick a time for the first post of the repeat.";
  if (rule.until && rule.until < wallDate(firstAt, timeZone)) return "The repeat end date is before the first post.";
  return null;
}

type Wall = { y: number; m: number; d: number; h: number; min: number; s: number };

function wallOf(at: Date, timeZone: string): Wall {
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

function safeZone(timeZone: string | null | undefined): string {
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

// ---------------------------------------------------------------------------------------------
// Server: copy the finished occurrence to the next time.

export type NextOccurrenceResult = { created: string | null; reason?: "no_rule" | "series_over" | "exists" | "plan_limit" };

/**
 * Insert the next occurrence of `postId` (when it repeats). Safe to call any number of times and from
 * overlapping runs: the copy is inserted once (unique key + on conflict do nothing), and its targets
 * and thread parts are copied in the same transaction.
 */
export async function scheduleNextOccurrence(postId: string): Promise<NextOccurrenceResult> {
  const { getPool } = await import("@/lib/db");
  const { scheduledPostLimitError } = await import("@/lib/planLimits");
  const pool = getPool();
  const rows = await pool.query<{ user_id: string; scheduled_at: Date | null; repeat_rule: unknown; root_id: string; timezone: string | null }>(
    // to_jsonb: users.timezone comes from another package's migration (081); absent = UTC.
    `select p.user_id, p.scheduled_at, p.repeat_rule, coalesce(p.repeat_parent_id, p.id) as root_id, to_jsonb(u)->>'timezone' as timezone
     from socialapp.scheduled_posts p join socialapp.users u on u.id = p.user_id where p.id=$1`,
    [postId],
  );
  const post = rows.rows[0];
  const rule = parseRepeatRule(post?.repeat_rule);
  if (!post || !rule || !post.scheduled_at) return { created: null, reason: "no_rule" };
  const root = await pool.query<{ done: number; first_at: Date | null }>(
    `select count(*)::int as done, min(scheduled_at) as first_at from socialapp.scheduled_posts where id=$1 or repeat_parent_id=$1`,
    [post.root_id],
  );
  const done = root.rows[0]?.done ?? 1;
  const firstAt = root.rows[0]?.first_at ? new Date(root.rows[0].first_at) : new Date(post.scheduled_at);
  const tz = safeZone(post.timezone);
  const nextAt = nextOccurrenceAt(rule, new Date(post.scheduled_at), {
    timeZone: tz,
    done,
    notBefore: new Date(Date.now() + 60_000),
    anchorDay: wallOf(firstAt, tz).d,
  });
  if (!nextAt) return { created: null, reason: "series_over" };
  if (await scheduledPostLimitError(post.user_id, nextAt, null)) return { created: null, reason: "plan_limit" };

  const client = await pool.connect();
  try {
    await client.query("begin");
    // One next occurrence per post, ever: the row lock makes overlapping runs wait here, and a post
    // that already spawned is skipped (so deleting the upcoming occurrence really stops the series).
    const mark = await client.query<{ id: string }>(
      "update socialapp.scheduled_posts set repeat_spawned_at=now() where id=$1 and repeat_spawned_at is null returning id",
      [postId],
    );
    if (!mark.rows[0]) {
      await client.query("rollback");
      return { created: null, reason: "exists" };
    }
    const inserted = await client.query<{ id: string }>(
      `insert into socialapp.scheduled_posts (user_id, caption, scheduled_at, status, media, dm_rule_id, ig_format, first_comment, tags,
         shorten_links, thread, repeat_rule, repeat_parent_id, created_via)
       select user_id, caption, $2, 'scheduled', media, dm_rule_id, ig_format, first_comment, tags,
         shorten_links, thread, repeat_rule, $3, created_via
       from socialapp.scheduled_posts where id=$1
       on conflict do nothing returning id`,
      [postId, nextAt, post.root_id],
    );
    const id = inserted.rows[0]?.id;
    if (!id) {
      await client.query("commit");
      return { created: null, reason: "exists" };
    }
    // Targets go to the same accounts; a removed account stays locked-and-empty so the publisher
    // reports it instead of posting to another account.
    const targets = await client.query<{ old_id: string; new_id: string }>(
      `with src as (
         select id, platform, caption_override, net_options, yt_metadata, social_account_id, youtube_channel_id, account_locked,
           row_number() over (order by id) as n
         from socialapp.post_targets where post_id=$1
       ), ins as (
         insert into socialapp.post_targets (post_id, platform, caption_override, net_options, yt_metadata, social_account_id, youtube_channel_id, account_locked)
         select $2, platform, caption_override, net_options, yt_metadata, social_account_id, youtube_channel_id, account_locked from src order by n
         returning id, platform, social_account_id, youtube_channel_id
       )
       select src.id as old_id, ins.id as new_id from src join ins on ins.platform = src.platform
         and coalesce(ins.social_account_id, ins.youtube_channel_id, '00000000-0000-0000-0000-000000000000'::uuid)
           = coalesce(src.social_account_id, src.youtube_channel_id, '00000000-0000-0000-0000-000000000000'::uuid)`,
      [postId, id],
    );
    for (const t of targets.rows) {
      await client.query(
        `insert into socialapp.post_target_followups (target_id, idx, text, media, delay_minutes)
         select $2, idx, text, media, delay_minutes from socialapp.post_target_followups where target_id=$1`,
        [t.old_id, t.new_id],
      );
    }
    await client.query("commit");
    return { created: id };
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
