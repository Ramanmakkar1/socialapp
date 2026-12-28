// Server-only: the operations behind the REST public API (src/app/api/v1/**).
//
// Every function takes the API key owner's id and scopes every statement to it, so one key can
// never read or change another workspace's data. Writes go through the same library code as the
// app and the MCP server: savePostForUser (src/lib/savePost.ts), deletePostForUser / sharePostNow
// (src/lib/postMutations.ts), the media library (src/lib/mediaLibrary.ts) and nextQueueSlot. This
// file only parses input, shapes output and applies the draft-only key rule; it adds no rules of
// its own about what a valid post is.
import { coversOf } from "@/lib/videoCover";
import { parseRepeatRule, repeatInputError, type RepeatRule } from "@/lib/repeatPosts";
import { parseThread, threadInputError } from "@/lib/threadParts";
import { query } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { buildContactQuery } from "@/lib/contactsQuery";
import { analyticsSummary, connectedChannels } from "@/lib/mcp";
import { getAssets, listAssets, viewOf, type MediaAsset } from "@/lib/mediaLibrary";
import { planForUser, scheduledPostLimitError } from "@/lib/planLimits";
import type { PlatformId } from "@/lib/platforms";
import { deletePostForUser, sharePostNow, UUID_RE } from "@/lib/postMutations";
import { ApiError, invalid, notFound, paged, type ApiContext, type Page, type Paged, type StoredReply } from "@/lib/restApi";
import { ALLOWED_PLATFORMS, nextQueueSlot, savePostForUser, type SavePostInput } from "@/lib/savePost";
import { API_TIKTOK_OPTIONS, forceTikTokInbox } from "@/lib/networks/options";

const NETWORKS = ALLOWED_PLATFORMS as readonly string[];
const iso = (v: Date | string | null | undefined): string | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const DRAFT_ONLY_NOTE =
  "This API key is draft-only, so the post was saved as a draft. The account owner reviews and schedules it in Poskoo (Calendar → Drafts). To schedule or publish through the API, create a key with \"Allow publishing\".";

// ---- me -------------------------------------------------------------------------------------------

export async function getMe(api: ApiContext) {
  const rows = await query<{ row: { id: string; email?: string | null; name?: string | null; workspace_name?: string | null } }>(
    "select to_jsonb(u) as row from socialapp.users u where u.id=$1",
    [api.userId],
  );
  const u = rows[0]?.row;
  if (!u) throw notFound("The owner of this API key no longer exists.");
  const email = u.email ?? null;
  return {
    user: { id: u.id, email, name: u.name ?? null },
    // An API key acts on its owner's own workspace.
    workspace: { id: u.id, name: (u.workspace_name || u.name || (email ? email.split("@")[0] : "") || "Workspace").trim() },
    plan: await planForUser(api.userId),
    key: { canPublish: api.canPublish, mode: api.canPublish ? "publish" : "draft_only" },
  };
}

// ---- channels -------------------------------------------------------------------------------------

export type Channel = {
  id: string;
  network: string;
  name: string | null;
  handle: string | null;
  status: string;
  needsReconnect: boolean;
  connectedAt: string | null;
};

type AccountRow = {
  id: string;
  platform: string;
  username: string | null;
  status: string;
  page_name: string | null;
  auth_type: string | null;
  page_id: string | null;
  created_at: Date | string | null;
};

/** The key owner's connected accounts. A Facebook Page is listed under the Instagram (Facebook login) account that holds it, with the same id. */
export async function listChannels(userId: string): Promise<Channel[]> {
  const out: Channel[] = [];
  try {
    const rows = await query<AccountRow>(
      "select a.id, a.platform, a.username, a.status, to_jsonb(a)->>'page_name' as page_name, to_jsonb(a)->>'auth_type' as auth_type, to_jsonb(a)->>'page_id' as page_id, a.created_at from socialapp.social_accounts a where a.user_id=$1 order by a.platform, a.created_at",
      [userId],
    );
    for (const r of rows) {
      const base = { id: r.id, status: r.status, needsReconnect: r.status !== "active", connectedAt: iso(r.created_at) };
      out.push({ ...base, network: r.platform, name: r.username ?? r.page_name ?? null, handle: r.username });
      if (r.platform === "instagram" && r.auth_type === "facebook_login" && r.page_id) {
        out.push({ ...base, network: "facebook", name: r.page_name ?? "Facebook Page", handle: null });
      }
    }
  } catch {
    // social_accounts missing: nothing to list.
  }
  try {
    const yt = await query<{ id: string; title: string | null; status: string; created_at: Date | string | null }>(
      "select id, title, status, created_at from socialapp.youtube_channels where user_id=$1 order by updated_at desc",
      [userId],
    );
    for (const r of yt) {
      out.push({ id: r.id, network: "youtube", name: r.title, handle: null, status: r.status, needsReconnect: r.status !== "active", connectedAt: iso(r.created_at) });
    }
  } catch {
    // youtube_channels missing: nothing to list.
  }
  return out;
}

