import { FB_GRAPH } from "@/lib/graphHost";

export type FacebookPagePost = {
  id: string;
  message: string;
  picture: string | null;
  permalink: string;
  created: string;
  reactions: number | null;
  comments: number | null;
  shares: number | null;
};

type GraphPost = {
  id: string;
  message?: string;
  full_picture?: string;
  permalink_url?: string;
  created_time: string;
  reactions?: { summary?: { total_count?: number } };
  comments?: { summary?: { total_count?: number } };
  shares?: { count?: number };
};

export class FacebookPageError extends Error {}
class FacebookPermissionError extends FacebookPageError {}

function belongsToPage(id: string, pageId: string) {
  return /^\d+_\d+$/.test(id) && id.startsWith(`${pageId}_`);
}

async function graph<T>(path: string, token: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${FB_GRAPH}/${path}`, {
    ...init, headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.error || !result) {
    const code = result?.error?.code;
    if (code === 190 || response.status === 401) {
      throw new FacebookPageError("Facebook access expired. Reconnect the Page in Settings.");
    }
    if (code === 10 || code === 200 || response.status === 403) {
      throw new FacebookPermissionError("Facebook denied access. Check your Page role and reconnect with the required permissions.");
    }
    throw new FacebookPageError(`Facebook could not complete the request (${code ?? response.status}). Refresh and check the Page.`);
  }
  return result;
}

export async function listFacebookPagePosts(pageId: string, token: string, includeUserContent: boolean, after?: string) {
  const fields = "id,message,created_time,permalink_url,full_picture,shares";
  const params = new URLSearchParams({
    fields: includeUserContent ? `${fields},reactions.limit(0).summary(true),comments.limit(0).summary(true)` : fields,
    limit: "15",
  });
  if (after && after.length <= 2048) params.set("after", after);
  const load = () => graph<{ data: GraphPost[]; paging?: { next?: string; cursors?: { after?: string } } }>(
    `${encodeURIComponent(pageId)}/posts?${params}`, token, { method: "GET" },
  );
  // A revoked optional grant must not hide the Page's own published content.
  const result = await load().catch((error) => {
    if (!includeUserContent || !(error instanceof FacebookPermissionError)) throw error;
    params.set("fields", fields);
    return load();
  });
  if (!Array.isArray(result.data)) throw new FacebookPageError("Facebook returned an invalid post list.");
  const posts: FacebookPagePost[] = result.data.filter((post) => belongsToPage(post.id, pageId)).map((post) => ({
    id: post.id,
    message: post.message ?? "",
    picture: post.full_picture?.startsWith("https://") ? post.full_picture : null,
    permalink: /^https:\/\/(?:www\.|m\.)?facebook\.com\//i.test(post.permalink_url ?? "")
      ? post.permalink_url! : `https://www.facebook.com/${post.id}`,
    created: post.created_time,
    reactions: post.reactions?.summary?.total_count ?? null,
    comments: post.comments?.summary?.total_count ?? null,
    shares: post.shares?.count ?? null,
  }));
  // Never pass Graph's paging URLs (which can contain credentials) to the browser.
  return { posts, limited: params.get("fields") === fields, next: result.paging?.next ? result.paging.cursors?.after : undefined };
}

export type FacebookChange = { kind: "edit"; message: string } | { kind: "delete" };

export async function changeFacebookPagePost(pageId: string, token: string, postId: string, change: FacebookChange) {
  if (!belongsToPage(postId, pageId)) throw new FacebookPageError("This post does not belong to the selected Page.");
  if (change.kind !== "delete" && (change.kind !== "edit" || typeof change.message !== "string" ||
      !change.message.trim() || change.message.length > 63206)) {
    throw new FacebookPageError("Enter a Facebook message of up to 63,206 characters.");
  }
  // Do not trust a submitted post id, including an id with a matching Page prefix.
  const post = await graph<{ id: string; from?: { id: string } }>(`${postId}?fields=id,from`, token, { method: "GET" });
  if (post.id !== postId || post.from?.id !== pageId) throw new FacebookPageError("Facebook could not verify the Page that authored this post.");
  const result = await graph<true | { success: boolean }>(postId, token, change.kind === "delete"
    ? { method: "DELETE" }
    : { method: "POST", body: new URLSearchParams({ message: change.message.trim() }) });
  if (result !== true && result.success !== true) throw new FacebookPageError("Facebook did not confirm this change. Refresh the Page before retrying.");
}
