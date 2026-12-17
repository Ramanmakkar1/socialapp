// Shareable post preview + review comments (migration 059): the server half.
//   - share links: /share/<token>, one per post, created by any workspace member;
//   - the public view of a shared post (captions per network, media, first comment);
//   - review comments (general or anchored to a caption selection), replies, resolve.
// Every member-side function takes the workspace OWNER id and scopes its SQL to it; every public-side
// function starts from the URL token. Pure cleaning / anchor logic lives in src/lib/shareAnchors.ts.
// Behaviour follows Postiz's preview comments (github.com/gitroomhq/postiz-app, AGPL-3.0; reimplemented).
import { addNotification } from "@/lib/notifications";
import { createHmac, randomBytes } from "node:crypto";
import { BRAND } from "@/lib/brand";
import { isDbConfigured, query } from "@/lib/db";
import { mediaKeysInText, signedMediaUrl } from "@/lib/mediaStorage";
import { isExtraNetwork } from "@/lib/networks/tokenNetworks";
import { hashToken } from "@/lib/password";
import { PLATFORMS } from "@/lib/platforms";
import {
  SHARE_COMMENTS_PER_POST,
  captionViews,
  type ShareAnchor,
  type ShareComment,
} from "@/lib/shareAnchors";
import { roleAtLeast, type WorkspaceRole } from "@/lib/workspace";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Signed media URLs handed to a link viewer last a day, not the year the composer's own URLs last. */
export const SHARE_MEDIA_TTL_SECONDS = 60 * 60 * 24;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** Before migration 059 has run (table / column missing) callers degrade to "no link, no comments". */
export function isMissingShareSchema(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code;
  return code === "42P01" || code === "42703";
}

// ---- Tokens --------------------------------------------------------------------------------
// The URL token is HMAC(server secret, per-link nonce). The database keeps the nonce and a sha256 of
// the token, so the link can be shown again to the team later, while a copy of the table alone can
// neither rebuild nor look up a link. Turning a link on again draws a new nonce = a new URL.

export function shareSecret(): string | null {
  return process.env.SHARE_LINK_SECRET || process.env.TOKEN_ENCRYPTION_KEY || null;
}

export function newShareNonce(): string {
  return randomBytes(24).toString("base64url");
}

/** 43-character URL token (256 bits). */
export function shareTokenFor(nonce: string, secret: string): string {
  return createHmac("sha256", secret).update(`poskoo-share:v1:${nonce}`).digest("base64url");
}

export function isShareToken(v: unknown): v is string {
  return typeof v === "string" && TOKEN_RE.test(v);
}

export function sharePath(token: string): string {
  return `/share/${token}`;
}

// ---- Share links (member side) ---------------------------------------------------------------

type LinkRow = { token_hash: string; token_nonce: string; enabled: boolean; created_by_user_id: string | null };

async function postRequester(ownerId: string, postId: string): Promise<{ found: boolean; requestedBy: string | null }> {
  try {
    const rows = await query<{ requested_by_user_id: string | null }>(
      "select requested_by_user_id from socialapp.scheduled_posts where id=$1 and user_id=$2",
      [postId, ownerId],
    );
    return { found: rows.length > 0, requestedBy: rows[0]?.requested_by_user_id ?? null };
  } catch (err) {
    // Before migration 054 the post has no tracked creator.
    if (!isMissingShareSchema(err)) throw err;
    const rows = await query<{ id: string }>("select id from socialapp.scheduled_posts where id=$1 and user_id=$2", [postId, ownerId]);
    return { found: rows.length > 0, requestedBy: null };
  }
}

/** The live token of a link row, or null when it is off or the server secret changed since. */
function liveToken(row: LinkRow | undefined): string | null {
  const secret = shareSecret();
  if (!row || !row.enabled || !secret) return null;
  const token = shareTokenFor(row.token_nonce, secret);
  return hashToken(token) === row.token_hash ? token : null;
}