/** Next posting-schedule slot for the channel's network (the same lookup "Add to queue" uses). */
export async function channelNextSlot(userId: string, channelId: string, network: string | null) {
  if (!UUID_RE.test(channelId)) throw notFound("Channel not found.");
  if (network !== null && !NETWORKS.includes(network)) throw invalid(`network must be one of: ${NETWORKS.join(", ")}.`);
  const channel = (await listChannels(userId)).find((c) => c.id === channelId && (network === null || c.network === network));
  if (!channel) throw notFound("Channel not found.");
  const slot = await nextQueueSlot(userId, [channel.network as PlatformId]);
  return {
    channelId: channel.id,
    network: channel.network,
    nextSlot: slot ? slot.toISOString() : null,
    ...(slot ? {} : { note: "No posting schedule is set for this network. Set one in Poskoo (Settings → Channels)." }),
  };
}

// ---- posts: read ----------------------------------------------------------------------------------

export const POST_STATUSES = ["draft", "scheduled", "pending_approval", "publishing", "published", "failed"] as const;

type MediaJson = { type?: string; url?: string; alt?: string; thumb?: string };
type PostRow = {
  id: string;
  caption: string;
  status: string;
  scheduled_at: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  media: MediaJson[] | null;
  first_comment?: string | null;
  ig_format?: string | null;
  dm_rule_id?: string | null;
  tags?: string[] | null;
  thread?: unknown;
  repeat_rule?: unknown;
  repeat_parent_id?: string | null;
  shorten_links?: boolean | null;
};
type TargetRow = {
  id: string;
  platform: string;
  status: string;
  caption_override: string | null;
  external_post_id?: string | null;
  error?: string | null;
  error_kind?: string | null;
  warning?: string | null;
  published_at?: string | null;
  attempt_count?: number | null;
  next_retry_at?: string | null;
  social_account_id?: string | null;
  youtube_channel_id?: string | null;
  account_locked?: boolean | null;
  yt_metadata?: { title?: string; tags?: string[]; privacy?: string; shorts?: boolean; madeForKids?: boolean | null } | null;
  net_options?: Record<string, unknown> | null;
};

const mediaOut = (media: MediaJson[] | null | undefined) =>
  (Array.isArray(media) ? media : [])
    .filter((m) => typeof m?.url === "string" && m.url !== "")
    .map((m) => ({ type: m.type === "video" ? "video" : "image", url: m.url as string, alt: m.alt ?? null }));

function postOut(p: PostRow) {
  return {
    id: p.id,
    status: p.status,
    caption: p.caption,
    scheduledAt: iso(p.scheduled_at),
    createdAt: iso(p.created_at),
    updatedAt: iso(p.updated_at),
    firstComment: p.first_comment ?? null,
    tags: Array.isArray(p.tags) ? p.tags : [],
    instagramFormat: p.ig_format === "story" ? "story" : "feed",
    media: mediaOut(p.media),
    // Extra parts sent after the main post (thread replies / follow-up comments), in order.
    thread: parseThread(p.thread).map((part) => ({ text: part.text, delayMinutes: part.delayMinutes })),
    repeat: parseRepeatRule(p.repeat_rule),
    // Set on the later posts of a repeat: the id of the first post of the series.
    repeatOf: p.repeat_parent_id ?? null,
    shortenLinks: typeof p.shorten_links === "boolean" ? p.shorten_links : null,
  };
}

type FollowupRow = { target_id: string; idx: number; status: string; external_id: string | null; error: string | null; published_at: string | null };

/** How each thread part did on each target (empty when the post has no thread or the network takes none). */
async function threadPartsByTarget(userId: string, postId: string): Promise<Map<string, unknown[]>> {
  const out = new Map<string, unknown[]>();
  let rows: FollowupRow[] = [];
  try {
    rows = await query<FollowupRow>(
      `select f.target_id, f.idx, f.status, f.external_id, f.error, f.published_at
       from socialapp.post_target_followups f join socialapp.post_targets t on t.id = f.target_id
       join socialapp.scheduled_posts p on p.id = t.post_id where t.post_id=$1 and p.user_id=$2 order by f.target_id, f.idx`,
      [postId, userId],
    );
  } catch {
    // migration 070 not applied yet: no thread parts
  }
  for (const r of rows) {
    const list = out.get(r.target_id) ?? [];
    list.push({ index: r.idx, status: r.status, remotePostId: r.external_id ?? null, publishedAt: iso(r.published_at), error: r.error ?? null });
    out.set(r.target_id, list);
  }
  return out;
}

