// Auto Post, the database + network part (migration 060). Feed parsing, the "what is new" rules,
// templates and timing live in src/lib/autoPost.ts.
//
//   fetch   - fetchFeed() reads a feed through netGuard's safeFetch (every hop resolved, checked and
//             pinned, so a feed address or a redirect can never reach an internal host), with a
//             10 s timeout and a 2 MB cap.
//   worker  - runAutoPostFeeds() runs at the end of the every-minute publish-posts job. It claims
//             a few due feeds (`for update skip locked`, one check per feed per hour), records every
//             item it sees in autopost_items (unique per feed + item hash) and creates a post only
//             for an item whose row THIS run inserted, so overlapping runs never post twice.
//   posts   - created through savePostForUser, the same function the composer and MCP use, so plan
//             limits and every validation rule apply.
import { buildAccountChoices, type AccountChoice, type SocialAccountChoiceRow } from "@/lib/accountChoices";
import { callClaude } from "@/lib/ai";
import { consumeAiRequest } from "@/lib/aiQuota";
import {
  AI_SYSTEM_PROMPT,
  AUTO_DISABLED_REASON,
  FEED_FETCH_TIMEOUT_MS,
  ITEM_RETENTION_DAYS,
  MAX_FEED_BYTES,
  aiUserPrompt,
  checkFeedUrl,
  cleanAiText,
  cleanError,
  decideNewItems,
  extractOgImage,
  itemKey,
  nextCheckDelayMs,
  normalizeFeedSettings,
  parseFeed,
  renderFitted,
  renderTemplate,
  shouldAutoDisable,
  usableImageUrl,
  type FeedAction,
  type FeedItem,
  type FeedSettingsInput,
  type ParsedFeed,
  type TemplateVars,
} from "@/lib/autoPost";
import { DRAFT_ONLY_AUTOPOST_NOTE, splitAutoPostPlatforms } from "@/lib/autoPostOptions";
import { fitCaption, isKnownPlatform } from "@/lib/captionFit";
import { isDbConfigured, query } from "@/lib/db";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { extraMediaError, isExtraNetwork } from "@/lib/networks/tokenNetworks";
import { BlockedHostError, createSafeFetch } from "@/lib/netGuard";
import { PLAN_LIMITS, autoPostFeedAllowed, autoPostLimitMessage, planForUser } from "@/lib/planLimits";
import { PLATFORM_IDS, PLATFORMS, checkCaption, type PlatformId } from "@/lib/platforms";
import { ALLOWED_PLATFORMS, resolvePickedAccounts, savePostForUser, type SavePostInput } from "@/lib/savePost";

function pgCode(err: unknown): string | undefined {
  return typeof err === "object" && err !== null ? ((err as { code?: unknown }).code as string | undefined) : undefined;
}

/** Table or column missing: migration 060 not applied yet. Auto Post is simply empty / off. */
function isMissingSchema(err: unknown): boolean {
  const code = pgCode(err);
  return code === "42P01" || code === "42703";
}

const NOT_READY = "Auto post is still being set up on this server. Please try again in a few minutes.";

export type AutoPostDeps = {
  /** Must be SSRF-safe. Defaults to netGuard's safeFetch with at most 3 redirects. */
  fetchImpl?: typeof fetch;
  savePost?: typeof savePostForUser;
  /** The AI-written post text for an item, or null to fall back to the template. */
  writeWithAi?: (ownerId: string, item: FeedItem) => Promise<string | null>;
  now?: () => Date;
};

// ---------- fetch ----------

// Redirects are followed by hand inside safeFetch and every hop is resolved and checked again.
const feedFetch: typeof fetch = createSafeFetch({ maxRedirects: 3 });
const USER_AGENT = "PoskooFeedReader/1.0 (+https://poskoo.com)";

type TextResult = { ok: true; text: string } | { ok: false; error: string };

function charsetOf(contentType: string | null, firstBytes: Uint8Array): string {
  const fromHeader = /charset\s*=\s*"?([\w.:-]+)/i.exec(contentType ?? "")?.[1];
  if (fromHeader) return fromHeader;
  const prolog = Buffer.from(firstBytes.subarray(0, 200)).toString("latin1");
  return /<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i.exec(prolog)?.[1] ?? "utf-8";
}

