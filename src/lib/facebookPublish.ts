// Facebook Page publishing via the Graph API (self-contained logic; not wired into the publisher yet).
// Needs the 'pages_manage_posts' permission in the Meta Facebook Login for Business configuration
// (config_id); until the owner adds it, canPublishToFacebook() returns false and the publisher
// keeps Facebook disabled.

import { FB_GRAPH } from "@/lib/graphHost";
import { isUnconfirmedStatus } from "@/lib/publishErrorKinds";

export type FbMedia = { type: "image" | "video"; url: string };

export type FbPublishOutcome =
  | { ok: true; postId: string }
  | {
      ok: false;
      error: string;
      tokenDead: boolean;
      /** HTTP status when Facebook answered; 0 = no response. */
      status?: number;
      /** The call that creates the post got 500 / 502 / 504 or no answer: it may be live, never re-send automatically. */
      unconfirmed?: boolean;
    };

export const FB_PUBLISH_SCOPE = "pages_manage_posts";

/** True only for Facebook Login accounts whose saved scopes include pages_manage_posts. */
export function canPublishToFacebook(
  scopes: string[] | null | undefined,
  authType: string | null | undefined
): boolean {
  return (
    authType === "facebook_login" &&
    Array.isArray(scopes) &&
    scopes.includes(FB_PUBLISH_SCOPE)
  );
}

export type FacebookSourceAccount = {
  platform: string;
  status: string;
  auth_type: string | null;
  page_id: string | null;
  page_name: string | null;
  has_token: boolean;
  scopes: string[] | null;
};

/**
 * Facebook Page posting status from the user's accounts. Facebook publishing goes through an
 * Instagram account connected with Facebook Login (its Page token), so this is the ONE rule used
 * by both the composer (can I pick Facebook?) and Settings (what to show on the Facebook row).
 */
export function facebookPageStatus(accounts: FacebookSourceAccount[]): { ready: boolean; pageName: string | null } {
  const viaFacebook = accounts.filter((a) => a.platform === "instagram" && a.auth_type === "facebook_login" && a.page_id);
  const ready = viaFacebook.find((a) => a.status === "active" && a.has_token && canPublishToFacebook(a.scopes, a.auth_type));
  const named = ready ?? viaFacebook.find((a) => a.page_name) ?? accounts.find((a) => a.platform === "facebook" && a.page_name);
  return { ready: Boolean(ready), pageName: named?.page_name ?? null };
}

/**
 * Plan a Facebook post from the same media JSON shape the publisher uses
 * (array of { type: 'image' | 'video', url }; bad items are ignored).
 */
export function planFacebookPost(
  caption: string,
  media: unknown
):
  | { kind: "text" | "photo" | "album" | "video"; images: string[]; video: string | null }
  | { error: string } {
  const images: string[] = [];
  let video: string | null = null;
  if (Array.isArray(media)) {
    for (const item of media) {
      if (typeof item === "object" && item !== null) {
        const row = item as { type?: unknown; url?: unknown };
        if (row.type === "image" && typeof row.url === "string") images.push(row.url);
        else if (row.type === "video" && typeof row.url === "string" && video === null) {
          video = row.url;
        }
      }
    }
  }
  if (video !== null && images.length > 0) {
    return { error: "Facebook posts can have photos or one video, not both." };
  }
  if (video !== null) return { kind: "video", images: [], video };
  if (images.length === 1) return { kind: "photo", images, video: null };
  if (images.length > 10) return { error: "Facebook allows up to 10 photos per post." };
  if (images.length > 1) return { kind: "album", images, video: null };
  if (!caption.trim()) return { error: "Write a caption or add media." };
  return { kind: "text", images: [], video: null };
}

/** Replace the token in a message with '[token]' (same idea as cleanError in publisher.ts). */
function stripToken(message: string, token: string): string {
  const safe = token ? message.split(token).join("[token]") : message;
  return safe.slice(0, 500);
}

/** Read a non-2xx Graph response: error.message, and code 190 / HTTP 401 mean the token is dead. */
async function graphFailure(
  res: Response,
  token: string,
  /** The failed request was the one that creates the post (not an unpublished album photo). */
  creatingPost = false
): Promise<{ ok: false; error: string; tokenDead: boolean; status: number; unconfirmed?: boolean }> {
  let message = "";
  let code: number | undefined;
  let subcode: number | undefined;
  try {
    const data = (await res.json()) as { error?: { message?: unknown; code?: unknown; error_subcode?: unknown } };
    if (data && typeof data === "object" && data.error) {
      if (typeof data.error.message === "string") message = data.error.message;
      if (typeof data.error.code === "number") code = data.error.code;
      if (typeof data.error.error_subcode === "number") subcode = data.error.error_subcode;
    }
  } catch {
    // non-JSON body
  }
  // Keep Meta's error code in the text ("(#506) ...") so src/lib/publishErrors.ts can classify it.
  const text = message || `HTTP ${res.status}`;
  const withCode = code !== undefined && !text.includes(`(#${code})`) ? `(#${code}) ${text}` : text;
  return {
    ok: false,
    error: stripToken(subcode === undefined ? withCode : `${withCode} (subcode ${subcode})`, token),
    tokenDead: code === 190 || res.status === 401,
    status: res.status,
    ...(creatingPost && isUnconfirmedStatus(res.status) ? { unconfirmed: true } : {}),
  };
}