function targetOut(t: TargetRow) {
  const remote = t.external_post_id ?? null;
  return {
    id: t.id,
    network: t.platform,
    channelId: t.social_account_id ?? t.youtube_channel_id ?? null,
    status: t.status,
    captionOverride: t.caption_override ?? null,
    options: t.platform === "youtube" ? t.yt_metadata ?? null : t.net_options ?? null,
    remotePostId: remote,
    // Poskoo stores the network's post id; a link is returned only when the network gave one.
    remoteUrl: remote && /^https:\/\//i.test(remote) ? remote : null,
    publishedAt: iso(t.published_at),
    error: t.error ? { message: t.error, kind: t.error_kind ?? null } : null,
    warning: t.warning ?? null,
    attempts: typeof t.attempt_count === "number" ? t.attempt_count : 0,
    nextRetryAt: iso(t.next_retry_at),
  };
}

async function loadPost(userId: string, postId: string): Promise<{ post: PostRow; targets: TargetRow[] }> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) throw notFound("Post not found.");
  // to_jsonb(row): columns from later migrations (tags, net_options, …) are simply absent when missing.
  const rows = await query<{ row: PostRow }>(
    "select to_jsonb(p) as row from socialapp.scheduled_posts p where p.id=$1 and p.user_id=$2",
    [postId, userId],
  );
  if (!rows[0]) throw notFound("Post not found.");
  // Ownership was checked on the post row above; the join repeats it so this statement is scoped by itself too.
  const targets = await query<{ row: TargetRow }>(
    "select to_jsonb(t) as row from socialapp.post_targets t join socialapp.scheduled_posts p on p.id = t.post_id where t.post_id=$1 and p.user_id=$2 order by t.platform, t.id",
    [postId, userId],
  );
  return { post: rows[0].row, targets: targets.map((t) => t.row) };
}

export async function getPost(userId: string, postId: string) {
  const { post, targets } = await loadPost(userId, postId);
  const parts = parseThread(post.thread).length > 0 ? await threadPartsByTarget(userId, postId) : new Map<string, unknown[]>();
  return { ...postOut(post), targets: targets.map((t) => ({ ...targetOut(t), threadParts: parts.get(t.id) ?? [] })) };
}

function dateParam(params: URLSearchParams, name: string): string | null {
  const raw = params.get(name);
  if (raw === null || raw === "") return null;
  const ok = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2}))?$/.test(raw);
  const d = ok ? new Date(raw) : null;
  if (!d || Number.isNaN(d.getTime())) throw invalid(`${name} must be a date (2026-12-01) or an ISO 8601 time (2026-12-01T09:00:00Z).`);
  return d.toISOString();
}

export async function listPosts(userId: string, params: URLSearchParams, page: Page): Promise<Paged<unknown>> {
  const where = ["p.user_id=$1"];
  const args: unknown[] = [userId];
  const add = (value: unknown) => `$${args.push(value)}`;

  const status = params.get("status");
  if (status) {
    if (!(POST_STATUSES as readonly string[]).includes(status)) throw invalid(`status must be one of: ${POST_STATUSES.join(", ")}.`);
    where.push(`p.status=${add(status)}`);
  }
  const from = dateParam(params, "from");
  const to = dateParam(params, "to");
  if (from && to && from >= to) throw invalid("from must be before to.");
  if (from) where.push(`coalesce(p.scheduled_at, p.created_at) >= ${add(from)}::timestamptz`);
  if (to) where.push(`coalesce(p.scheduled_at, p.created_at) < ${add(to)}::timestamptz`);

  const network = params.get("network");
  if (network) {
    if (!NETWORKS.includes(network)) throw invalid(`network must be one of: ${NETWORKS.join(", ")}.`);
    where.push(`exists (select 1 from socialapp.post_targets f where f.post_id=p.id and f.platform=${add(network)})`);
  }
  const channel = params.get("channel");
  if (channel) {
    const mine = UUID_RE.test(channel) ? (await listChannels(userId)).filter((c) => c.id === channel) : [];
    if (mine.length === 0) throw invalid("channel must be the id of one of this account's channels (GET /api/v1/channels).");
    // Targets pinned to that account, or unpinned targets on its network (they go to the oldest active account).
    const id = add(channel);
    const nets = add(mine.map((c) => c.network));
    where.push(
      `exists (select 1 from socialapp.post_targets f where f.post_id=p.id and (to_jsonb(f)->>'social_account_id'=${id} or to_jsonb(f)->>'youtube_channel_id'=${id} or (to_jsonb(f)->>'social_account_id' is null and to_jsonb(f)->>'youtube_channel_id' is null and f.platform = any(${nets}::text[]))))`,
    );
  }
  const tag = (params.get("tag") ?? "").trim().replace(/^#+/, "");
  if (tag) {
    if (tag.length > 50) throw invalid("tag must be 50 characters or fewer.");
    where.push(
      `exists (select 1 from jsonb_array_elements_text(coalesce(to_jsonb(p)->'tags', '[]'::jsonb)) x(tag) where lower(x.tag)=lower(${add(tag)}))`,
    );
  }

  const limit = add(page.limit + 1);
  const offset = add(page.offset);
  const rows = await query<{ row: PostRow; networks: string[] | null }>(
    `select to_jsonb(p) as row,
       coalesce(array_agg(distinct t.platform) filter (where t.platform is not null), '{}') as networks
     from socialapp.scheduled_posts p
     left join socialapp.post_targets t on t.post_id = p.id
     where ${where.join(" and ")}
     group by p.id
     order by coalesce(p.scheduled_at, p.created_at) desc, p.id desc
     limit ${limit} offset ${offset}`,
    args,
  );
  return paged(
    rows.map((r) => ({ ...postOut(r.row), networks: r.networks ?? [] })),
    page,
  );
}

// ---- posts: write ---------------------------------------------------------------------------------

type Body = Record<string, unknown>;
const has = (body: Body, key: string) => body[key] !== undefined && body[key] !== null;

function textField(body: Body, key: string): string | undefined {
  if (!has(body, key)) return undefined;
  if (typeof body[key] !== "string") throw invalid(`${key} must be text.`);
  return body[key] as string;
}

function networksField(body: Body): PlatformId[] | undefined {
  if (!has(body, "networks")) return undefined;
  const raw = body.networks;
  if (!Array.isArray(raw) || raw.length === 0) throw invalid("networks must be a non-empty list of network ids.");
  const out: PlatformId[] = [];
  for (const n of raw) {
    if (typeof n !== "string" || !NETWORKS.includes(n)) throw invalid(`networks must be any of: ${NETWORKS.join(", ")}.`);
    if (!out.includes(n as PlatformId)) out.push(n as PlatformId);
  }
  return out;
}

function networkMap(body: Body, key: string): Record<string, unknown> | undefined {
  if (!has(body, key)) return undefined;
  const raw = body[key];
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid(`${key} must be an object keyed by network id.`);
  for (const k of Object.keys(raw as object)) if (!NETWORKS.includes(k)) throw invalid(`${key} has an unknown network: ${k}.`);
  return raw as Record<string, unknown>;
}

function accountsField(body: Body): Record<string, string[]> | undefined {
  const raw = networkMap(body, "accounts");
  if (!raw) return undefined;
  const out: Record<string, string[]> = {};
  for (const [network, ids] of Object.entries(raw)) {
    if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== "string" || !UUID_RE.test(id))) {
      throw invalid(`accounts.${network} must be a non-empty list of channel ids (GET /api/v1/channels).`);
    }
    out[network] = ids as string[];
  }
  return out;
}