/**
 * Pure: may this person turn the link off? Owners and admins always. A post's creator is only tracked
 * for posts sent through approval (requested_by_user_id): that person, and whoever created the link,
 * may too. When no creator is tracked, any member may.
 */
export function canTurnOffShare(
  actor: { userId: string; role: WorkspaceRole },
  facts: { requestedBy: string | null; linkCreatedBy: string | null },
): boolean {
  if (roleAtLeast(actor.role, "admin")) return true;
  if (!facts.requestedBy) return true;
  return facts.requestedBy === actor.userId || facts.linkCreatedBy === actor.userId;
}

export type ShareState = {
  /** False before migration 059 or when no signing secret is configured. */
  available: boolean;
  /** "/share/<token>" while the link is on. */
  path: string | null;
  canTurnOff: boolean;
  /** Unresolved top-level comments. */
  openComments: number;
};

/** What the calendar popover shows for one post. Never throws. */
export async function getShareState(ownerId: string, postId: string, actor: { userId: string; role: WorkspaceRole }): Promise<ShareState> {
  const off: ShareState = { available: false, path: null, canTurnOff: false, openComments: 0 };
  if (!isDbConfigured() || !isUuid(postId) || !shareSecret()) return off;
  try {
    const post = await postRequester(ownerId, postId);
    if (!post.found) return off;
    const [links, counts] = await Promise.all([
      query<LinkRow>("select token_hash, token_nonce, enabled, created_by_user_id from socialapp.post_share_links where post_id=$1 and user_id=$2", [postId, ownerId]),
      query<{ n: number }>(
        "select count(*)::int as n from socialapp.post_share_comments where post_id=$1 and user_id=$2 and resolved_at is null and parent_id is null",
        [postId, ownerId],
      ),
    ]);
    const token = liveToken(links[0]);
    return {
      available: true,
      path: token ? sharePath(token) : null,
      canTurnOff: canTurnOffShare(actor, { requestedBy: post.requestedBy, linkCreatedBy: links[0]?.created_by_user_id ?? null }),
      openComments: Number(counts[0]?.n ?? 0),
    };
  } catch (err) {
    if (!isMissingShareSchema(err)) console.error("postShare: state failed", err instanceof Error ? err.message : err);
    return off;
  }
}

export type ShareLinkResult = { ok: true; path: string; created: boolean } | { ok: false; error: string };

/** Returns the post's share link, creating it (or switching it back on with a NEW token) when needed. */
export async function ensureShareLink(ownerId: string, postId: string, actorUserId: string): Promise<ShareLinkResult> {
  if (!isDbConfigured()) return { ok: false, error: "Database not configured." };
  if (!isUuid(postId)) return { ok: false, error: "Post not found." };
  const secret = shareSecret();
  if (!secret) return { ok: false, error: "Preview links are not set up on this server yet." };
  try {
    const post = await postRequester(ownerId, postId);
    if (!post.found) return { ok: false, error: "Post not found." };
    const rows = await query<LinkRow>(
      "select token_hash, token_nonce, enabled, created_by_user_id from socialapp.post_share_links where post_id=$1 and user_id=$2",
      [postId, ownerId],
    );
    const existing = liveToken(rows[0]);
    if (existing) return { ok: true, path: sharePath(existing), created: false };
    const nonce = newShareNonce();
    const token = shareTokenFor(nonce, secret);
    await query(
      `insert into socialapp.post_share_links (post_id, user_id, token_hash, token_nonce, enabled, created_by_user_id)
       values ($1, $2, $3, $4, true, $5)
       on conflict (post_id) do update
         set token_hash = excluded.token_hash, token_nonce = excluded.token_nonce, enabled = true,
             created_by_user_id = excluded.created_by_user_id, updated_at = now()
       where socialapp.post_share_links.user_id = excluded.user_id`,
      [postId, ownerId, hashToken(token), nonce, actorUserId],
    );
    return { ok: true, path: sharePath(token), created: true };
  } catch (err) {
    if (isMissingShareSchema(err)) return { ok: false, error: "Preview links are not available yet. Please try again after the next update." };
    console.error("postShare: create failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not create the preview link. Please try again." };
  }
}