/**
 * Publish a post to a Facebook Page with a Page access token (facebook_login accounts).
 * The token goes in the form body, never in a logged URL. Never throws.
 */
export async function publishToFacebookPage(
  pageId: string,
  pageToken: string,
  caption: string,
  media: unknown,
  fetchImpl: typeof fetch = fetch
): Promise<FbPublishOutcome> {
  const plan = planFacebookPost(caption, media);
  if ("error" in plan) return { ok: false, error: plan.error, tokenDead: false };

  const base = `${FB_GRAPH}/${encodeURIComponent(pageId)}`;
  const form = (entries: Array<[string, string]>): URLSearchParams => {
    const body = new URLSearchParams();
    for (const [key, value] of entries) body.set(key, value);
    body.set("access_token", pageToken);
    return body;
  };
  const post = (path: string, entries: Array<[string, string]>) =>
    fetchImpl(`${base}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form(entries),
    });

  // Requests that create the post (everything except an album's unpublished photos).
  let creatingPost = false;
  const publish = (path: string, entries: Array<[string, string]>) => {
    creatingPost = true;
    return post(path, entries);
  };

  try {
    if (plan.kind === "text") {
      const res = await publish("/feed", [["message", caption]]);
      if (!res.ok) return graphFailure(res, pageToken, true);
      const data = (await res.json().catch(() => ({}))) as { post?: unknown; id?: unknown };
      const postId =
        typeof data.post === "string" ? data.post : typeof data.id === "string" ? data.id : null;
      return postId
        ? { ok: true, postId }
        : { ok: false, error: stripToken("Facebook feed post returned no id", pageToken), tokenDead: false };
    }

    if (plan.kind === "photo") {
      const res = await publish("/photos", [
        ["url", plan.images[0]],
        ["caption", caption],
        ["published", "true"],
      ]);
      if (!res.ok) return graphFailure(res, pageToken, true);
      const data = (await res.json().catch(() => ({}))) as { post_id?: unknown; id?: unknown };
      const postId =
        typeof data.post_id === "string"
          ? data.post_id
          : typeof data.id === "string"
            ? data.id
            : null;
      return postId
        ? { ok: true, postId }
        : { ok: false, error: stripToken("Facebook photo post returned no id", pageToken), tokenDead: false };
    }

    if (plan.kind === "album") {
      const ids: string[] = [];
      for (const url of plan.images) {
        const res = await post("/photos", [
          ["url", url],
          ["published", "false"],
        ]);
        if (!res.ok) return graphFailure(res, pageToken, false);
        const data = (await res.json().catch(() => ({}))) as { id?: unknown };
        if (typeof data.id !== "string") {
          return {
            ok: false,
            error: stripToken("Facebook album photo returned no id", pageToken),
            tokenDead: false,
          };
        }
        ids.push(data.id);
      }
      const entries: Array<[string, string]> = [["message", caption]];
      ids.forEach((id, i) => entries.push([`attached_media[${i}]`, JSON.stringify({ media_fbid: id })]));
      const res = await publish("/feed", entries);
      if (!res.ok) return graphFailure(res, pageToken, true);
      const data = (await res.json().catch(() => ({}))) as { post?: unknown; id?: unknown };
      const postId =
        typeof data.post === "string" ? data.post : typeof data.id === "string" ? data.id : null;
      return postId
        ? { ok: true, postId }
        : { ok: false, error: stripToken("Facebook album post returned no id", pageToken), tokenDead: false };
    }

    // video
    const res = await publish("/videos", [
      ["file_url", plan.video as string],
      ["description", caption],
    ]);
    if (!res.ok) return graphFailure(res, pageToken, true);
    const data = (await res.json().catch(() => ({}))) as { id?: unknown };
    const postId = typeof data.id === "string" ? data.id : null;
    return postId
      ? { ok: true, postId }
      : { ok: false, error: stripToken("Facebook video post returned no id", pageToken), tokenDead: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: stripToken(`Could not reach Facebook: ${message}`, pageToken),
      tokenDead: false,
      status: 0,
      ...(creatingPost ? { unconfirmed: true } : {}),
    };
  }
}

/**
 * A follow-up part as a comment under the Page post (POST /{post-id}/comments, needs
 * pages_manage_engagement). Text, optionally one image (attachment_url). Never throws.
 */
export async function commentOnFacebookPost(
  postId: string,
  pageToken: string,
  message: string,
  imageUrl?: string,
  fetchImpl: typeof fetch = fetch
): Promise<FbPublishOutcome> {
  if (!postId) return { ok: false, error: "Facebook comment needs the post it belongs to.", tokenDead: false };
  if (!message.trim() && !imageUrl) return { ok: false, error: "Write the comment first.", tokenDead: false };
  const body = new URLSearchParams();
  if (message.trim()) body.set("message", message.trim());
  if (imageUrl) body.set("attachment_url", imageUrl);
  body.set("access_token", pageToken);
  try {
    const res = await fetchImpl(`${FB_GRAPH}/${encodeURIComponent(postId)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!res.ok) return graphFailure(res, pageToken);
    const data = (await res.json().catch(() => ({}))) as { id?: unknown };
    return typeof data.id === "string"
      ? { ok: true, postId: data.id }
      : { ok: false, error: "Facebook comment returned no id", tokenDead: false };
  } catch (err) {
    return { ok: false, error: stripToken(`Could not reach Facebook: ${err instanceof Error ? err.message : String(err)}`, pageToken), tokenDead: false };
  }
}