function captionsField(body: Body): Record<string, string> | undefined {
  const raw = networkMap(body, "captions");
  if (!raw) return undefined;
  for (const [k, v] of Object.entries(raw)) if (typeof v !== "string") throw invalid(`captions.${k} must be text.`);
  return raw as Record<string, string>;
}

function tagsField(body: Body): string[] | undefined {
  if (!has(body, "tags")) return undefined;
  if (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== "string")) throw invalid("tags must be a list of text tags.");
  return body.tags as string[];
}

function scheduledAtField(body: Body): string | null | undefined {
  if (body.scheduledAt === undefined) return undefined;
  if (body.scheduledAt === null) return null;
  const raw = body.scheduledAt;
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(raw) || Number.isNaN(new Date(raw).getTime())) {
    throw invalid("scheduledAt must be an ISO 8601 time with a time zone, like 2026-12-01T09:00:00Z.");
  }
  return new Date(raw).toISOString();
}

const MODES = ["draft", "schedule", "queue", "now"] as const;
export type PostMode = (typeof MODES)[number];

function modeField(body: Body): PostMode | undefined {
  if (!has(body, "mode")) return undefined;
  if (typeof body.mode !== "string" || !(MODES as readonly string[]).includes(body.mode)) throw invalid(`mode must be one of: ${MODES.join(", ")}.`);
  return body.mode as PostMode;
}

/** thread: undefined = not sent; [] (or null) = no thread. */
export function threadField(body: Body): unknown[] | undefined {
  if (body.thread === undefined) return undefined;
  const problem = threadInputError(body.thread);
  if (problem) throw invalid(problem);
  return body.thread === null ? [] : (body.thread as unknown[]);
}

/** repeat: undefined = not sent; null = does not repeat. */
export function repeatField(body: Body): RepeatRule | null | undefined {
  if (body.repeat === undefined) return undefined;
  const problem = repeatInputError(body.repeat);
  if (problem) throw invalid(problem);
  return parseRepeatRule(body.repeat);
}

/** shortenLinks: undefined = not sent; null = follow the Settings default. */
export function shortenLinksField(body: Body): boolean | null | undefined {
  if (body.shortenLinks === undefined) return undefined;
  if (body.shortenLinks !== null && typeof body.shortenLinks !== "boolean") throw invalid("shortenLinks must be true, false or null (null = use the Settings default).");
  return body.shortenLinks as boolean | null;
}

function igFormatField(body: Body): "feed" | "story" | undefined {
  if (!has(body, "instagramFormat")) return undefined;
  if (body.instagramFormat !== "feed" && body.instagramFormat !== "story") throw invalid("instagramFormat must be feed or story.");
  return body.instagramFormat;
}