/** Turns the link off: the URL stops working at once. Comments are kept. */
export async function disableShareLink(
  ownerId: string,
  postId: string,
  actor: { userId: string; role: WorkspaceRole },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isDbConfigured()) return { ok: false, error: "Database not configured." };
  if (!isUuid(postId)) return { ok: false, error: "Post not found." };
  try {
    const post = await postRequester(ownerId, postId);
    if (!post.found) return { ok: false, error: "Post not found." };
    const rows = await query<LinkRow>(
      "select token_hash, token_nonce, enabled, created_by_user_id from socialapp.post_share_links where post_id=$1 and user_id=$2",
      [postId, ownerId],
    );
    if (!rows[0]) return { ok: true };
    if (!canTurnOffShare(actor, { requestedBy: post.requestedBy, linkCreatedBy: rows[0].created_by_user_id })) {
      return { ok: false, error: "Only an owner, an admin or the person who created this post can turn its link off." };
    }
    await query("update socialapp.post_share_links set enabled=false, updated_at=now() where post_id=$1 and user_id=$2", [postId, ownerId]);
    return { ok: true };
  } catch (err) {
    if (isMissingShareSchema(err)) return { ok: true };
    console.error("postShare: disable failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not turn the link off. Please try again." };
  }
}

// ---- Public view -----------------------------------------------------------------------------

export type SharedNetwork = {
  platform: string;
  label: string;
  /** Anchor target of this network's caption: "main" or the network id (own caption). */
  target: string;
  text: string;
  account: string | null;
  netOptions: Record<string, unknown> | null;
};

export type SharedPost = {
  /** Internal ids, for the server only: never send these two to the browser. */
  postId: string;
  ownerId: string;
  status: string;
  scheduledAt: string | null;
  publishedAt: string | null;
  workspaceName: string | null;
  firstComment: string | null;
  mediaUrls: string[];
  networks: SharedNetwork[];
  /** Caption text per anchor target. */
  captions: Record<string, string>;
};

/**
 * Pure: the media a link viewer may load. Poskoo uploads are re-signed for a day, and ONLY when the
 * file sits in the post owner's own folder; an upload key of anyone else is dropped. Other http(s)
 * links (media added by URL, a network's thumbnail) pass through; anything else is dropped.
 */