/** Thrown by fetchFacebookPostInsights; `status` lets the insights job back off (429 / 5xx / 0). */
export class FacebookInsightsError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const n = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

/**
 * Page post fields (shares, reactions / comments summaries) plus the optional /insights rows
 * (post_impressions*, post_media_view, post_clicks) -> the common insights shape.
 */
export function parseFacebookPostInsights(fields: unknown, insights?: unknown): Record<string, number> | null {
  const f = (typeof fields === "object" && fields !== null ? fields : {}) as {
    shares?: { count?: unknown };
    reactions?: { summary?: { total_count?: unknown } };
    comments?: { summary?: { total_count?: unknown } };
  };
  const out: Record<string, number> = {};
  const likes = n(f.reactions?.summary?.total_count);
  const comments = n(f.comments?.summary?.total_count);
  const shares = n(f.shares?.count);
  if (likes !== undefined) out.likes = likes;
  if (comments !== undefined) out.comments = comments;
  if (shares !== undefined) out.shares = shares;
  // A post nobody shared has no "shares" field at all: that is a real zero once the post was read.
  if (likes !== undefined && shares === undefined) out.shares = 0;
  const rows = typeof insights === "object" && insights !== null ? (insights as { data?: unknown }).data : null;
  for (const row of Array.isArray(rows) ? (rows as { name?: unknown; values?: { value?: unknown }[] }[]) : []) {
    const v = n(Array.isArray(row?.values) ? row.values[0]?.value : undefined);
    if (v === undefined) continue;
    if (row.name === "post_impressions" || row.name === "post_media_view") out.impressions = Math.max(out.impressions ?? 0, v);
    else if (row.name === "post_clicks") out.clicks = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Stats for one Page post with the Page token. Shares need pages_read_engagement; reactions and
 * comments also need pages_read_user_content (without it only shares are read); views and clicks need read_insights (skipped quietly when missing).
 * Ask only for live metric names: Graph refuses the whole request over one retired name (post_impressions).
 * Null when the post is gone.
 */
export async function fetchFacebookPostInsights(postId: string, pageToken: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, number> | null> {
  const get = async (path: string): Promise<Response> => {
    try {
      return await fetchImpl(`${FB_GRAPH}/${path}`, { headers: { Authorization: `Bearer ${pageToken}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    } catch (err) {
      throw new FacebookInsightsError(0, stripToken(`Could not reach Facebook: ${err instanceof Error ? err.message : String(err)}`, pageToken));
    }
  };
  const id = encodeURIComponent(postId);
  let res = await get(`${id}?fields=shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)`);
  let sharesOnly = false;
  if (res.status === 400 || res.status === 403) {
    const basic = await get(`${id}?fields=shares`);
    if (basic.ok) {
      res = basic;
      sharesOnly = true;
    }
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    const failure = await graphFailure(res, pageToken);
    throw new FacebookInsightsError(res.status, failure.error);
  }
  let fields = await res.json().catch(() => null);
  // The post was read, so a missing "shares" is a real zero; likes and comments stay unknown.
  if (sharesOnly && fields) fields = { shares: fields.shares ?? { count: 0 } };
  let insights: unknown = null;
  const ins = await get(`${id}/insights?metric=post_media_view,post_clicks&period=lifetime`).catch(() => null);
  if (ins?.ok) insights = await ins.json().catch(() => null);
  return parseFacebookPostInsights(fields, insights);
}