type YouTubeFields = { title?: string; tags?: string[]; privacy?: "public" | "unlisted" | "private"; shorts?: boolean; madeForKids?: boolean };

function youtubeField(body: Body): YouTubeFields | undefined {
  if (!has(body, "youtube")) return undefined;
  const raw = body.youtube;
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid("youtube must be an object: { title, tags, privacy, shorts, madeForKids }.");
  const y = raw as Body;
  const out: YouTubeFields = {};
  if (has(y, "title")) {
    if (typeof y.title !== "string") throw invalid("youtube.title must be text.");
    out.title = y.title;
  }
  if (has(y, "tags")) {
    if (!Array.isArray(y.tags) || y.tags.some((t) => typeof t !== "string")) throw invalid("youtube.tags must be a list of text tags.");
    out.tags = y.tags as string[];
  }
  if (has(y, "privacy")) {
    if (y.privacy !== "public" && y.privacy !== "unlisted" && y.privacy !== "private") throw invalid("youtube.privacy must be public, unlisted or private.");
    out.privacy = y.privacy;
  }
  if (has(y, "shorts")) {
    if (typeof y.shorts !== "boolean") throw invalid("youtube.shorts must be true or false.");
    out.shorts = y.shorts;
  }
  if (has(y, "madeForKids")) {
    if (typeof y.madeForKids !== "boolean") throw invalid("youtube.madeForKids must be true or false.");
    out.madeForKids = y.madeForKids;
  }
  return out;
}

/**
 * `media`: up to 10 items in post order, each a library asset (`{ "assetId": "…" }`, this account's
 * library only) or a public https link (`"https://…/a.jpg"` or `{ "url": "…", "alt": "…" }`). Links are
 * validated by savePostForUser exactly like the composer's.
 */
async function mediaField(userId: string, body: Body): Promise<{ urls: string[]; alts: Record<string, string> } | undefined> {
  if (!has(body, "media")) return undefined;
  const raw = body.media;
  if (!Array.isArray(raw)) throw invalid("media must be a list.");
  if (raw.length > 10) throw invalid("Up to 10 media items per post.");
  const items: ({ assetId: string } | { url: string; alt?: string })[] = [];
  for (const m of raw) {
    if (typeof m === "string") items.push({ url: m.trim() });
    else if (m && typeof m === "object" && typeof (m as Body).assetId === "string") items.push({ assetId: (m as { assetId: string }).assetId });
    else if (m && typeof m === "object" && typeof (m as Body).url === "string") {
      const alt = (m as Body).alt;
      if (alt !== undefined && alt !== null && typeof alt !== "string") throw invalid("media alt must be text.");
      items.push({ url: ((m as Body).url as string).trim(), ...(typeof alt === "string" ? { alt } : {}) });
    } else throw invalid('Each media item must be an https link, { "url": "…" } or { "assetId": "…" }.');
  }
  const ids = items.flatMap((i) => ("assetId" in i ? [i.assetId] : []));
  // getAssets is scoped to the owner: another workspace's asset id is simply "not found".
  const assets: MediaAsset[] = ids.length > 0 ? await getAssets(userId, ids) : [];
  const missing = ids.filter((id) => !assets.some((a) => a.id === id));
  if (missing.length > 0) throw invalid(`Media not found in this account's library: ${missing.join(", ")}`);
  const urls: string[] = [];
  const alts: Record<string, string> = {};
  for (const item of items) {
    if ("assetId" in item) {
      const view = viewOf(assets.find((a) => a.id === item.assetId)!, BRAND.url);
      if (!view.url) throw new ApiError(503, "unavailable", "Media links are not configured on this server.");
      urls.push(view.url);
      if (view.alt) alts[view.url] = view.alt;
    } else if (item.url) {
      urls.push(item.url);
      if (item.alt) alts[item.url] = item.alt;
    }
  }
  return { urls, alts };
}

