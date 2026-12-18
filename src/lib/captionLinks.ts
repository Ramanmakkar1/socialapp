// Caption link shortening (the pure helpers are client-safe; db code is imported lazily). At publish time each http(s) link in a caption becomes a
// Poskoo short link (/l/<code>, src/lib/links.ts) so clicks are counted per post in Insights.
// The stored caption / draft is never changed: only the text sent to the network is rewritten.
import { BRAND } from "@/lib/brand";

/**
 * Networks where links are not shortened: Instagram captions do not make links clickable, YouTube
 * flags shortened links in descriptions, and Pinterest rejects / demotes shortener domains.
 */
export const NO_SHORTEN_PLATFORMS: ReadonlySet<string> = new Set(["instagram", "youtube", "pinterest"]);

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING = /[.,;:!?'"*_~]+$/;

export type CaptionUrl = { url: string; start: number; end: number };

/** Strip punctuation that ends a sentence rather than the URL, and unbalanced closing brackets. */
function trimUrl(raw: string): string {
  let url = raw;
  for (;;) {
    const before = url;
    url = url.replace(TRAILING, "");
    for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]] as const) {
      while (url.endsWith(close) && url.split(close).length > url.split(open).length) url = url.slice(0, -1);
    }
    if (url === before) return url;
  }
}

/** The http(s) links in a caption, in order, with their positions. */
export function findCaptionUrls(text: string): CaptionUrl[] {
  const out: CaptionUrl[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const url = trimUrl(m[0]);
    if (!/^https?:\/\/[^/?#\s]+\.[^/?#\s]+/i.test(url)) continue; // needs a host with a dot
    out.push({ url, start: m.index, end: m.index + url.length });
  }
  return out;
}

/** True for links that already are Poskoo short links (never shortened twice). */
export function isOwnShortLink(url: string, base: string = BRAND.url): boolean {
  try {
    const u = new URL(url);
    const b = new URL(base);
    return u.host.toLowerCase() === b.host.toLowerCase() && u.pathname.startsWith("/l/");
  } catch {
    return false;
  }
}

/** Per-post toggle wins; null / undefined follows the workspace setting (Settings, default off). */
export function shouldShortenLinks(userSetting: boolean | null | undefined, postSetting: boolean | null | undefined): boolean {
  return typeof postSetting === "boolean" ? postSetting : userSetting === true;
}

/** Pure: replace each link the mapper returns a new value for; everything else is kept as written. */
export async function replaceCaptionUrls(text: string, map: (url: string) => Promise<string | null>): Promise<string> {
  const urls = findCaptionUrls(text);
  if (urls.length === 0) return text;
  const cache = new Map<string, string | null>();
  let out = "";
  let pos = 0;
  for (const { url, start, end } of urls) {
    if (!cache.has(url)) cache.set(url, await map(url));
    const next = cache.get(url);
    out += text.slice(pos, start) + (next ?? url);
    pos = end;
  }
  return out + text.slice(pos);
}

export type ShortenCaptionInput = {
  userId: string;
  postId: string;
  platform: string;
  text: string;
  /** Result of shouldShortenLinks(users.shorten_links, scheduled_posts.shorten_links). */
  enabled: boolean;
  /** Test seam; defaults to the per-post short link (links.ts). */
  shorten?: (userId: string, postId: string, url: string) => Promise<string>;
};

/**
 * The caption to send to one network with its links shortened. Idempotent (same post + URL → same
 * code), never re-shortens a Poskoo short link, skips Instagram / YouTube / Pinterest, and on any
 * error returns the original text so shortening can never block a post.
 */
export async function shortenCaptionLinks(input: ShortenCaptionInput): Promise<string> {
  const { userId, postId, platform, text, enabled } = input;
  if (!enabled || !text || NO_SHORTEN_PLATFORMS.has(platform)) return text;
  try {
    const shorten = input.shorten ?? (await import("@/lib/links")).shortLinkForPost;
    return await replaceCaptionUrls(text, async (url) => (isOwnShortLink(url) ? null : shorten(userId, postId, url)));
  } catch {
    console.error("shortenCaptionLinks: shortening failed, sending the original caption");
    return text;
  }
}

/**
 * Publisher entry point: the text to send for one post target. Reads the post's toggle and the
 * workspace setting only when the caption has a link and the network allows shortening, so most
 * posts cost no extra query. Never throws.
 */
export async function captionForTarget(userId: string, postId: string, platform: string, text: string): Promise<string> {
  if (!text || NO_SHORTEN_PLATFORMS.has(platform) || findCaptionUrls(text).every((u) => isOwnShortLink(u.url))) return text;
  try {
    const { query } = await import("@/lib/db");
    const rows = await query<{ post: boolean | null; user: boolean | null }>(
      `select p.shorten_links as post, u.shorten_links as "user"
       from socialapp.scheduled_posts p join socialapp.users u on u.id = p.user_id
       where p.id = $1 and p.user_id = $2`,
      [postId, userId],
    );
    const enabled = rows[0] ? shouldShortenLinks(rows[0].user, rows[0].post) : false;
    return await shortenCaptionLinks({ userId, postId, platform, text, enabled });
  } catch {
    return text; // columns missing before migration 085, db hiccup: post the caption as written
  }
}

/** Composer / REST input → scheduled_posts.shorten_links: true, false, or null (follow Settings). */
export function parseShortenLinks(value: unknown): boolean | null {
  if (value === true || value === "on" || value === "true") return true;
  if (value === false || value === "off" || value === "false") return false;
  return null;
}
