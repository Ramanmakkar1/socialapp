// Server only: insert the next occurrence of a repeating post (rules in src/lib/repeatPosts.ts).
import { getPool } from "@/lib/db";
import { scheduledPostLimitError, utcMonthRange } from "@/lib/planLimits";
import { nextOccurrenceAt, parseRepeatRule, safeZone, wallOf } from "@/lib/repeatPosts";

export type NextOccurrenceResult = { created: string | null; reason?: "no_rule" | "series_over" | "exists" | "plan_limit" };

/**
 * Insert the next occurrence of `postId` (when it repeats). Safe to call any number of times and from
 * overlapping runs: the copy is inserted once (unique key + on conflict do nothing), and its targets
 * and thread parts are copied in the same transaction.
 */
export async function scheduleNextOccurrence(postId: string): Promise<NextOccurrenceResult> {
  const pool = getPool();
  const rows = await pool.query<{ user_id: string; scheduled_at: Date | null; series_at?: string | null; repeat_rule: unknown; root_id: string; timezone: string | null }>(
    // to_jsonb: users.timezone comes from another package's migration (081); absent = UTC.
    `select p.user_id, p.scheduled_at, p.repeat_rule, p.repeat_rule->>'seriesAt' as series_at, coalesce(p.repeat_parent_id, p.id) as root_id, to_jsonb(u)->>'timezone' as timezone
     from socialapp.scheduled_posts p join socialapp.users u on u.id = p.user_id where p.id=$1`,
    [postId],
  );
  const post = rows.rows[0];
  const rule = parseRepeatRule(post?.repeat_rule);
  if (!post || !rule || !post.scheduled_at) return { created: null, reason: "no_rule" };
  const root = await pool.query<{ done: number; first_at: Date | null }>(
    `select count(*)::int as done, min(coalesce((repeat_rule->>'seriesAt')::timestamptz, scheduled_at)) as first_at from socialapp.scheduled_posts where id=$1 or repeat_parent_id=$1`,
    [post.root_id],
  );
  const done = root.rows[0]?.done ?? 1;
  const firstAt = root.rows[0]?.first_at ? new Date(root.rows[0].first_at) : new Date(post.scheduled_at);
  const tz = safeZone(post.timezone || rule.timeZone);
  // "Share now" published it early: the series keeps its planned day and time.
  const plannedAt = new Date(post.series_at ?? post.scheduled_at);
  // A month that is full on the plan is skipped: the series goes on in the next month with room.
  let nextAt: Date | null = null;
  let notBefore = new Date(Date.now() + 60_000);
  for (let month = 0; month < 3; month += 1) {
    const at = nextOccurrenceAt(rule, plannedAt, { timeZone: tz, done, notBefore, anchorDay: wallOf(firstAt, tz).d });
    if (!at) return { created: null, reason: month === 0 ? "series_over" : "plan_limit" };
    if (!(await scheduledPostLimitError(post.user_id, at, null))) {
      nextAt = at;
      break;
    }
    notBefore = utcMonthRange(at).end;
  }
  if (!nextAt) return { created: null, reason: "plan_limit" };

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
         shorten_links, thread, repeat_rule - 'seriesAt', $3, created_via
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