export function shareMediaUrls(
  ownerId: string,
  media: unknown,
  origin: string,
  sign: (key: string, baseUrl: string, ttlSeconds: number) => string | null = signedMediaUrl,
): string[] {
  if (!Array.isArray(media)) return [];
  const base = origin.replace(/\/$/, "");
  const ownHosts = new Set<string>();
  for (const u of [base, BRAND.url, BRAND.canonicalUrl]) {
    try {
      ownHosts.add(new URL(u).host.toLowerCase());
    } catch {
      // not a URL: ignore
    }
  }
  const out: string[] = [];
  for (const raw of media) {
    if (typeof raw !== "object" || raw === null) continue;
    const item = raw as { url?: unknown; thumb?: unknown; purged?: unknown };
    // After publishing the upload is deleted and a small poster is kept in `thumb`.
    const src = item.purged === true ? item.thumb : item.url;
    if (typeof src !== "string" || !src.trim() || src.length > 2048) continue;
    let url: URL;
    try {
      url = new URL(src.trim(), `${base}/`);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    const ours = ownHosts.has(url.host.toLowerCase());
    const key = ours && url.pathname.startsWith("/api/media/") ? mediaKeysInText(url.pathname)[0] : undefined;
    if (ours && url.pathname.startsWith("/api/media/")) {
      if (!key || !key.startsWith(`${ownerId.toLowerCase()}/`)) continue;
      const signed = sign(key, base, SHARE_MEDIA_TTL_SECONDS);
      if (signed) out.push(signed);
      continue;
    }
    out.push(url.toString());
    if (out.length >= 20) break;
  }
  return out.slice(0, 20);
}

function accountLabel(platform: string, username: string | null, pageName: string | null): string | null {
  if (username) {
    const plain = platform === "linkedin" || platform === "gbp" || platform === "fb_group" || isExtraNetwork(platform);
    return plain ? username : `@${username.replace(/^@/, "")}`;
  }
  return pageName || null;
}

/** Resolves a URL token to its post, or null (unknown token, link off, post deleted, pre-migration). */
export async function findShare(token: unknown): Promise<{ postId: string; ownerId: string } | null> {
  if (!isDbConfigured() || !isShareToken(token)) return null;
  try {
    const rows = await query<{ post_id: string; user_id: string }>(
      `select l.post_id, l.user_id from socialapp.post_share_links l
         join socialapp.scheduled_posts p on p.id = l.post_id and p.user_id = l.user_id
        where l.token_hash = $1 and l.enabled`,
      [hashToken(token)],
    );
    return rows[0] ? { postId: rows[0].post_id, ownerId: rows[0].user_id } : null;
  } catch (err) {
    if (!isMissingShareSchema(err)) console.error("postShare: lookup failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Everything the public page shows for a token, or null when the link does not (or no longer) work. */
export async function loadSharedPost(token: unknown, origin: string): Promise<SharedPost | null> {
  const share = await findShare(token);
  if (!share) return null;
  const { postId, ownerId } = share;
  const posts = await query<{ caption: string; first_comment: string | null; scheduled_at: Date | null; status: string; media: unknown }>(
    "select caption, first_comment, scheduled_at, status, media from socialapp.scheduled_posts where id=$1 and user_id=$2",
    [postId, ownerId],
  );
  const post = posts[0];
  if (!post) return null;
  const [targets, accounts, owners] = await Promise.all([
    query<{ platform: string; caption_override: string | null; net_options: unknown; username: string | null; page_name: string | null; yt_title: string | null; published_at: Date | null }>(
      `select t.platform, t.caption_override, t.net_options, a.username, a.page_name, y.title as yt_title, t.published_at
         from socialapp.post_targets t
         left join socialapp.social_accounts a on a.id = t.social_account_id and a.user_id = $2
         left join socialapp.youtube_channels y on y.id = t.youtube_channel_id and y.user_id = $2
        where t.post_id = $1 order by t.platform, t.id`,
      [postId, ownerId],
    ).catch((err) => {
      console.error("postShare: targets failed", err instanceof Error ? err.message : err);
      return [];
    }),
    query<{ platform: string; username: string | null; page_name: string | null }>(
      "select platform, username, page_name from socialapp.social_accounts where user_id=$1 and status in ('active','expired') order by (status = 'active') desc, created_at",
      [ownerId],
    ).catch(() => []),
    query<{ workspace_name: string | null; name: string | null }>("select workspace_name, name from socialapp.users where id=$1", [ownerId]).catch(() => []),
  ]);

  const fallbackAccount: Record<string, string> = {};
  for (const a of accounts) {
    const label = accountLabel(a.platform, a.username, a.page_name);
    if (label && !fallbackAccount[a.platform]) fallbackAccount[a.platform] = label;
  }
  const known = targets.filter((t) => Object.hasOwn(PLATFORMS, t.platform));
  const { views, texts } = captionViews(post.caption ?? "", known.map((t) => ({ platform: t.platform, captionOverride: t.caption_override })));
  const networks: SharedNetwork[] = views.map((v) => {
    const t = known.find((x) => x.platform === v.platform);
    const options = t && v.platform === "gbp" && typeof t.net_options === "object" && t.net_options !== null ? (t.net_options as Record<string, unknown>) : null;
    return {
      platform: v.platform,
      label: (PLATFORMS as Record<string, { label: string }>)[v.platform].label,
      target: v.target,
      text: v.text,
      account: (t && (accountLabel(t.platform, t.username, t.page_name) ?? (t.yt_title || null))) ?? fallbackAccount[v.platform] ?? null,
      netOptions: options,
    };
  });
  const published = targets.map((t) => t.published_at).filter((d): d is Date => d instanceof Date).sort((a, b) => b.getTime() - a.getTime())[0];
  const owner = owners[0];
  return {
    postId,
    ownerId,
    status: post.status,
    scheduledAt: post.scheduled_at ? new Date(post.scheduled_at).toISOString() : null,
    publishedAt: published ? published.toISOString() : null,
    // Never the owner's e-mail address: a link viewer is a stranger.
    workspaceName: (owner?.workspace_name || owner?.name || "").trim().slice(0, 80) || null,
    firstComment: post.first_comment?.trim() ? post.first_comment : null,
    mediaUrls: shareMediaUrls(ownerId, post.media, origin),
    networks,
    captions: texts,
  };
}

/** Caption text per anchor target ("main" + networks with their own caption), to validate a new anchor. */
export async function shareCaptionTexts(postId: string, ownerId: string): Promise<Record<string, string> | null> {
  const posts = await query<{ caption: string }>("select caption from socialapp.scheduled_posts where id=$1 and user_id=$2", [postId, ownerId]);
  if (!posts[0]) return null;
  const targets = await query<{ platform: string; caption_override: string | null }>(
    "select platform, caption_override from socialapp.post_targets where post_id=$1 order by platform, id",
    [postId],
  );
  const known = targets.filter((t) => Object.hasOwn(PLATFORMS, t.platform));
  return captionViews(posts[0].caption ?? "", known.map((t) => ({ platform: t.platform, captionOverride: t.caption_override }))).texts;
}

// ---- Comments --------------------------------------------------------------------------------

type CommentRow = {
  id: string;
  parent_id: string | null;
  author_name: string;
  is_team: boolean;
  body: string;
  anchor_target: string | null;
  anchor_start: number | null;
  anchor_end: number | null;
  anchor_quote: string | null;
  resolved_at: Date | null;
  created_at: Date;
};

function toComment(r: CommentRow): ShareComment {
  const anchored = r.anchor_target !== null && r.anchor_start !== null && r.anchor_end !== null && r.anchor_quote !== null;
  return {
    id: r.id,
    parentId: r.parent_id,
    authorName: r.author_name,
    isTeam: r.is_team,
    body: r.body,
    anchor: anchored ? { target: r.anchor_target as string, start: r.anchor_start as number, end: r.anchor_end as number, quote: r.anchor_quote as string } : null,
    resolved: r.resolved_at !== null,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

/** All comments of one post, oldest first. Empty before migration 059. */
export async function listShareComments(postId: string): Promise<ShareComment[]> {
  try {
    const rows = await query<CommentRow>(
      `select id, parent_id, author_name, (author_user_id is not null) as is_team, body,
              anchor_target, anchor_start, anchor_end, anchor_quote, resolved_at, created_at
         from socialapp.post_share_comments where post_id = $1 order by created_at, id limit $2`,
      [postId, SHARE_COMMENTS_PER_POST],
    );
    return rows.map(toComment);
  } catch (err) {
    if (!isMissingShareSchema(err)) console.error("postShare: comments failed", err instanceof Error ? err.message : err);
    return [];
  }
}

export type NewShareComment = {
  postId: string;
  ownerId: string;
  parentId: string | null;
  /** The signed-in workspace member who wrote it, or null for an outside reviewer. */
  authorUserId: string | null;
  authorName: string;
  body: string;
  anchor: ShareAnchor | null;
};

export type AddCommentResult = { ok: true; id: string } | { ok: false; error: "parent" | "full" | "failed" };

/**
 * Stores an already-cleaned comment. A reply to a reply is attached to the thread's top comment (one
 * level only) and carries no anchor. The per-post cap is checked in the same statement as the insert.
 */
export async function addShareComment(c: NewShareComment): Promise<AddCommentResult> {
  try {
    let parentId: string | null = null;
    if (c.parentId !== null) {
      if (!isUuid(c.parentId)) return { ok: false, error: "parent" };
      const parents = await query<{ id: string; parent_id: string | null }>(
        "select id, parent_id from socialapp.post_share_comments where id=$1 and post_id=$2",
        [c.parentId, c.postId],
      );
      if (!parents[0]) return { ok: false, error: "parent" };
      parentId = parents[0].parent_id ?? parents[0].id;
    }
    const anchor = parentId ? null : c.anchor;
    const rows = await query<{ id: string }>(
      `insert into socialapp.post_share_comments
         (post_id, user_id, parent_id, author_user_id, author_name, body, anchor_target, anchor_start, anchor_end, anchor_quote)
       select $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text, $7::text, $8::int, $9::int, $10::text
        where (select count(*) from socialapp.post_share_comments where post_id = $1::uuid) < $11::int
       returning id`,
      [c.postId, c.ownerId, parentId, c.authorUserId, c.authorName, c.body, anchor?.target ?? null, anchor?.start ?? null, anchor?.end ?? null, anchor?.quote ?? null, SHARE_COMMENTS_PER_POST],
    );
    if (!rows[0]) return { ok: false, error: "full" };
    return { ok: true, id: rows[0].id };
  } catch (err) {
    if (!isMissingShareSchema(err)) console.error("postShare: add comment failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "failed" };
  }
}

/** Resolve / reopen a top-level comment of this post. Callers check workspace membership first. */
export async function setShareCommentResolved(postId: string, commentId: string, resolved: boolean, memberUserId: string): Promise<boolean> {
  if (!isUuid(commentId)) return false;
  try {
    const rows = await query<{ id: string }>(
      `update socialapp.post_share_comments
          set resolved_at = case when $3::boolean then now() else null end,
              resolved_by_user_id = case when $3::boolean then $4::uuid else null end
        where id = $1 and post_id = $2 and parent_id is null returning id`,
      [commentId, postId, resolved, memberUserId],
    );
    return rows.length > 0;
  } catch (err) {
    if (!isMissingShareSchema(err)) console.error("postShare: resolve failed", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Removes a comment (and its replies) of this post. Callers check workspace membership first. */
export async function deleteShareComment(postId: string, commentId: string): Promise<boolean> {
  if (!isUuid(commentId)) return false;
  try {
    const rows = await query<{ id: string }>("delete from socialapp.post_share_comments where id=$1 and post_id=$2 returning id", [commentId, postId]);
    return rows.length > 0;
  } catch (err) {
    if (!isMissingShareSchema(err)) console.error("postShare: delete failed", err instanceof Error ? err.message : err);
    return false;
  }
}

// ---- Notification hook -----------------------------------------------------------------------

export type ShareCommentEvent = { ownerUserId: string; postId: string; commentId: string; authorName: string; excerpt: string };

/**
 * NOTIFICATION HOOK. Called once for every NEW comment written by someone outside the workspace.
 * It deliberately does nothing yet: the in-app notifications slice plugs in here (create a
 * notification for the workspace owner / team). Keep it non-throwing and fast; the comment is
 * already saved when this runs.
 */
export async function onShareComment(event: ShareCommentEvent): Promise<void> {
  // Bell entry for the workspace (src/lib/notifications.ts; never throws).
  await addNotification(event.ownerUserId, {
    kind: "share_comment",
    title: `${event.authorName} commented on a shared post`,
    body: event.excerpt,
    href: `/app/publish?draft=${event.postId}`,
    dedupeKey: `share-comment:${event.commentId}`,
  });
}
