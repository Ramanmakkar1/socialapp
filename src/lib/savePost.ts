// Server-only: the one place a post is validated and written. The calendar server
// action (src/app/app/publish/actions.ts) and the MCP create_post tool both call
// savePostForUser, so both paths enforce the same rules.
import { coverMsOf } from "@/lib/videoCover";
import { getPool, query } from "@/lib/db";
import { countChars, PLATFORM_LIMITS } from "@/lib/captionLimits";
import { checkCaption, PLATFORMS, type PlatformId } from "@/lib/platforms";
import { scheduledPostLimitError } from "@/lib/planLimits";
import { canPublishToFacebook } from "@/lib/facebookPublish";
import { shouldPostFirstComment } from "@/lib/firstComment";
import { hasColumn, parseTags, tagValidationError } from "@/lib/tagFilter";
import { isNetworkId, NETWORK_LABEL } from "@/lib/networks/common";
import { networkTargetError, normalizeNetOptions } from "@/lib/networks/validate";
import { scheduledMediaError } from "@/lib/mediaLifecycle";
import { EXTRA_NETWORK_IDS } from "@/lib/networks/tokenNetworks";
import { notifyApprovalRequested } from "@/lib/webhookDelivery";
import { followupPlatforms, parseThread, threadError } from "@/lib/postChain";
import { parseRepeatRule, repeatRuleError } from "@/lib/repeatPosts";
import { parseShortenLinks } from "@/lib/captionLinks";
import { nextQueueSlotForAccounts } from "@/lib/channelPrefs";

/**
 * "This channel is switched on" (disabled_at, migration 080). Read through to_jsonb so the query also
 * runs on a database where 080 is not applied yet (the key is absent = on).
 */
export function enabledSql(table: string): string {
  return `(to_jsonb(${table})->>'disabled_at') is null`;
}

export const ALLOWED_PLATFORMS: PlatformId[] = [
  "instagram", "facebook", "threads", "youtube", "tiktok", "bluesky", "mastodon", "linkedin", "pinterest", "x", "gbp",
  // Reminder channels (src/lib/networks/reminder.ts).
  "ig_personal", "fb_group",
  // Token networks (src/lib/networks/tokenNetworks.ts).
  ...EXTRA_NETWORK_IDS,
];

export type SavePostInput = {
  draftId?: string;
  caption: string;
  firstComment?: string;
  tags?: string[];
  platforms: PlatformId[];
  overrides: Partial<Record<string, string>>;
  scheduledAt: string | null;
  mode: "draft" | "schedule" | "queue";
  imageUrl?: string | null;
  mediaUrls?: string[];
  /** Alt text per media URL (from the composer / media library); passed to networks that support it. */
  mediaAlts?: Partial<Record<string, string>>;
  /** Cover frame per video URL, in milliseconds (src/lib/videoCover.ts): TikTok and Instagram Reels. */
  mediaCovers?: Partial<Record<string, number>>;
  dmRuleId?: string | null;
  igFormat?: "feed" | "story";
  ytTitle?: string;
  ytTags?: string[];
  ytPrivacy?: "public" | "unlisted" | "private";
  ytShorts?: boolean;
  /** YouTube "Made for kids" (required by YouTube before a video is scheduled; no default). */
  ytMadeForKids?: boolean | null;
  /** Per-network options (TikTok privacy / disclosure, Pinterest board + title + link, LinkedIn author). */
  netOptions?: Partial<Record<string, unknown>>;
  /**
   * The exact connected accounts to post to, per network (social_accounts ids; youtube_channels ids
   * for YouTube). A network left out goes to the user's oldest active account, as before.
   */
  accounts?: Partial<Record<string, string[]>>;
  /**
   * Extra parts after the main post ([{text, media?, delayMinutes?}]): thread replies or follow-up
   * comments on the networks that take them (src/lib/postChain.ts).
   * Left out on a re-save = keep the stored parts; [] or null = remove them.
   */
  thread?: unknown;
  /** Repeat rule ({every: day|week|month, interval, until, count}; null/undefined = no repeat). src/lib/repeatPosts.ts */
  repeat?: unknown;
  /** Shorten links in the caption for this post (null = follow the Settings default). src/lib/captionLinks.ts */
  shortenLinks?: boolean | null;
};