/** savePostForUser refusals: 409 when the post moved on (publishing), otherwise 422 with the app's own message. */
function saveError(message: string): ApiError {
  if (/no longer be edited|about to publish|already started/i.test(message)) return new ApiError(409, "conflict", message);
  if (/wasn't found/i.test(message)) return notFound("Post not found.");
  return new ApiError(422, "unprocessable", message);
}

const publishNotAllowed = (message: string) => new ApiError(403, "publish_not_allowed", message);

/** "now": the post is saved as scheduled a moment ahead (it passes every scheduling check), then made due with the app's "Share now". */
const NOW_LEAD_MS = 2 * 60_000;

async function shareNow(userId: string, postId: string): Promise<string | null> {
  const shared = await sharePostNow(postId, userId, (now) => scheduledPostLimitError(userId, now, postId));
  return shared.ok ? null : `Could not publish immediately (${shared.error}) The post stays scheduled a couple of minutes from now.`;
}

export async function createPost(api: ApiContext, body: Body): Promise<StoredReply> {
  const userId = api.userId;
  const caption = (textField(body, "caption") ?? "").trim();
  if (!caption) throw invalid("caption is required.");
  const networks = networksField(body);
  const accounts = accountsField(body);
  const captions = captionsField(body) ?? {};
  const tags = tagsField(body);
  const firstComment = textField(body, "firstComment");
  const networkOptions = networkMap(body, "networkOptions");
  const youtube = youtubeField(body);
  const igFormat = igFormatField(body);
  const thread = threadField(body);
  const repeat = repeatField(body);
  const shortenLinks = shortenLinksField(body);
  const scheduledAtIn = scheduledAtField(body) ?? null;
  const requestedMode: PostMode = modeField(body) ?? (scheduledAtIn ? "schedule" : "draft");
  if (requestedMode === "schedule" && !scheduledAtIn) throw invalid("scheduledAt is required when mode is schedule (use mode queue for the next free slot).");
  const media = await mediaField(userId, body);

  // Networks: the requested ones, else the ones accounts were picked for, else every connected channel.
  const platforms = networks ?? (accounts ? (Object.keys(accounts) as PlatformId[]) : await connectedChannels(userId));
  if (platforms.length === 0) throw new ApiError(422, "unprocessable", "No connected channel. Connect one in Poskoo Settings first, or pass networks.");
  for (const n of Object.keys(accounts ?? {})) {
    if (!platforms.includes(n as PlatformId)) throw invalid(`accounts.${n} is set but ${n} is not in networks.`);
  }

  // Draft-only keys never schedule, queue or publish: whatever was asked for is saved as a draft.
  const mode: PostMode = api.canPublish ? requestedMode : "draft";
  let scheduledAt: string | null = scheduledAtIn;
  if (mode === "now") scheduledAt = new Date(Date.now() + NOW_LEAD_MS).toISOString();
  else if (mode === "queue") scheduledAt = null;
  else if (mode === "draft" && !scheduledAt && requestedMode === "queue") {
    // A draft made from a "queue" request still gets its planned time (the next slot), like MCP create_post.
    scheduledAt = (await nextQueueSlot(userId, platforms))?.toISOString() ?? null;
  }

  const overrides: Partial<Record<string, string>> = {};
  for (const [k, v] of Object.entries(captions)) if (platforms.includes(k as PlatformId) && v.trim()) overrides[k] = v;
  const apiNetOptions = forceTikTokInbox(platforms, networkOptions);
  const input: SavePostInput = {
    caption,
    platforms,
    overrides,
    scheduledAt,
    mode: mode === "now" ? "schedule" : mode,
    mediaUrls: media?.urls ?? [],
    ...(media && Object.keys(media.alts).length ? { mediaAlts: media.alts } : {}),
    ...(firstComment !== undefined ? { firstComment } : {}),
    ...(tags ? { tags } : {}),
    ...(igFormat ? { igFormat } : {}),
    // TikTok from the API is always an inbox draft the creator finishes in TikTok (Content Sharing Guidelines).
    ...(apiNetOptions ? { netOptions: apiNetOptions } : {}),
    ...(accounts ? { accounts } : {}),
    ...(thread ? { thread } : {}),
    ...(repeat !== undefined ? { repeat } : {}),
    ...(shortenLinks !== undefined ? { shortenLinks } : {}),
    ...(platforms.includes("youtube")
      ? {
          ytTitle: youtube?.title ?? caption.slice(0, 100),
          ...(youtube?.tags ? { ytTags: youtube.tags } : {}),
          ...(youtube?.privacy ? { ytPrivacy: youtube.privacy } : {}),
          ...(youtube?.shorts !== undefined ? { ytShorts: youtube.shorts } : {}),
          ...(youtube?.madeForKids !== undefined ? { ytMadeForKids: youtube.madeForKids } : {}),
        }
      : {}),
  };
  const result = await savePostForUser(userId, input);
  if (!result.ok) throw saveError(result.error);
  const note = mode === "now" ? await shareNow(userId, result.id) : null;
  const draftOnly = !api.canPublish;
  return {
    status: 201,
    body: {
      ...(await getPost(userId, result.id)),
      requestedMode,
      // True when the key is draft-only: the post is a draft whatever mode was asked for.
      draftOnly,
      needsApproval: draftOnly,
      ...(draftOnly ? { note: DRAFT_ONLY_NOTE } : note ? { note } : {}),
    },
  };
}

export async function updatePost(api: ApiContext, postId: string, body: Body) {
  const userId = api.userId;
  const networks = networksField(body);
  const accountsIn = accountsField(body);
  const captions = captionsField(body) ?? {};
  const tags = tagsField(body);
  const firstComment = textField(body, "firstComment");
  const captionIn = textField(body, "caption");
  const networkOptions = networkMap(body, "networkOptions");
  const youtube = youtubeField(body);
  const igFormat = igFormatField(body);
  const thread = threadField(body);
  const repeat = repeatField(body);
  const shortenLinks = shortenLinksField(body);
  const scheduledAtIn = scheduledAtField(body);
  const mode = modeField(body);

  const { post, targets } = await loadPost(userId, postId);
  // Same guard as the app: only a draft or a scheduled post that has not started publishing can change.
  if (post.status !== "draft" && post.status !== "scheduled") {
    throw new ApiError(409, "conflict", `This post is ${post.status} and can't be edited.`);
  }
  if (!api.canPublish && post.status !== "draft") {
    throw publishNotAllowed("This API key can edit drafts only. Edit scheduled posts in Poskoo, or use a key with \"Allow publishing\".");
  }
  if (!api.canPublish && mode !== undefined && mode !== "draft") {
    throw publishNotAllowed("This API key can't schedule or publish posts. The owner approves drafts in Poskoo (Calendar → Drafts).");
  }
  const media = await mediaField(userId, body);

  const platforms = networks ?? (targets.map((t) => t.platform).filter((p, i, all) => NETWORKS.includes(p) && all.indexOf(p) === i) as PlatformId[]);
  for (const n of Object.keys(accountsIn ?? {})) {
    if (!platforms.includes(n as PlatformId)) throw invalid(`accounts.${n} is set but ${n} is not one of the post's networks.`);
  }
  // Start from what is stored, then apply the changes.
  const overrides: Partial<Record<string, string>> = {};
  const netOptions: Record<string, unknown> = {};
  const accounts: Record<string, string[]> = {};
  let yt: TargetRow["yt_metadata"] = null;
  for (const t of targets) {
    if (t.caption_override !== null && t.caption_override !== undefined) overrides[t.platform] = t.caption_override;
    if (t.net_options) netOptions[t.platform] = t.net_options;
    if (t.platform === "youtube" && t.yt_metadata) yt = t.yt_metadata;
    const picked = t.account_locked ? t.social_account_id ?? t.youtube_channel_id : null;
    if (picked) (accounts[t.platform] ??= []).push(picked);
  }
  for (const [k, v] of Object.entries(captions)) {
    if (v.trim()) overrides[k] = v;
    else delete overrides[k]; // "" drops the override
  }
  Object.assign(netOptions, networkOptions ?? {});
  // TikTok edited through the API goes to the creator's TikTok inbox, never Direct Post.
  if (platforms.includes("tiktok")) netOptions.tiktok = { ...API_TIKTOK_OPTIONS };
  Object.assign(accounts, accountsIn ?? {});
  for (const k of Object.keys(overrides)) if (!platforms.includes(k as PlatformId)) delete overrides[k];
  for (const k of Object.keys(accounts)) if (!platforms.includes(k as PlatformId)) delete accounts[k];

  const nextMode: PostMode = mode ?? (post.status === "scheduled" ? "schedule" : "draft");
  let scheduledAt: string | null = scheduledAtIn !== undefined ? scheduledAtIn : iso(post.scheduled_at);
  if (nextMode === "now") scheduledAt = new Date(Date.now() + NOW_LEAD_MS).toISOString();
  else if (nextMode === "queue") scheduledAt = null;
  else if (nextMode === "schedule" && !scheduledAt) throw invalid("scheduledAt is required to schedule this post (or use mode queue for the next free slot).");

  const caption = captionIn !== undefined ? captionIn.trim() : post.caption;
  const storedMedia = mediaOut(post.media);
  const storedAlts: Record<string, string> = {};
  for (const m of storedMedia) if (m.alt) storedAlts[m.url] = m.alt;
  const input: SavePostInput = {
    draftId: post.id,
    caption,
    platforms,
    overrides,
    scheduledAt,
    mode: nextMode === "now" ? "schedule" : nextMode,
    mediaUrls: media ? media.urls : storedMedia.map((m) => m.url),
    mediaAlts: media ? media.alts : storedAlts,
    mediaCovers: coversOf(post.media),
    firstComment: firstComment ?? post.first_comment ?? "",
    tags: tags ?? post.tags ?? [],
    dmRuleId: post.dm_rule_id ?? null,
    igFormat: igFormat ?? (post.ig_format === "story" ? "story" : "feed"),
    netOptions,
    ...(Object.keys(accounts).length ? { accounts } : {}),
    // Left out = the stored thread / repeat / link setting stay as they are (savePostForUser).
    ...(thread ? { thread } : {}),
    ...(repeat !== undefined ? { repeat } : {}),
    ...(shortenLinks !== undefined ? { shortenLinks } : {}),
    ...(platforms.includes("youtube")
      ? {
          ytTitle: youtube?.title ?? yt?.title ?? caption.slice(0, 100),
          ytTags: youtube?.tags ?? yt?.tags ?? [],
          ytPrivacy: youtube?.privacy ?? (yt?.privacy === "unlisted" || yt?.privacy === "private" ? yt.privacy : "public"),
          ytShorts: youtube?.shorts ?? yt?.shorts === true,
          ytMadeForKids: youtube?.madeForKids ?? (typeof yt?.madeForKids === "boolean" ? yt.madeForKids : null),
        }
      : {}),
  };
  const result = await savePostForUser(userId, input);
  if (!result.ok) throw saveError(result.error);
  const note = nextMode === "now" ? await shareNow(userId, post.id) : null;
  return { ...(await getPost(userId, post.id)), ...(note ? { note } : {}) };
}

export async function deletePost(api: ApiContext, postId: string) {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) throw notFound("Post not found.");
  const rows = await query<{ status: string }>(
    "select status from socialapp.scheduled_posts where id=$1 and user_id=$2",
    [postId, api.userId],
  );
  if (!rows[0]) throw notFound("Post not found.");
  if (!api.canPublish && rows[0].status !== "draft") throw publishNotAllowed("This API key can delete drafts only.");
  // deletePostForUser never deletes a post that is publishing or published.
  const result = await deletePostForUser(postId, api.userId);
  if (!result.ok) throw new ApiError(409, "conflict", result.error);
  return { id: postId, deleted: true };
}

