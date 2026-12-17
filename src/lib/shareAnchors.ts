// Shared post preview (/share/<token>): the pure, client-safe half. Cleaning of hostile input,
// text-selection anchors ("this comment is about characters 12-40 of the Instagram caption"),
// "the text changed since" detection and splitting a caption into highlighted segments.
// The server half (tokens, queries) is src/lib/postShare.ts.

export const SHARE_COMMENT_MAX = 2000;
export const SHARE_NAME_MAX = 60;
export const SHARE_QUOTE_MAX = 1000;
export const SHARE_COMMENTS_PER_POST = 500;
/** Anchor target of the caption every network without its own caption posts. */
export const MAIN_CAPTION = "main";

export type ShareAnchor = { target: string; start: number; end: number; quote: string };

/** One comment as the public page sees it. No user ids, e-mails or workspace data. */
export type ShareComment = {
  id: string;
  parentId: string | null;
  authorName: string;
  /** Written by a signed-in member of the post's workspace. */
  isTeam: boolean;
  body: string;
  anchor: ShareAnchor | null;
  resolved: boolean;
  createdAt: string;
};

// C0/C1 controls (keeping \n and \t), zero-width space, BOM and the bidi override/isolate characters
// that can visually reorder a line. Zero-width joiners stay: emoji sequences and some scripts need them.
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const INVISIBLE_ONLY = /^[\s\u200C\u200D\u2060\u00AD]*$/;

/** A comment body ready to store, or null when it is empty / only invisible characters / too long. */
export function cleanCommentBody(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > SHARE_COMMENT_MAX * 4) return null;
  const text = raw
    .replace(/\r\n?/g, "\n")
    .replace(UNSAFE_CHARS, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text || INVISIBLE_ONLY.test(text) || text.length > SHARE_COMMENT_MAX) return null;
  return text;
}

/** A one-line display name for an outside reviewer, or null when nothing usable is left. */
export function cleanDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  const name = raw.replace(UNSAFE_CHARS, "").replace(/\s+/g, " ").trim();
  if (!name || INVISIBLE_ONLY.test(name)) return null;
  return name.slice(0, SHARE_NAME_MAX).trim();
}

/** Shape check of an anchor sent by the browser: null = no anchor, "invalid" = reject the request. */
export function parseAnchor(raw: unknown): ShareAnchor | null | "invalid" {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object") return "invalid";
  const { target, start, end, quote } = raw as Record<string, unknown>;
  if (typeof target !== "string" || !/^[a-z0-9_]{1,40}$/.test(target)) return "invalid";
  if (typeof start !== "number" || typeof end !== "number" || !Number.isInteger(start) || !Number.isInteger(end)) return "invalid";
  if (start < 0 || end <= start || end - start > SHARE_QUOTE_MAX) return "invalid";
  if (typeof quote !== "string" || quote.length !== end - start || !quote.trim()) return "invalid";
  return { target, start, end, quote };
}

/** True while the caption still has exactly the quoted text at the anchored range. */
export function anchorMatches(text: string | undefined, anchor: ShareAnchor): boolean {
  return typeof text === "string" && anchor.end <= text.length && text.slice(anchor.start, anchor.end) === anchor.quote;
}

/**
 * Full check for a new comment: the anchor must be well formed, point at a caption this post has,
 * and quote the text that is there right now.
 */
export function validateAnchor(
  raw: unknown,
  captions: Readonly<Record<string, string>>,
): { ok: true; anchor: ShareAnchor | null } | { ok: false; reason: "invalid" | "changed" } {
  const anchor = parseAnchor(raw);
  if (anchor === "invalid") return { ok: false, reason: "invalid" };
  if (!anchor) return { ok: true, anchor: null };
  if (!Object.hasOwn(captions, anchor.target)) return { ok: false, reason: "invalid" };
  if (!anchorMatches(captions[anchor.target], anchor)) return { ok: false, reason: "changed" };
  return { ok: true, anchor };
}

export type CaptionView = { platform: string; target: string; text: string };

/**
 * Which caption each target network posts. A network with its own caption (caption_override, same
 * `override ?? caption` rule as the publisher) is anchored by its network id; the others share "main".
 */
export function captionViews(
  mainCaption: string,
  targets: readonly { platform: string; captionOverride: string | null }[],
): { views: CaptionView[]; texts: Record<string, string> } {
  const views: CaptionView[] = [];
  const texts: Record<string, string> = {};
  for (const t of targets) {
    if (views.some((v) => v.platform === t.platform)) continue;
    const own = t.captionOverride !== null && t.captionOverride !== undefined;
    const target = own ? t.platform : MAIN_CAPTION;
    const text = own ? (t.captionOverride as string) : mainCaption;
    views.push({ platform: t.platform, target, text });
    texts[target] = text;
  }
  if (views.length === 0) texts[MAIN_CAPTION] = mainCaption;
  return { views, texts };
}

export type HighlightRange = { id: string; start: number; end: number };
export type HighlightSegment = { text: string; start: number; ids: string[] };

/**
 * Splits a caption into consecutive segments, each tagged with the comments whose range covers it
 * (ranges may overlap). Out-of-bounds or empty ranges are ignored. Joining the segments' text always
 * gives back the caption, so selection offsets measured in the rendered text stay valid.
 */
export function highlightSegments(text: string, ranges: readonly HighlightRange[]): HighlightSegment[] {
  const valid = ranges.filter((r) => Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 0 && r.end > r.start && r.end <= text.length);
  const cuts = [...new Set([0, text.length, ...valid.flatMap((r) => [r.start, r.end])])].sort((a, b) => a - b);
  const out: HighlightSegment[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i];
    const end = cuts[i + 1];
    if (end <= start) continue;
    out.push({ text: text.slice(start, end), start, ids: valid.filter((r) => r.start <= start && r.end >= end).map((r) => r.id) });
  }
  return out;
}

/** Top-level comments oldest first, each with its replies oldest first. Orphan replies are dropped. */
export function threadComments(comments: readonly ShareComment[]): { comment: ShareComment; replies: ShareComment[] }[] {
  const byTime = (a: ShareComment, b: ShareComment) => a.createdAt.localeCompare(b.createdAt);
  const roots = comments.filter((c) => !c.parentId).sort(byTime);
  return roots.map((comment) => ({ comment, replies: comments.filter((c) => c.parentId === comment.id).sort(byTime) }));
}

/** Short one-line excerpt of a comment for notifications. */
export function commentExcerpt(body: string, max = 140): string {
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