export const YT_MADE_FOR_KIDS_ERROR = "Answer YouTube's question: is this video made for kids? (Required by YouTube before scheduling.)";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Most accounts one network can get in a single post (the Agency plan connects up to 25). */
export const MAX_ACCOUNTS_PER_NETWORK = 25;

/** One post_targets row: the account it goes to (both null = oldest active account, the old behaviour). */
export type TargetAccount = { socialAccountId: string | null; youtubeChannelId: string | null };

/**
 * Check every picked account belongs to this user and to that network. Facebook Pages are stored as
 * the Instagram (Facebook login) row that holds the Page; YouTube channels have their own table.
 */
export async function resolvePickedAccounts(
  userId: string,
  platforms: PlatformId[],
  picked: Partial<Record<string, string[]>> | undefined,
  /** Scheduling needs every picked account connected right now; a draft may keep one that needs reconnecting. */
  requireActive = false,
  run: typeof query = query,
): Promise<{ ok: true; targets: Partial<Record<string, TargetAccount[]>> } | { ok: false; error: string }> {
  const targets: Partial<Record<string, TargetAccount[]>> = {};
  for (const platform of platforms) {
    const raw = picked?.[platform];
    if (raw === undefined) continue;
    if (!Array.isArray(raw)) return { ok: false, error: "Invalid account." };
    const ids = [...new Set(raw.filter((id): id is string => typeof id === "string"))];
    if (ids.length === 0) return { ok: false, error: `Pick at least one ${platformLabel(platform)} account.` };
    if (ids.length > MAX_ACCOUNTS_PER_NETWORK) return { ok: false, error: "Too many accounts picked." };
    if (!ids.every((id) => UUID_RE.test(id))) return { ok: false, error: "Invalid account." };
    // A channel switched off (disabled_at, migration 080) is not a valid target either.
    const active = requireActive ? " and status='active'" : "";
    const on = (table: string) => (requireActive ? `${active} and ${enabledSql(table)}` : "");
    let rows: { id: string }[];
    if (platform === "youtube") {
      rows = await run<{ id: string }>(`select id from socialapp.youtube_channels where user_id=$1 and id = any($2::uuid[])${on("youtube_channels")}`, [userId, ids]);
    } else if (platform === "facebook") {
      rows = await run<{ id: string }>(
        `select id from socialapp.social_accounts where user_id=$1 and platform='instagram' and auth_type='facebook_login' and page_id is not null and id = any($2::uuid[])${on("social_accounts")}`,
        [userId, ids],
      );
    } else {
      rows = await run<{ id: string }>(`select id from socialapp.social_accounts where user_id=$1 and platform=$2 and id = any($3::uuid[])${on("social_accounts")}`, [userId, platform, ids]);
    }
    if (rows.length !== ids.length) {
      return {
        ok: false,
        error: requireActive
          ? `A ${platformLabel(platform)} account you picked needs reconnecting. Reconnect it in Settings, untick it, or save as a draft.`
          : `That ${platformLabel(platform)} account isn't connected any more. Refresh and pick again.`,
      };
    }
    targets[platform] = ids.map((id) =>
      platform === "youtube" ? { socialAccountId: null, youtubeChannelId: id } : { socialAccountId: id, youtubeChannelId: null },
    );
  }
  return { ok: true, targets };
}

function platformLabel(platform: string): string {
  if (isNetworkId(platform)) return NETWORK_LABEL[platform];
  return { instagram: "Instagram", facebook: "Facebook", threads: "Threads", youtube: "YouTube" }[platform] ?? platform;
}

type MediaItem = { type: "image" | "video"; url: string; alt?: string; coverMs?: number };