// ---- media ----------------------------------------------------------------------------------------

export function mediaAssetOut(a: MediaAsset) {
  const v = viewOf(a, BRAND.url);
  return {
    id: v.id,
    name: v.name,
    kind: v.kind,
    mime: v.mime,
    bytes: v.bytes,
    width: v.width,
    height: v.height,
    durationSec: v.durationSec,
    alt: v.alt,
    url: v.url,
    thumbUrl: v.thumbUrl,
    createdAt: v.createdAt,
  };
}

export async function listMedia(userId: string, params: URLSearchParams, page: Page): Promise<Paged<unknown>> {
  const kindRaw = params.get("kind");
  if (kindRaw && kindRaw !== "image" && kindRaw !== "video") throw invalid("kind must be image or video.");
  const items = await listAssets(userId, {
    q: (params.get("query") ?? "").slice(0, 100),
    kind: kindRaw === "image" || kindRaw === "video" ? kindRaw : "all",
    limit: page.limit + 1,
    offset: page.offset,
  });
  return paged(items.map(mediaAssetOut), page);
}

// ---- analytics + contacts -------------------------------------------------------------------------

/** Exactly what MCP get_analytics_summary returns. */
export async function getAnalyticsSummary(userId: string, params: URLSearchParams) {
  const raw = params.get("days");
  if (raw !== null && raw !== "" && !["7", "30", "90"].includes(raw)) throw invalid("days must be 7, 30 or 90.");
  return analyticsSummary(userId, { days: raw ? Number(raw) : 30 });
}

