"use server";

// Server actions of the public post preview (/share/<token>). Everything here is reachable by anyone
// on the internet who has (or guesses at) a link: every argument is treated as hostile, the token is
// re-resolved on every call, and member-only actions re-check workspace membership from the session.
import { headers } from "next/headers";
import {
  addShareComment,
  deleteShareComment,
  findShare,
  isUuid,
  listShareComments,
  onShareComment,
  setShareCommentResolved,
  shareCaptionTexts,
} from "@/lib/postShare";
import { clientIp, rateLimit, tooManyMessage } from "@/lib/rateLimit";
import { SHARE_COMMENT_MAX, cleanCommentBody, cleanDisplayName, commentExcerpt, validateAnchor, type ShareComment } from "@/lib/shareAnchors";
import { workspaceMember } from "./viewer";

export type ShareActionResult = { ok: true; comments: ShareComment[] } | { ok: false; error: string };

const GONE = "This preview link is no longer active.";

async function requestIp(): Promise<string> {
  try {
    return clientIp(await headers());
  } catch {
    return "unknown";
  }
}

/** Resolve / delete are member-only, but the endpoints are public: cap anonymous hammering per visitor. */
async function moderationLimit(): Promise<{ ok: false; error: string } | null> {
  const r = rateLimit(`share-moderate:ip:${await requestIp()}`, 60, 5 * 60_000);
  return r.ok ? null : { ok: false, error: tooManyMessage(r.retryAfterMs) };
}

export async function postShareComment(
  token: string,
  input: { body: string; name?: string; parentId?: string | null; anchor?: unknown },
): Promise<ShareActionResult> {
  const ip = await requestIp();
  // Per visitor: 20 comments in 5 minutes. Counted before any lookup, so it also slows token guessing.
  const perIp = rateLimit(`share-comment:ip:${ip}`, 20, 5 * 60_000);
  if (!perIp.ok) return { ok: false, error: tooManyMessage(perIp.retryAfterMs) };

  const share = await findShare(token);
  if (!share) return { ok: false, error: GONE };
  // Per link: 120 comments an hour, whoever posts them.
  const perLink = rateLimit(`share-comment:post:${share.postId}`, 120, 60 * 60_000);
  if (!perLink.ok) return { ok: false, error: "This post is getting a lot of comments right now. Please try again a little later." };

  if (typeof input !== "object" || input === null) return { ok: false, error: "Could not post the comment." };
  const body = cleanCommentBody(input.body);
  if (!body) {
    const tooLong = typeof input.body === "string" && input.body.trim().length > SHARE_COMMENT_MAX;
    return { ok: false, error: tooLong ? `Comments can be up to ${SHARE_COMMENT_MAX.toLocaleString("en-US")} characters.` : "Write a comment first." };
  }
  const member = await workspaceMember(share.ownerId);
  const authorName = member ? member.name : cleanDisplayName(input.name);
  if (!authorName) return { ok: false, error: "Add your name so the team knows who is commenting." };

  const parentId = input.parentId ?? null;
  if (parentId !== null && !isUuid(parentId)) return { ok: false, error: "That comment no longer exists." };

  let anchor = null;
  if (!parentId && input.anchor != null) {
    let captions: Record<string, string> | null;
    try {
      captions = await shareCaptionTexts(share.postId, share.ownerId);
    } catch {
      return { ok: false, error: "Could not post the comment. Please try again." };
    }
    if (!captions) return { ok: false, error: GONE };
    const checked = validateAnchor(input.anchor, captions);
    if (!checked.ok) {
      return {
        ok: false,
        error: checked.reason === "changed" ? "The post text changed since you opened this page. Reload it and select the text again." : "Could not attach the comment to that text. Select it again.",
      };
    }
    anchor = checked.anchor;
  }

  const saved = await addShareComment({ postId: share.postId, ownerId: share.ownerId, parentId, authorUserId: member?.userId ?? null, authorName, body, anchor });
  if (!saved.ok) {
    if (saved.error === "parent") return { ok: false, error: "That comment no longer exists." };
    if (saved.error === "full") return { ok: false, error: "This post has reached its comment limit." };
    return { ok: false, error: "Could not post the comment. Please try again." };
  }
  if (!member) {
    try {
      await onShareComment({ ownerUserId: share.ownerId, postId: share.postId, commentId: saved.id, authorName, excerpt: commentExcerpt(body) });
    } catch {
      // A notification problem must never fail the comment.
    }
  }
  return { ok: true, comments: await listShareComments(share.postId) };
}

/** Fresh comment list (the page polls this while it is open). */
export async function refreshShareComments(token: string): Promise<ShareActionResult> {
  const perIp = rateLimit(`share-refresh:ip:${await requestIp()}`, 120, 5 * 60_000);
  if (!perIp.ok) return { ok: false, error: tooManyMessage(perIp.retryAfterMs) };
  const share = await findShare(token);
  if (!share) return { ok: false, error: GONE };
  return { ok: true, comments: await listShareComments(share.postId) };
}

/** Resolve / reopen a thread. Workspace members only. */
export async function resolveShareComment(token: string, commentId: string, resolved: boolean): Promise<ShareActionResult> {
  const limited = await moderationLimit();
  if (limited) return limited;
  const share = await findShare(token);
  if (!share) return { ok: false, error: GONE };
  const member = await workspaceMember(share.ownerId);
  if (!member) return { ok: false, error: "Only the post's team can resolve comments." };
  if (!(await setShareCommentResolved(share.postId, commentId, resolved === true, member.userId))) {
    return { ok: false, error: "That comment no longer exists." };
  }
  return { ok: true, comments: await listShareComments(share.postId) };
}

/** Delete a comment and its replies. Workspace members only (moderation of a public comment box). */
export async function removeShareComment(token: string, commentId: string): Promise<ShareActionResult> {
  const limited = await moderationLimit();
  if (limited) return limited;
  const share = await findShare(token);
  if (!share) return { ok: false, error: GONE };
  const member = await workspaceMember(share.ownerId);
  if (!member) return { ok: false, error: "Only the post's team can delete comments." };
  await deleteShareComment(share.postId, commentId);
  return { ok: true, comments: await listShareComments(share.postId) };
}
