// In-app notifications: the bell in the dashboard top bar (migration 057).
// Rows are keyed by the workspace OWNER; "read" is one timestamp per person and workspace.
// Adding a notification never throws: it must not break the flow that triggered it (publishing,
// approvals), and everything degrades to "no notifications" until migration 057 has run.
// Types and pure helpers live in notificationsShared.ts (client-safe).
import { isDbConfigured, query } from "@/lib/db";
import { cleanHref, clip, NOTIFICATION_LIST_MAX, NOTIFICATION_RETENTION_DAYS, postResultNotification, toneOf, type NewNotification, type NotificationView, type PostResultFacts } from "@/lib/notificationsShared";

export * from "@/lib/notificationsShared";

const TITLE_MAX = 200;
const BODY_MAX = 600;

// ---------- database ----------

function isMissingSchema(err: unknown): boolean {
  const code = typeof err === "object" && err !== null ? (err as { code?: unknown }).code : undefined;
  return code === "42P01" || code === "42703";
}

/** Stores one notification for a workspace. Never throws; returns whether a row was written. */
export async function addNotification(ownerId: string, n: NewNotification): Promise<boolean> {
  if (!isDbConfigured() || !ownerId) return false;
  const title = clip(n.title, TITLE_MAX);
  if (!title) return false;
  try {
    const rows = await query<{ id: string }>(
      `insert into socialapp.notifications (user_id, recipient_user_id, kind, title, body, href, dedupe_key)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
       returning id`,
      [ownerId, n.recipientUserId ?? null, n.kind, title, clip(n.body, BODY_MAX) || null, cleanHref(n.href), n.dedupeKey ? n.dedupeKey.slice(0, 200) : null],
    );
    return rows.length > 0;
  } catch (err) {
    if (!isMissingSchema(err)) console.error("notifications: add failed", n.kind, err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Bell entry for one post target. Call AFTER the target row was updated (published, or failed for
 * good: never for a 'retrying' attempt). Never throws.
 */
export async function notifyPostResult(targetId: string | null | undefined, type: "post.published" | "post.failed"): Promise<void> {
  if (!targetId || !isDbConfigured()) return;
  try {
    const rows = await query<PostResultFacts & { user_id: string }>(
      `select t.id as target_id, t.post_id, t.platform, t.error, coalesce(t.caption_override, p.caption) as caption, p.user_id,
              coalesce(case when t.platform = 'facebook' then sa.page_name end, sa.username, yc.title) as account_username
         from socialapp.post_targets t
         join socialapp.scheduled_posts p on p.id = t.post_id
         left join socialapp.social_accounts sa on sa.id = t.social_account_id
         left join socialapp.youtube_channels yc on yc.id = t.youtube_channel_id
        where t.id = $1`,
      [targetId],
    );
    const t = rows[0];
    if (!t) return;
    await addNotification(t.user_id, postResultNotification(t, type));
  } catch (err) {
    if (!isMissingSchema(err)) console.error("notifications: post result failed", targetId, err instanceof Error ? err.message : err);
  }
}

const VISIBLE = "(n.recipient_user_id is null or n.recipient_user_id = $2)";

/** Latest notifications of a workspace for one person, newest first. */
export async function listNotifications(ownerId: string, viewerId: string, limit = NOTIFICATION_LIST_MAX): Promise<NotificationView[]> {
  if (!isDbConfigured()) return [];
  try {
    const rows = await query<{ id: string; kind: string; title: string; body: string | null; href: string | null; created_at: Date; unread: boolean }>(
      `select n.id, n.kind, n.title, n.body, n.href, n.created_at,
              n.created_at > coalesce((select s.seen_at from socialapp.notification_seen s where s.viewer_user_id = $2 and s.owner_user_id = $1), '-infinity') as unread
         from socialapp.notifications n
        where n.user_id = $1 and ${VISIBLE}
        order by n.created_at desc
        limit $3`,
      [ownerId, viewerId, Math.min(Math.max(1, limit), NOTIFICATION_LIST_MAX)],
    );
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      tone: toneOf(r.kind),
      title: r.title,
      body: r.body,
      href: cleanHref(r.href),
      createdAt: new Date(r.created_at).toISOString(),
      unread: r.unread === true,
    }));
  } catch (err) {
    if (!isMissingSchema(err)) console.error("notifications: list failed", err instanceof Error ? err.message : err);
    return [];
  }
}

/** How many notifications arrived since this person last opened the bell (capped at 100). */
export async function unreadNotificationCount(ownerId: string, viewerId: string): Promise<number> {
  if (!isDbConfigured()) return 0;
  try {
    const rows = await query<{ n: number }>(
      `select count(*)::int as n from (
         select 1 from socialapp.notifications n
          where n.user_id = $1 and ${VISIBLE}
            and n.created_at > coalesce((select s.seen_at from socialapp.notification_seen s where s.viewer_user_id = $2 and s.owner_user_id = $1), '-infinity')
          limit 100) x`,
      [ownerId, viewerId],
    );
    return rows[0]?.n ?? 0;
  } catch (err) {
    if (!isMissingSchema(err)) console.error("notifications: count failed", err instanceof Error ? err.message : err);
    return 0;
  }
}

/** Marks everything up to now as read for this person in this workspace, and prunes old rows. */
export async function markNotificationsSeen(ownerId: string, viewerId: string): Promise<void> {
  if (!isDbConfigured()) return;
  try {
    await query(
      `insert into socialapp.notification_seen (viewer_user_id, owner_user_id, seen_at) values ($2, $1, now())
       on conflict (viewer_user_id, owner_user_id) do update set seen_at = excluded.seen_at`,
      [ownerId, viewerId],
    );
    await query(`delete from socialapp.notifications where user_id = $1 and created_at < now() - make_interval(days => $2)`, [ownerId, NOTIFICATION_RETENTION_DAYS]);
  } catch (err) {
    if (!isMissingSchema(err)) console.error("notifications: mark seen failed", err instanceof Error ? err.message : err);
  }
}