/** As MCP list_contacts (same filters via buildContactQuery, same fields), with offset pagination. */
export async function listContacts(userId: string, params: URLSearchParams, page: Page): Promise<Paged<unknown>> {
  const withEmail = params.get("withEmail");
  if (withEmail !== null && withEmail !== "true" && withEmail !== "false") throw invalid("withEmail must be true or false.");
  const built = buildContactQuery(userId, {
    search: (params.get("search") ?? "").trim().slice(0, 100),
    onlyWithEmail: withEmail === "true",
    rule: "",
  });
  const args: unknown[] = [...built.params, page.limit + 1, page.offset];
  const rows = await query<{
    id: string;
    username: string | null;
    name: string | null;
    email: string | null;
    phone: string | null;
    tags: string[] | null;
    created_at: Date | string;
    last_seen_at: Date | string | null;
    rule_name: string | null;
  }>(
    `select c.id, c.username, c.name, c.email, c.phone, to_jsonb(c)->'tags' as tags, c.created_at, c.last_seen_at, r.name as rule_name from socialapp.contacts c left join socialapp.dm_rules r on r.id = c.source_rule_id where ${built.where} order by c.last_seen_at desc nulls last, c.id desc limit $${args.length - 1} offset $${args.length}`,
    args,
  );
  return paged(
    rows.map((r) => ({
      id: r.id,
      username: r.username,
      name: r.name,
      email: r.email,
      phone: r.phone,
      tags: Array.isArray(r.tags) ? r.tags : [],
      automation: r.rule_name,
      firstSeen: iso(r.created_at),
      lastSeen: iso(r.last_seen_at),
    })),
    page,
  );
}

/** An ingestMedia / importMediaFromUrl refusal as an API error (same message as the app shows). */
export function ingestFailure(r: { status: number; error: string; retryAfterSec?: number; blocked?: boolean }): ApiError {
  const code = r.blocked
    ? "blocked_url"
    : r.status === 413
      ? "payload_too_large"
      : r.status === 503
        ? "unavailable"
        : r.status === 422
          ? "unprocessable"
          : r.status >= 500
            ? "internal_error"
            : "invalid_request";
  return new ApiError(r.status, code, r.error, r.retryAfterSec ? { "Retry-After": String(r.retryAfterSec) } : {});
}