/**
 * GETs a public text document: no credentials, bounded time and size. Never throws. With the
 * default fetch, private / loopback / metadata hosts are refused on the first hop and on every redirect.
 */
export async function fetchPublicText(
  rawUrl: string,
  opts: { fetchImpl?: typeof fetch; maxBytes?: number; timeoutMs?: number; accept?: string; what?: string } = {},
): Promise<TextResult> {
  const check = checkFeedUrl(rawUrl);
  if (!check.ok) return check;
  const what = opts.what ?? "feed";
  const maxBytes = opts.maxBytes ?? MAX_FEED_BYTES;
  const timeoutMs = opts.timeoutMs ?? FEED_FETCH_TIMEOUT_MS;
  const tooBig = `The ${what} is larger than ${Math.round(maxBytes / 1024 / 1024) || 1} MB.`;
  const tooSlow = `The ${what} took longer than ${Math.round(timeoutMs / 1000)} seconds to answer.`;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The race also covers a hanging DNS lookup, which an abort signal does not interrupt.
  const timeout = new Promise<TextResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ ok: false, error: tooSlow });
    }, timeoutMs);
  });
  const work = (async (): Promise<TextResult> => {
    const res = await (opts.fetchImpl ?? feedFetch)(check.url.toString(), {
      method: "GET",
      redirect: "follow",
      credentials: "omit",
      headers: { "user-agent": USER_AGENT, accept: opts.accept ?? "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5" },
      signal: controller.signal,
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, error: `The ${what} address answered with an error (HTTP ${res.status}).` };
    }
    const declared = Number(res.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, error: tooBig };
    }
    if (!res.body) return { ok: true, text: "" };
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, error: tooBig };
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    let decoder: TextDecoder;
    try {
      decoder = new TextDecoder(charsetOf(res.headers.get("content-type"), bytes));
    } catch {
      decoder = new TextDecoder("utf-8");
    }
    return { ok: true, text: decoder.decode(bytes) };
  })().catch((err): TextResult => {
    if (controller.signal.aborted) return { ok: false, error: tooSlow };
    if (err instanceof BlockedHostError) {
      return { ok: false, error: /find the server/.test(err.message) ? err.message : "That address is on a private network. Use a public address." };
    }
    if (err instanceof Error && /too many redirects/i.test(err.message)) return { ok: false, error: `The ${what} address redirects too many times.` };
    return { ok: false, error: `We couldn't reach that ${what}. Check the address and try again.` };
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type FeedFetchResult = { ok: true; feed: ParsedFeed } | { ok: false; error: string };

/** Fetches and parses a feed. Never throws. */
export async function fetchFeed(rawUrl: string, deps: Pick<AutoPostDeps, "fetchImpl"> = {}): Promise<FeedFetchResult> {
  const got = await fetchPublicText(rawUrl, { fetchImpl: deps.fetchImpl });
  if (!got.ok) return got;
  return parseFeed(got.text, rawUrl.trim());
}

export type FeedPreview = { ok: true; title: string; itemCount: number; latest: string[] } | { ok: false; error: string };

/** "Check feed": the feed's title and its latest 3 item titles, or a readable error. */
export async function previewFeed(rawUrl: string, deps: Pick<AutoPostDeps, "fetchImpl"> = {}): Promise<FeedPreview> {
  const got = await fetchFeed(rawUrl, deps);
  if (!got.ok) return got;
  const { feed } = got;
  return {
    ok: true,
    title: feed.title,
    itemCount: feed.items.length,
    latest: feed.items.slice(0, 3).map((i) => i.title || i.link),
  };
}

/** The image to attach to an item's post: its own enclosure, else the article page's og:image. */
async function imageForItem(item: FeedItem, deps: AutoPostDeps): Promise<string | null> {
  const own = usableImageUrl(item.imageUrl);
  if (own || !item.link) return own;
  const page = await fetchPublicText(item.link, {
    fetchImpl: deps.fetchImpl,
    maxBytes: 512 * 1024,
    timeoutMs: 4_000,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    what: "article page",
  });
  // A page over the cap still has its <head> in the first bytes, but reading stops there: no image.
  return page.ok ? usableImageUrl(extractOgImage(page.text, item.link)) : null;
}

// ---------- AI ----------

async function defaultWriteWithAi(ownerId: string, item: FeedItem): Promise<string | null> {
  try {
    if (!(await isFeatureReadyNow("ai"))) return null;
    // Counts against the workspace's monthly AI quota like every other AI action.
    const quota = await consumeAiRequest(ownerId, "autopost");
    if (!quota.ok) return null;
    let brandVoice: string | undefined;
    try {
      const rows = await query<{ brand_voice: string | null }>("select brand_voice from socialapp.users where id=$1", [ownerId]);
      brandVoice = rows[0]?.brand_voice?.trim().slice(0, 500) || undefined;
    } catch {
      /* the column may not exist yet */
    }
    const text = await callClaude({ system: AI_SYSTEM_PROMPT, user: aiUserPrompt(item, brandVoice), maxTokens: 400, timeoutMs: 12_000 });
    return cleanAiText(text) || null;
  } catch {
    return null;
  }
}

// ---------- rows ----------

export type AutoPostFeed = {
  id: string;
  user_id: string;
  title: string;
  url: string;
  platforms: string[];
  accounts: Record<string, string[]> | null;
  template: string;
  use_ai: boolean;
  attach_image: boolean;
  start_with_latest: boolean;
  action: FeedAction;
  enabled: boolean;
  baseline_done: boolean;
  watch_from: Date;
  last_checked_at: Date | null;
  last_item_title: string | null;
  last_item_url: string | null;
  last_item_at: Date | null;
  last_error: string | null;
  consecutive_failures: number;
  disabled_reason: string | null;
  created_at: Date;
};

const FEED_COLUMNS =
  "id, user_id, title, url, platforms, accounts, template, use_ai, attach_image, start_with_latest, action, enabled, baseline_done, watch_from, last_checked_at, last_item_title, last_item_url, last_item_at, last_error, consecutive_failures, disabled_reason, created_at";
const FEED_COLUMNS_F = FEED_COLUMNS.split(", ").map((c) => `f.${c}`).join(", ");

// ---------- one check ----------

export type FeedCheckResult = {
  ok: boolean;
  /** Posts scheduled or queued. */
  created: number;
  /** Posts saved as drafts (by choice, or because scheduling was refused). */
  drafts: number;
  error: string | null;
  disabled: boolean;
};

const AI_TEMPLATE = "{title}\n\n{link}";
/** "Post right away" still goes through the scheduler: first post in 2 minutes, then 5 minutes apart. */
const POST_NOW_DELAY_MS = 120_000;
const POST_NOW_GAP_MS = 300_000;
/** After this long inside one feed, items not started yet are left for the next check. */
const FEED_SOFT_DEADLINE_MS = 20_000;
/** A feed that has not finished by now is recorded as failed so it can never stall the job. */
const FEED_HARD_TIMEOUT_MS = 30_000;

function postablePlatforms(platforms: string[]): PlatformId[] {
  return platforms.filter((p): p is PlatformId => isKnownPlatform(p) && ALLOWED_PLATFORMS.includes(p));
}

/** True when this network takes the post without a picture but not with one. */
export function refusesImage(platform: PlatformId, url: string): boolean {
  return isExtraNetwork(platform) && extraMediaError(platform, [{ type: "image", url }], false) !== null && extraMediaError(platform, [], false) === null;
}

type ItemOutcome = { ok: true; postId: string; draft: boolean; note: string | null } | { ok: false; error: string };

async function createPostForItem(feed: AutoPostFeed, item: FeedItem, index: number, deps: AutoPostDeps): Promise<ItemOutcome> {
  const platforms = postablePlatforms(feed.platforms);
  if (platforms.length === 0) return { ok: false, error: "None of this feed's channels can be posted to any more. Edit the feed and pick a channel." };
  let template = feed.template;
  let vars: TemplateVars = { title: item.title, link: item.link, summary: item.summary };
  let note: string | null = null;
  if (feed.use_ai) {
    const written = await (deps.writeWithAi ?? defaultWriteWithAi)(feed.user_id, item);
    if (written) {
      // The AI text takes the {title} slot so that shortening never cuts the link.
      template = AI_TEMPLATE;
      vars = { ...vars, title: written };
    } else note = "AI could not write this one, so your template was used.";
  }
  const caption = renderTemplate(template, vars);
  if (!caption) return { ok: false, error: "The item has no title, link or summary to post." };
  const overrides: Record<string, string> = {};
  for (const platform of platforms) {
    // Shorten the summary / title so the link survives, then the shared last-resort trim.
    const fitted = fitCaption(platform, renderFitted(template, vars, (text) => checkCaption(platform, text).errors.length === 0));
    if (fitted !== caption) overrides[platform] = fitted;
  }
  const image = feed.attach_image ? await imageForItem(item, deps) : null;
  const accounts: Record<string, string[]> = {};
  for (const platform of platforms) {
    const ids = feed.accounts?.[platform];
    if (Array.isArray(ids) && ids.length > 0) accounts[platform] = ids;
  }
  const now = (deps.now ?? (() => new Date()))();
  const save = deps.savePost ?? savePostForUser;
  // Pinterest, LinkedIn and Business Profile only ever get drafts (each post is chosen by the user).
  const split = splitAutoPostPlatforms(platforms);
  const pick = <V,>(map: Record<string, V>, keep: readonly string[]) => Object.fromEntries(Object.entries(map).filter(([k]) => keep.includes(k)));
  if (feed.action !== "draft" && split.draftOnly.length > 0) {
    const draftInput: SavePostInput = {
      caption,
      platforms: split.draftOnly,
      overrides: pick(overrides, split.draftOnly),
      accounts: pick(accounts, split.draftOnly),
      mediaUrls: image ? [image] : [],
      mode: "draft",
      scheduledAt: null,
    };
    if (split.automated.length === 0) {
      const saved = await save(feed.user_id, draftInput);
      if (!saved.ok) return { ok: false, error: saved.error };
      await tagAutoPost(saved.id);
      return { ok: true, postId: saved.id, draft: true, note: DRAFT_ONLY_AUTOPOST_NOTE };
    }
    const savedDraft = await save(feed.user_id, draftInput);
    if (savedDraft.ok) await tagAutoPost(savedDraft.id);
    else note = `Could not save the draft for ${split.draftOnly.join(", ")}: ${savedDraft.error}`;
  }
  // Text-only networks (Slack, DEV, ...) refuse a post with a picture, so they get their own without it.
  const wanted = feed.action === "draft" ? platforms : split.automated;
  const textOnly = image ? wanted.filter((p) => refusesImage(p, image)) : [];
  const targets = textOnly.length > 0 && textOnly.length < wanted.length ? wanted.filter((p) => !textOnly.includes(p)) : wanted;
  const input: SavePostInput = {
    caption,
    platforms: targets,
    overrides: pick(overrides, targets),
    accounts: pick(accounts, targets),
    mediaUrls: image && (targets !== wanted || textOnly.length === 0) ? [image] : [],
    mode: feed.action === "draft" ? "draft" : feed.action === "queue" ? "queue" : "schedule",
    scheduledAt: feed.action === "now" ? new Date(now.getTime() + POST_NOW_DELAY_MS + index * POST_NOW_GAP_MS).toISOString() : null,
  };
  // Feeds are managed by owners and admins only, so posts never wait for approval (no SaveAs).
  let saved = await save(feed.user_id, input);
  let draft = input.mode === "draft";
  if (!saved.ok && !draft) {
    // Scheduling was refused (plan limit, no posting schedule, a network needs an image, ...):
    // keep the post as a draft so nothing is lost, and say why.
    const reason = saved.error;
    saved = await save(feed.user_id, { ...input, mode: "draft", scheduledAt: null });
    if (saved.ok) {
      draft = true;
      note = `Saved as a draft instead. ${reason}`;
    }
  }
  if (targets !== wanted) {
    const extra = await save(feed.user_id, { ...input, platforms: textOnly, overrides: pick(overrides, textOnly), accounts: pick(accounts, textOnly), mediaUrls: [] });
    if (extra.ok) await tagAutoPost(extra.id);
    else note = [note, `Could not save the post for ${textOnly.join(", ")}: ${extra.error}`].filter(Boolean).join(" ");
    if (!saved.ok && extra.ok) return { ok: true, postId: extra.id, draft: input.mode === "draft", note: `Only saved for ${textOnly.join(", ")}. ${saved.error}` };
  }
  if (!saved.ok) return { ok: false, error: saved.error };
  await tagAutoPost(saved.id);
  return { ok: true, postId: saved.id, draft, note };
}

async function tagAutoPost(postId: string): Promise<void> {
  try {
    await query("update socialapp.scheduled_posts set created_via='autopost' where id=$1", [postId]);
  } catch (err) {
    if (!isMissingSchema(err)) console.error("autopost: could not tag post", postId, cleanError(err));
  }
}

async function recordFailure(feed: AutoPostFeed, error: string, baselineDone: boolean): Promise<FeedCheckResult> {
  const failures = feed.consecutive_failures + 1;
  const rows = await query<{ enabled: boolean }>(
    `update socialapp.autopost_feeds set last_checked_at = now(), last_error = $2,
       baseline_done = baseline_done or $3,
       consecutive_failures = consecutive_failures + 1,
       disabled_reason = case when enabled and $4 then $5 else disabled_reason end,
       enabled = case when $4 then false else enabled end,
       next_check_at = now() + ($6::bigint * interval '1 millisecond'), updated_at = now()
     where id = $1
     returning enabled`,
    [feed.id, error.slice(0, 500), baselineDone, shouldAutoDisable(failures), AUTO_DISABLED_REASON, nextCheckDelayMs(failures)],
  );
  return { ok: false, created: 0, drafts: 0, error, disabled: feed.enabled && rows[0]?.enabled === false };
}

type ClaimRow = { id: string; item_hash: string; inserted: boolean };

async function checkFeed(feed: AutoPostFeed, deps: AutoPostDeps): Promise<FeedCheckResult> {
  const started = Date.now();
  const fetched = await fetchFeed(feed.url, deps);
  if (!fetched.ok) return recordFailure(feed, fetched.error, false);

  // One row per item hash; `inserted` is true only for the run that created the row, so two
  // overlapping checks of the same feed can never both post an item.
  const byHash = new Map<string, FeedItem>();
  for (const item of fetched.feed.items) {
    const key = itemKey(item);
    if (!byHash.has(key)) byHash.set(key, item);
  }
  const hashes = [...byHash.keys()];
  const claimed = hashes.length === 0 ? [] : await query<ClaimRow>(
    `insert into socialapp.autopost_items (feed_id, item_hash, title, url)
     select $1, x.h, x.t, x.u from unnest($2::text[], $3::text[], $4::text[]) as x(h, t, u)
     on conflict (feed_id, item_hash) do update set last_seen_at = now()
     returning id, item_hash, (xmax = 0) as inserted`,
    [feed.id, hashes, hashes.map((h) => byHash.get(h)!.title.slice(0, 300)), hashes.map((h) => byHash.get(h)!.link)],
  );
  const fresh = claimed.filter((c) => c.inserted && byHash.has(c.item_hash)).map((c) => ({ rowId: c.id, item: byHash.get(c.item_hash)!, publishedAt: byHash.get(c.item_hash)!.publishedAt }));
  const decisions = decideNewItems(fresh, {
    baselineDone: feed.baseline_done,
    startWithLatest: feed.start_with_latest,
    watchFrom: new Date(feed.watch_from),
  });

  for (const action of ["seen", "skipped"] as const) {
    const rows = decisions.filter((d) => d.action === action);
    // Rows with the same note are closed together (at most two notes exist).
    for (const note of new Set(rows.map((d) => d.note))) {
      await query("update socialapp.autopost_items set status = $2, note = $3 where id = any($1::bigint[])", [
        rows.filter((d) => d.note === note).map((d) => d.item.rowId),
        action,
        note,
      ]);
    }
  }

  const result: FeedCheckResult = { ok: true, created: 0, drafts: 0, error: null, disabled: false };
  let lastPosted: FeedItem | null = null;
  let note: string | null = null;
  let failures = 0;
  const toPost = decisions.filter((d) => d.action === "post");
  for (let i = 0; i < toPost.length; i++) {
    const { rowId, item } = toPost[i].item;
    if (Date.now() - started > FEED_SOFT_DEADLINE_MS) {
      // Out of time: release the claims not started yet so the next check picks them up.
      await query("delete from socialapp.autopost_items where id = any($1::bigint[]) and status = 'pending'", [toPost.slice(i).map((d) => d.item.rowId)]);
      break;
    }
    let outcome: ItemOutcome;
    try {
      outcome = await createPostForItem(feed, item, i, deps);
    } catch (err) {
      outcome = { ok: false, error: "Could not create the post. " + cleanError(err, 200) };
    }
    if (outcome.ok) {
      if (outcome.draft) result.drafts += 1;
      else result.created += 1;
      lastPosted = item;
      note = outcome.note ?? note;
      await query("update socialapp.autopost_items set status = 'posted', post_id = $2, note = $3 where id = $1", [rowId, outcome.postId, outcome.note]);
    } else {
      failures += 1;
      note = outcome.error;
      // Kept as 'failed' (not retried): a retry could post twice if the first attempt half-worked.
      await query("update socialapp.autopost_items set status = 'failed', note = $2 where id = $1", [rowId, outcome.error.slice(0, 500)]);
    }
  }

  if (failures > 0 && !lastPosted) {
    return recordFailure(feed, `The feed was read, but a post could not be created: ${note}`, true);
  }
  await query(
    `update socialapp.autopost_feeds set last_checked_at = now(), baseline_done = true, consecutive_failures = 0, last_error = $2,
       last_item_title = coalesce($3, last_item_title), last_item_url = coalesce($4, last_item_url),
       last_item_at = case when $5 then now() else last_item_at end,
       next_check_at = now() + ($6::bigint * interval '1 millisecond'), updated_at = now()
     where id = $1`,
    [feed.id, note ? note.slice(0, 500) : null, lastPosted ? lastPosted.title.slice(0, 300) || lastPosted.link : null, lastPosted ? lastPosted.link || null : null, lastPosted !== null, nextCheckDelayMs(0)],
  );
  result.error = note;
  return result;
}

/** checkFeed with a hard time limit and no exceptions: one slow or broken feed never stalls the job. */
async function checkFeedSafely(feed: AutoPostFeed, deps: AutoPostDeps): Promise<FeedCheckResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fail = async (error: string): Promise<FeedCheckResult> => {
    try {
      return await recordFailure(feed, error, false);
    } catch {
      return { ok: false, created: 0, drafts: 0, error, disabled: false };
    }
  };
  const timeout = new Promise<FeedCheckResult>((resolve) => {
    timer = setTimeout(() => resolve(fail("Checking this feed took too long. It will be tried again later.")), FEED_HARD_TIMEOUT_MS);
  });
  const work = checkFeed(feed, deps).catch((err) => {
    if (isMissingSchema(err)) return { ok: false, created: 0, drafts: 0, error: NOT_READY, disabled: false };
    console.error("autopost: check failed", feed.id, cleanError(err));
    return fail("Something went wrong while checking this feed. It will be tried again later.");
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// ---------- worker ----------

export type AutoPostRunResult = { checked: number; created: number; drafts: number; failed: number; disabled: number };

/**
 * Checks the feeds that are due (run at the end of the publish-posts job). A claimed feed's next
 * check moves an hour ahead inside the claim itself, so an overlapping run skips it. Never throws.
 */
export async function runAutoPostFeeds(opts: { limit?: number } & AutoPostDeps = {}): Promise<AutoPostRunResult> {
  const result: AutoPostRunResult = { checked: 0, created: 0, drafts: 0, failed: 0, disabled: 0 };
  if (!isDbConfigured()) return result;
  try {
    const due = await query<AutoPostFeed>(
      `update socialapp.autopost_feeds f set next_check_at = now() + interval '1 hour', updated_at = now()
        where f.id in (
          select f2.id from socialapp.autopost_feeds f2
           where f2.enabled and f2.next_check_at <= now()
           order by f2.next_check_at
           limit $1
           for update skip locked)
        returning ${FEED_COLUMNS_F}`,
      [Math.max(1, Math.min(opts.limit ?? 5, 20))],
    );
    if (due.length === 0) return result;
    // Different feeds are independent: check them side by side so the job stays short.
    const outcomes = await Promise.all(due.map((feed) => checkFeedSafely(feed, opts)));
    for (const o of outcomes) {
      result.checked += 1;
      result.created += o.created;
      result.drafts += o.drafts;
      if (!o.ok) result.failed += 1;
      if (o.disabled) result.disabled += 1;
    }
    // Item rows that left the feed long ago are no longer needed to prevent a repeat.
    await query(
      `delete from socialapp.autopost_items where id in (
         select id from socialapp.autopost_items where last_seen_at < now() - ($1::int * interval '1 day') limit 500)`,
      [ITEM_RETENTION_DAYS],
    );
  } catch (err) {
    if (!isMissingSchema(err)) console.error("autopost: run failed", cleanError(err));
  }
  return result;
}

/** "Run now": checks one feed right away (also a switched-off one, to test a fix). Never throws. */
export async function runFeedNow(ownerId: string, id: string, deps: AutoPostDeps = {}): Promise<FeedCheckResult> {
  try {
    const rows = await query<AutoPostFeed>(
      `update socialapp.autopost_feeds f set next_check_at = now() + interval '1 hour', updated_at = now()
        where f.id = $1 and f.user_id = $2 returning ${FEED_COLUMNS_F}`,
      [id, ownerId],
    );
    if (!rows[0]) return { ok: false, created: 0, drafts: 0, error: "That feed wasn't found. It may have been deleted.", disabled: false };
    return await checkFeedSafely(rows[0], deps);
  } catch (err) {
    if (!isMissingSchema(err)) console.error("autopost: run now failed", id, cleanError(err));
    return { ok: false, created: 0, drafts: 0, error: isMissingSchema(err) ? NOT_READY : "Could not check the feed. Please try again.", disabled: false };
  }
}

// ---------- Settings > Auto Post ----------

export type ChannelOption = { platform: string; label: string; accounts: AccountChoice[] };

/** Networks that only take video (a feed item never has one) are not offered. */
const VIDEO_ONLY = new Set(["youtube", "tiktok"]);

/** The connected networks a feed can post to; `accounts` is filled when a network has two or more. */
export async function loadFeedChannelOptions(ownerId: string): Promise<ChannelOption[]> {
  if (!isDbConfigured()) return [];
  try {
    const social = await query<SocialAccountChoiceRow>(
      "select id, platform, username, page_name, auth_type, page_id from socialapp.social_accounts where user_id=$1 and status='active' order by created_at",
      [ownerId],
    );
    const choices = buildAccountChoices(social, []);
    const connected = new Set<string>();
    for (const row of social) {
      connected.add(row.platform);
      if (row.platform === "instagram" && row.auth_type === "facebook_login" && row.page_id) connected.add("facebook");
    }
    return PLATFORM_IDS.filter((p) => connected.has(p) && !VIDEO_ONLY.has(p) && ALLOWED_PLATFORMS.includes(p)).map((p) => ({
      platform: p,
      label: PLATFORMS[p].label,
      accounts: choices[p] ?? [],
    }));
  } catch {
    return [];
  }
}

export async function listAutoPostFeeds(ownerId: string): Promise<AutoPostFeed[]> {
  if (!isDbConfigured()) return [];
  try {
    return await query<AutoPostFeed>(`select ${FEED_COLUMNS} from socialapp.autopost_feeds where user_id=$1 order by created_at`, [ownerId]);
  } catch {
    return [];
  }
}

type SaveResult = { ok: true; id: string } | { ok: false; error: string };

async function validated(ownerId: string, input: FeedSettingsInput) {
  const options = await loadFeedChannelOptions(ownerId);
  const normal = normalizeFeedSettings(input, options.map((o) => o.platform));
  if (!normal.ok) return normal;
  const { settings } = normal;
  // Picked accounts must belong to this workspace and that network (same check as the composer).
  const picked = await resolvePickedAccounts(ownerId, postablePlatforms(settings.platforms), settings.accounts);
  if (!picked.ok) return picked;
  return normal;
}

/** Adds a feed: the form is validated, the plan limit checked and the feed fetched once to prove it works. */
export async function createAutoPostFeed(ownerId: string, input: FeedSettingsInput, deps: AutoPostDeps = {}): Promise<SaveResult> {
  try {
    const valid = await validated(ownerId, input);
    if (!valid.ok) return valid;
    const s = valid.settings;
    const [plan, counted] = await Promise.all([
      planForUser(ownerId),
      query<{ n: number }>("select count(*)::int as n from socialapp.autopost_feeds where user_id=$1", [ownerId]),
    ]);
    if (!autoPostFeedAllowed(counted[0]?.n ?? 0, plan)) return { ok: false, error: autoPostLimitMessage(PLAN_LIMITS[plan].autoPostFeeds, plan) };
    const feed = await fetchFeed(s.url, deps);
    if (!feed.ok) return feed;
    const rows = await query<{ id: string }>(
      `insert into socialapp.autopost_feeds (user_id, title, url, platforms, accounts, template, use_ai, attach_image, start_with_latest, action)
       values ($1, $2, $3, $4::text[], $5::jsonb, $6, $7, $8, $9, $10) returning id`,
      [ownerId, s.title, s.url, s.platforms, JSON.stringify(s.accounts), s.template, s.useAi, s.attachImage, s.startWithLatest, s.action],
    );
    return rows[0] ? { ok: true, id: rows[0].id } : { ok: false, error: "Could not save the feed. Please try again." };
  } catch (err) {
    if (isMissingSchema(err)) return { ok: false, error: NOT_READY };
    console.error("autopost: create failed", ownerId, cleanError(err));
    return { ok: false, error: "Could not save the feed. Please try again." };
  }
}

/**
 * Saves changes to a feed. A new address starts over: what the old feed had seen is forgotten and
 * only items published from now on are used (plus the latest one, when that option is ticked).
 */
export async function updateAutoPostFeed(ownerId: string, id: string, input: FeedSettingsInput, deps: AutoPostDeps = {}): Promise<SaveResult> {
  try {
    const valid = await validated(ownerId, input);
    if (!valid.ok) return valid;
    const s = valid.settings;
    const current = await query<{ url: string }>("select url from socialapp.autopost_feeds where id=$1 and user_id=$2", [id, ownerId]);
    if (!current[0]) return { ok: false, error: "That feed wasn't found. It may have been deleted." };
    const urlChanged = current[0].url !== s.url;
    if (urlChanged) {
      const feed = await fetchFeed(s.url, deps);
      if (!feed.ok) return feed;
    }
    const rows = await query<{ id: string }>(
      `update socialapp.autopost_feeds set title=$3, url=$4, platforms=$5::text[], accounts=$6::jsonb, template=$7, use_ai=$8,
         attach_image=$9, start_with_latest=$10, action=$11, updated_at=now(),
         baseline_done = case when $12 then false else baseline_done end,
         watch_from = case when $12 then now() else watch_from end,
         next_check_at = case when $12 then now() else next_check_at end,
         consecutive_failures = case when $12 then 0 else consecutive_failures end,
         last_error = case when $12 then null else last_error end
       where id=$1 and user_id=$2 returning id`,
      [id, ownerId, s.title, s.url, s.platforms, JSON.stringify(s.accounts), s.template, s.useAi, s.attachImage, s.startWithLatest, s.action, urlChanged],
    );
    if (!rows[0]) return { ok: false, error: "That feed wasn't found. It may have been deleted." };
    if (urlChanged) await query("delete from socialapp.autopost_items where feed_id=$1", [id]);
    return { ok: true, id };
  } catch (err) {
    if (isMissingSchema(err)) return { ok: false, error: NOT_READY };
    console.error("autopost: update failed", id, cleanError(err));
    return { ok: false, error: "Could not save the feed. Please try again." };
  }
}

/** Switch on (clears the failure count and reason, checks within a minute) or off. */
export async function setAutoPostEnabled(ownerId: string, id: string, enabled: boolean): Promise<void> {
  if (enabled) {
    await query(
      "update socialapp.autopost_feeds set enabled=true, consecutive_failures=0, disabled_reason=null, last_error=null, next_check_at=now(), updated_at=now() where id=$1 and user_id=$2",
      [id, ownerId],
    );
    return;
  }
  await query("update socialapp.autopost_feeds set enabled=false, disabled_reason=null, updated_at=now() where id=$1 and user_id=$2", [id, ownerId]);
}

export async function deleteAutoPostFeed(ownerId: string, id: string): Promise<void> {
  await query("delete from socialapp.autopost_feeds where id=$1 and user_id=$2", [id, ownerId]);
}