export function parseMediaLink(
  trimmed: string,
): { ok: true; item: MediaItem } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "Media link must be a public https link to a .jpg, .png or .mp4 file.",
    };
  }
  const pathname = parsed.pathname.toLowerCase();
  let detectedType: "image" | "video" | null = null;
  if (pathname.endsWith(".jpg") || pathname.endsWith(".jpeg") || pathname.endsWith(".png")) {
    detectedType = "image";
  } else if (pathname.endsWith(".mp4") || pathname.endsWith(".mov")) {
    detectedType = "video";
  }
  // Local development serves uploads from http://localhost; production links must be https.
  const localDev = process.env.NODE_ENV !== "production" && parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname);
  if ((parsed.protocol !== "https:" && !localDev) || trimmed.length > 2000 || !detectedType) {
    return {
      ok: false,
      error: "Media link must be a public https link to a .jpg, .png or .mp4 file.",
    };
  }
  return { ok: true, item: { type: detectedType, url: trimmed } };
}

function effectiveCaption(
  platform: PlatformId,
  caption: string,
  overrides: Partial<Record<string, string>>,
): string {
  if (Object.prototype.hasOwnProperty.call(overrides, platform)) {
    return overrides[platform] ?? "";
  }
  return caption;
}

// Next free slot for the selected platforms: an account's own time slots win, the platform schedule
// is the fallback (src/lib/channelPrefs.ts, migration 080). `accounts` = the accounts picked per
// network. Returns null when there is no usable schedule (or the table is not present yet).
export async function nextQueueSlot(userId: string, platforms: PlatformId[], accounts: unknown = {}, exceptPostId: string | null = null): Promise<Date | null> {
  const allowed = platforms.filter((p) => (ALLOWED_PLATFORMS as string[]).includes(p));
  const picked = typeof accounts === "object" && accounts !== null && !Array.isArray(accounts) ? (accounts as Record<string, unknown>) : {};
  const ids = (p: string) => (Array.isArray(picked[p]) ? (picked[p] as unknown[]).filter((id): id is string => typeof id === "string" && UUID_RE.test(id)) : []);
  return nextQueueSlotForAccounts(userId, Object.fromEntries(allowed.map((p) => [p, ids(p)])), Date.now(), exceptPostId);
}

/**
 * Team workspaces (migration 054): `needsApproval` = the person saving is a workspace member whose
 * posts need approval. A schedule / queue save then becomes 'pending_approval' (the publisher only
 * claims 'scheduled'), remembering who asked (`requestedBy`) and how (schedule / queue).
 */
export type SaveAs = { needsApproval?: boolean; requestedBy?: string };

export async function savePostForUser(
  userId: string,
  input: SavePostInput,
  saveAs: SaveAs = {},
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (
    input.draftId !== undefined &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.draftId)
  ) {
    return { ok: false, error: "Invalid draft." };
  }

  // A draft may be saved before any channel is picked; scheduling needs at least one.
  if (input.platforms.length === 0 && input.mode !== "draft") {
    return { ok: false, error: "Select at least one platform." };
  }

  const platforms: PlatformId[] = [];
  for (const p of input.platforms) {
    if (!ALLOWED_PLATFORMS.includes(p)) {
      return { ok: false, error: "Invalid platform." };
    }
    platforms.push(p);
  }

  // Mastodon servers can allow more than 500 characters (stored when the account was connected).
  let mastodonMax: number | null = null;
  if (platforms.includes("mastodon")) {
    try {
      const picked = Array.isArray(input.accounts?.mastodon) ? input.accounts.mastodon : null;
      const rows = await query<{ max: number | null }>(
        "select (meta->>'maxChars')::int as max from socialapp.social_accounts where user_id=$1 and platform='mastodon' and status='active' and (to_jsonb(social_accounts)->>'disabled_at') is null and ($2::uuid[] is null or id = any($2::uuid[])) order by created_at",
        [userId, picked],
      );
      // Several picked accounts: the caption must fit the strictest server. None picked: the default account.
      mastodonMax = picked && rows.length > 0 ? Math.min(...rows.map((r) => r.max ?? PLATFORMS.mastodon.captionMax)) : rows[0]?.max ?? null;
    } catch {
      mastodonMax = null;
    }
  }

  for (const platform of platforms) {
    const text = effectiveCaption(platform, input.caption, input.overrides);
    if (!text.trim() && platform !== "pinterest" && platform !== "tiktok") {
      return { ok: false, error: "Add a caption for each selected platform." };
    }
    const check = checkCaption(platform, text, platform === "mastodon" ? mastodonMax : null);
    if (check.errors.length > 0) {
      return { ok: false, error: check.errors[0] ?? "Caption is too long." };
    }
  }

  // No thread sent on a re-save (REST / MCP partial update): keep the stored parts. The targets and
  // their follow-up rows are rewritten below, so "not sent" must not mean "drop the thread".
  let threadIn = input.thread;
  if (threadIn === undefined && input.draftId && UUID_RE.test(input.draftId)) {
    threadIn = await query<{ thread: unknown }>("select to_jsonb(p)->'thread' as thread from socialapp.scheduled_posts p where p.id=$1 and p.user_id=$2", [input.draftId, userId])
      .then((rows) => rows[0]?.thread ?? undefined)
      .catch(() => undefined);
  }
  const threadParts = parseThread(threadIn);
  const threadProblem = threadError(platforms, threadParts, { mastodon: mastodonMax });
  if (threadProblem) return { ok: false, error: threadProblem };
  for (const part of threadParts) {
    for (const url of part.media) {
      const parsed = parseMediaLink(url);
      if (!parsed.ok) return { ok: false, error: `Thread part: ${parsed.error}` };
    }
  }
  const chainPlatforms = new Set(followupPlatforms(platforms));

  const urlList =
    input.mediaUrls !== undefined
      ? input.mediaUrls.map((u) => u.trim()).filter((u) => u !== "")
      : input.imageUrl && input.imageUrl.trim() !== ""
        ? [input.imageUrl.trim()]
        : [];

  if (urlList.length > 10) {
    return { ok: false, error: "Up to 10 images per carousel." };
  }

  const mediaItems: MediaItem[] = [];
  for (const trimmed of urlList) {
    const parsed = parseMediaLink(trimmed);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    const alt = typeof input.mediaAlts?.[trimmed] === "string" ? input.mediaAlts[trimmed]!.replace(/\s+/g, " ").trim().slice(0, 1000) : "";
    const coverMs = parsed.item.type === "video" ? coverMsOf(input.mediaCovers?.[trimmed]) : undefined;
    mediaItems.push(alt && parsed.item.type === "image" ? { ...parsed.item, alt } : coverMs ? { ...parsed.item, coverMs } : parsed.item);
  }

  if (mediaItems.length > 1 && mediaItems.some((m) => m.type === "video")) {
    return { ok: false, error: "Carousels can only have images for now." };
  }

  const igFormatRaw = input.igFormat;
  const igFormat = igFormatRaw === "story" ? "story" : "feed";
  const instagramSelected = platforms.includes("instagram");
  const firstComment = typeof input.firstComment === "string" ? input.firstComment.trim() : "";
  if (countChars(firstComment) > (PLATFORM_LIMITS.instagram.max ?? 2200)) {
    return { ok: false, error: "First comment must be 2,200 characters or fewer." };
  }
  const tags = parseTags(input.tags);
  const tagsError = tagValidationError(tags);
  if (tagsError) return { ok: false, error: tagsError };

  if (igFormat === "story" && mediaItems.length > 1) {
    return { ok: false, error: "A Story takes one image or video." };
  }

  // "Add to queue" schedules the post too, so it must pass the same checks.
  const scheduling = input.mode === "schedule" || input.mode === "queue";
  if (
    igFormat === "story" &&
    instagramSelected &&
    scheduling &&
    mediaItems.length !== 1
  ) {
    return {
      ok: false,
      error:
        mediaItems.length > 1
          ? "A Story takes one image or video."
          : "Instagram posts need an image or video link. Add one or untick Instagram.",
    };
  }

  if (platforms.includes("instagram") && scheduling && mediaItems.length === 0) {
    return {
      ok: false,
      error: "Instagram posts need an image or video link. Add one or untick Instagram.",
    };
  }

  const youtubeSelected = platforms.includes("youtube");
  if (youtubeSelected) {
    const ytTitle = typeof input.ytTitle === "string" ? input.ytTitle.trim() : "";
    if (ytTitle.length === 0) {
      return { ok: false, error: "Add a title for the YouTube video." };
    }
    if (ytTitle.length > 100) {
      return { ok: false, error: "The YouTube title must be 100 characters or fewer." };
    }
    if (scheduling && mediaItems.filter((m) => m.type === "video").length === 0) {
      return { ok: false, error: "YouTube posts need a video link (.mp4). Add one or untick YouTube." };
    }
    if (scheduling && typeof input.ytMadeForKids !== "boolean") {
      return { ok: false, error: YT_MADE_FOR_KIDS_ERROR };
    }
  }

  for (const platform of platforms) {
    if (!isNetworkId(platform)) continue;
    const netError = networkTargetError(platform, mediaItems, input.netOptions?.[platform], scheduling);
    if (netError) return { ok: false, error: netError };
  }
  if (scheduling && mediaItems.length > 0) {
    // Uploaded files: plan + every selected network's size / type / length (src/lib/mediaLimits.ts).
    const mediaError = await scheduledMediaError(userId, platforms, mediaItems, igFormat);
    if (mediaError) return { ok: false, error: mediaError };
  }

  let scheduledAt: Date | null = null;
  if (input.scheduledAt) {
    const parsed = new Date(input.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, error: "Invalid schedule time." };
    }
    scheduledAt = parsed;
  }

  if (input.mode === "queue") {
    // "Add to queue": the server picks the next free slot from the channel schedules.
    const slot = await nextQueueSlot(userId, platforms, input.accounts, input.draftId ?? null);
    if (!slot) {
      return { ok: false, error: "Set a posting schedule in Settings → Channels first, then add posts to the queue." };
    }
    scheduledAt = slot;
  }

  if (input.mode === "schedule" || input.mode === "queue") {
    if (!scheduledAt) {
      return { ok: false, error: "Pick a schedule time." };
    }
    if (scheduledAt.getTime() <= Date.now() + 60_000) {
      return { ok: false, error: "Schedule time must be more than one minute from now." };
    }
  }

  // No account picked: the default (oldest connected) one is stored with the scheduled post, so an
  // account connected later can never receive it instead.
  const defaultTargets: Partial<Record<string, TargetAccount>> = {};
  const setDefault = (platform: PlatformId, id: string | undefined) => {
    if (id) defaultTargets[platform] = platform === "youtube" ? { socialAccountId: null, youtubeChannelId: id } : { socialAccountId: id, youtubeChannelId: null };
  };
  if ((input.mode === "schedule" || input.mode === "queue") && scheduledAt) {
    try {
      if (platforms.includes("instagram")) {
        const connected = await query<{ id: string }>(
          "select id from socialapp.social_accounts where user_id=$1 and platform='instagram' and status='active' and (to_jsonb(social_accounts)->>'disabled_at') is null and access_token_enc is not null order by created_at limit 1",
          [userId],
        );
        setDefault("instagram", connected[0]?.id);
        if (connected.length === 0) {
          return {
            ok: false,
            error: "Connect Instagram in Settings before scheduling. You can save this post as a draft for now.",
          };
        }
      }
      if (platforms.includes("facebook")) {
        const fbRows = await query<{ id: string; scopes: string[] | null; auth_type: string | null; has_token: boolean }>(
          "select id, scopes, auth_type, access_token_enc is not null as has_token from socialapp.social_accounts where user_id=$1 and platform='instagram' and auth_type='facebook_login' and status='active' and (to_jsonb(social_accounts)->>'disabled_at') is null and page_id is not null order by created_at",
          [userId],
        );
        setDefault("facebook", fbRows[0]?.id);
        const ids = input.accounts?.facebook ?? [fbRows[0]?.id];
        if (!Array.isArray(ids) || !ids.length || !ids.every((id) => fbRows.some((row) =>
          row.id === id && row.has_token && canPublishToFacebook(row.scopes, row.auth_type)))) {
          return {
            ok: false,
            error:
              "To post to Facebook, reconnect Instagram with Facebook login in Settings and allow Page posting.",
          };
        }
      }
      if (platforms.includes("threads")) {
        const threadsRows = await query<{ id: string }>(
          "select id from socialapp.social_accounts where user_id=$1 and platform='threads' and status='active' and (to_jsonb(social_accounts)->>'disabled_at') is null and access_token_enc is not null order by created_at limit 1",
          [userId],
        );
        setDefault("threads", threadsRows[0]?.id);
        if (threadsRows.length === 0) {
          return {
            ok: false,
            error: "Connect your Threads account in Settings before scheduling to Threads.",
          };
        }
      }
      if (platforms.includes("youtube")) {
        const ytRows = await query<{ id: string }>(
          "select id from socialapp.youtube_channels where user_id=$1 and status='active' and (to_jsonb(youtube_channels)->>'disabled_at') is null order by updated_at desc limit 1",
          [userId],
        );
        setDefault("youtube", ytRows[0]?.id);
        if (ytRows.length === 0) {
          return {
            ok: false,
            error: "Connect a YouTube channel in Settings before scheduling. You can save this post as a draft for now.",
          };
        }
      }
      for (const platform of platforms) {
        if (!isNetworkId(platform)) continue;
        const rows = await query<{ id: string }>(
          "select id from socialapp.social_accounts where user_id=$1 and platform=$2 and status='active' and (to_jsonb(social_accounts)->>'disabled_at') is null and access_token_enc is not null order by created_at limit 1",
          [userId, platform],
        );
        setDefault(platform, rows[0]?.id);
        if (rows.length === 0) {
          const label = NETWORK_LABEL[platform];
          return { ok: false, error: `Connect ${label} first (Connect a channel), or untick ${label}. You can save this post as a draft for now.` };
        }
      }
      const limitError = await scheduledPostLimitError(userId, scheduledAt, input.draftId ?? null);
      if (limitError) return { ok: false, error: limitError };
    } catch (err) {
      console.error("savePost: plan limit check failed", userId, err instanceof Error ? err.message : err);
      return { ok: false, error: "Could not save post. Please try again." };
    }
  }

  const status = input.mode === "draft" ? "draft" : saveAs.needsApproval ? "pending_approval" : "scheduled";

  const repeatRule = parseRepeatRule(input.repeat);
  if (input.repeat !== undefined && input.repeat !== null && !repeatRule) return { ok: false, error: "Invalid repeat setting." };
  if (input.mode !== "draft") {
    const repeatProblem = repeatRuleError(repeatRule, scheduledAt, repeatRule?.timeZone);
    if (repeatProblem) return { ok: false, error: repeatProblem };
  }
  const shortenLinks = parseShortenLinks(input.shortenLinks);

  let pickedTargets: Partial<Record<string, TargetAccount[]>> = {};
  try {
    const resolved = await resolvePickedAccounts(userId, platforms, input.accounts, input.mode !== "draft");
    if (!resolved.ok) return { ok: false, error: resolved.error };
    pickedTargets = resolved.targets;
  } catch (err) {
    console.error("savePost: account check failed", userId, err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not save post. Please try again." };
  }

  let dmRuleId: string | null = null;
  if (input.dmRuleId) {
    if (
      typeof input.dmRuleId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.dmRuleId)
    ) {
      return { ok: false, error: "Auto-DM rule not found" };
    }
    try {
      const owned = await query(
        "select 1 from socialapp.dm_rules where id = $1 and user_id = $2",
        [input.dmRuleId, userId],
      );
      if (owned.length === 0) {
        return { ok: false, error: "Auto-DM rule not found" };
      }
    } catch {
      return { ok: false, error: "Auto-DM rule not found" };
    }
    dmRuleId = input.dmRuleId;
  }

  // Check once before BEGIN: a missing-column failure inside the transaction cannot be retried.
  let hasTags = false;
  try {
    const columnRows = await query<{ exists: boolean }>(
      "select exists (select 1 from information_schema.columns where table_schema='socialapp' and table_name='scheduled_posts' and column_name='tags') as exists",
    );
    hasTags = hasColumn(columnRows);
  } catch {
    hasTags = false;
  }

  let client;
  try {
    client = await getPool().connect();
  } catch {
    return { ok: false, error: "Could not save post. Please try again." };
  }

  let id: string | undefined;
  try {
    await client.query("begin");

    if (input.draftId) {
      const locked = await client.query<{ status: string; scheduled_at: Date | string | null }>(
        "select status, scheduled_at from scheduled_posts where id = $1 and user_id = $2 for update",
        [input.draftId, userId],
      );
      if (locked.rows.length === 0) {
        await client.query("rollback");
        return {
          ok: false,
          error: "That draft wasn't found. It may have been deleted or belongs to another account.",
        };
      }
      const lockedStatus = locked.rows[0].status;
      if (lockedStatus !== "draft" && lockedStatus !== "scheduled" && lockedStatus !== "pending_approval") {
        await client.query("rollback");
        return {
          ok: false,
          error: "This post can no longer be edited here. Manage it from your queue.",
        };
      }
      if (lockedStatus === "scheduled") {
        // The publisher claims due posts (`status='scheduled' and scheduled_at <= now() ... for update`);
        // refuse to edit one that is about to be claimed so the two never race.
        const storedAt = locked.rows[0].scheduled_at ? new Date(locked.rows[0].scheduled_at).getTime() : NaN;
        if (storedAt <= Date.now() + 60_000) {
          await client.query("rollback");
          return {
            ok: false,
            error: "This post is about to publish and can no longer be edited.",
          };
        }
      }
      const strayTargets = await client.query(
        "select 1 from post_targets where post_id = $1 and status not in ('pending','retrying') limit 1",
        [input.draftId],
      );
      if (strayTargets.rows.length > 0) {
        await client.query("rollback");
        return {
          ok: false,
          error: "This draft can't be edited here because publishing has already started.",
        };
      }

      const postRes = await client.query<{ id: string }>(
        `update scheduled_posts set caption=$2, scheduled_at=$3, status=$4, media=$5::jsonb, dm_rule_id=$6, ig_format=$7, first_comment=$8${hasTags ? ", tags=$9" : ""}, updated_at=now() where id=$1 returning id`,
        [
          input.draftId,
          input.caption,
          scheduledAt,
          status,
          JSON.stringify(mediaItems),
          dmRuleId,
          instagramSelected ? igFormat : "feed",
          shouldPostFirstComment(igFormat, firstComment) ? firstComment : null,
          ...(hasTags ? [tags] : []),
        ],
      );
      id = postRes.rows[0]?.id;
      if (!id) {
        await client.query("rollback");
        return { ok: false, error: "Could not save post." };
      }

      await client.query("delete from post_targets where post_id = $1", [id]);
    } else {
      const postRes = await client.query<{ id: string }>(
        `insert into scheduled_posts (user_id, caption, scheduled_at, status, media, dm_rule_id, ig_format, first_comment${hasTags ? ", tags" : ""}) values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8${hasTags ? ", $9" : ""}) returning id`,
        [
          userId,
          input.caption,
          scheduledAt,
          status,
          JSON.stringify(mediaItems),
          dmRuleId,
          instagramSelected ? igFormat : "feed",
          shouldPostFirstComment(igFormat, firstComment) ? firstComment : null,
          ...(hasTags ? [tags] : []),
        ],
      );
      id = postRes.rows[0]?.id;
      if (!id) {
        await client.query("rollback");
        return { ok: false, error: "Could not save post." };
      }
    }

    // Repeat rule (migration 071) and per-post link shortening (085): only written when sent, so
    // older callers keep working unchanged.
    if (repeatRule || input.repeat !== undefined) {
      await client.query("update scheduled_posts set repeat_rule=$2::jsonb where id=$1", [id, repeatRule ? JSON.stringify(repeatRule) : null]);
    }
    if (input.shortenLinks !== undefined) {
      await client.query("update scheduled_posts set shorten_links=$2 where id=$1", [id, shortenLinks]);
    }

    // Thread parts (migration 070): kept on the post so a draft reopens with them.
    if (threadParts.length > 0 || input.thread !== undefined) {
      await client.query("update scheduled_posts set thread=$2::jsonb where id=$1", [id, threadParts.length > 0 ? JSON.stringify(threadParts) : null]);
    }

    // Approval bookkeeping (migration 054): who asked, and whether they scheduled or queued it.
    if (status === "pending_approval") {
      await client.query(
        "update scheduled_posts set requested_by_user_id=$2, requested_mode=$3, approval_note=null where id=$1",
        [id, saveAs.requestedBy ?? null, input.mode === "queue" ? "queue" : "schedule"],
      );
    }

    const ytMetadata = youtubeSelected
      ? JSON.stringify({
          title: typeof input.ytTitle === "string" ? input.ytTitle.trim() : "",
          tags: Array.isArray(input.ytTags) ? input.ytTags.filter((t) => typeof t === "string") : [],
          privacy: input.ytPrivacy === "unlisted" || input.ytPrivacy === "private" ? input.ytPrivacy : "public",
          shorts: input.ytShorts === true,
          madeForKids: typeof input.ytMadeForKids === "boolean" ? input.ytMadeForKids : null,
        })
      : null;

    for (const platform of platforms) {
      const customized = Object.prototype.hasOwnProperty.call(input.overrides, platform);
      const raw = customized ? input.overrides[platform] : undefined;
      const captionOverride = customized ? raw ?? "" : null;
      // One target per picked account; none picked = the default account (a draft leaves it open).
      const picked = pickedTargets[platform];
      const accounts: (TargetAccount | null)[] = picked && picked.length > 0 ? picked : [defaultTargets[platform] ?? null];

      for (const account of accounts) {
        const accountCols = account
          ? [account.socialAccountId, account.youtubeChannelId, true]
          : [null, null, false];
        let targetId: string | undefined;
        if (isNetworkId(platform)) {
          const options = normalizeNetOptions(platform, input.netOptions?.[platform]);
          const inserted = await client.query<{ id: string }>(
            "insert into post_targets (post_id, platform, caption_override, net_options, social_account_id, youtube_channel_id, account_locked) values ($1, $2, $3, $4::jsonb, $5, $6, $7) returning id",
            [id, platform, captionOverride, options ? JSON.stringify(options) : null, ...accountCols],
          );
          targetId = inserted.rows[0]?.id;
        } else {
          const inserted = await client.query<{ id: string }>(
            "insert into post_targets (post_id, platform, caption_override, yt_metadata, social_account_id, youtube_channel_id, account_locked) values ($1, $2, $3, $4, $5, $6, $7) returning id",
            [id, platform, captionOverride, platform === "youtube" ? ytMetadata : null, ...accountCols],
          );
          targetId = inserted.rows[0]?.id;
        }
        // One follow-up row per part on the networks that take them (others ignore the thread).
        if (targetId && chainPlatforms.has(platform)) {
          for (let idx = 0; idx < threadParts.length; idx += 1) {
            const part = threadParts[idx];
            const media = part.media.map((url) => (parseMediaLink(url) as { ok: true; item: MediaItem }).item);
            await client.query(
              "insert into post_target_followups (target_id, idx, text, media, delay_minutes) values ($1, $2, $3, $4::jsonb, $5)",
              [targetId, idx, part.text, JSON.stringify(media), part.delayMinutes],
            );
          }
        }
      }
    }

    await client.query("commit");
  } catch {
    await client.query("rollback").catch(() => {});
    return { ok: false, error: "Could not save post." };
  } finally {
    client.release();
  }

  // Outgoing webhook for owners / admins who review elsewhere (never throws).
  if (status === "pending_approval") await notifyApprovalRequested(id);

  return { ok: true, id: id! };
}
