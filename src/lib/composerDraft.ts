// Pure helpers for the post composer: draft -> initial state, and the exact schedule instant.
// No React, no DB: safe to unit test.
import { PLATFORM_IDS, type PlatformId } from "@/lib/platforms";
import { parseRepeatRule, type RepeatRule } from "@/lib/repeatPosts";
import { parseThread, type ThreadPart } from "@/lib/threadParts";

export type ComposerDraftInitial = {
  id: string;
  caption: string;
  firstComment: string;
  tags: string[];
  platforms: string[];
  overrides: Partial<Record<PlatformId, string>>;
  mediaUrls: string[];
  /** Alt text per media URL (image descriptions). */
  mediaAlts?: Record<string, string>;
  /** Cover frame per video URL, in milliseconds. */
  mediaCovers?: Record<string, number>;
  igFormat: "feed" | "story";
  dmRuleId: string | null;
  /** Exact UTC instant (ISO string) or null. */
  scheduledAt: string | null;
  /** The post's status; scheduled posts open in the composer for editing too. */
  status?: "draft" | "scheduled";
  /** Saved per-network options (post_targets.net_options) keyed by platform. */
  netOptions?: Partial<Record<string, unknown>>;
  /** Accounts picked per network (multi-account targeting); networks left out use the default account. */
  accounts?: Partial<Record<string, string[]>>;
  /** Extra parts after the main post (scheduled_posts.thread): thread replies / follow-up comments. */
  thread?: unknown;
  /** Repeat rule (scheduled_posts.repeat_rule), null = does not repeat. */
  repeat?: unknown;
  /** Per-post link shortening (scheduled_posts.shorten_links): null = follow the Settings default. */
  shortenLinks?: boolean | null;
  /** YouTube title / tags / privacy / Shorts / made for kids (post_targets.yt_metadata). */
  youtube?: unknown;
};

export type ComposerState = {
  draftId: string | undefined;
  mainCaption: string;
  firstComment: string;
  tags: string[];
  enabled: Record<PlatformId, boolean>;
  customize: Record<PlatformId, boolean>;
  customCaption: Record<PlatformId, string>;
  mediaUrls: string[];
  igFormat: "feed" | "story";
  selectedRuleId: string;
  thread: ThreadPart[];
  repeat: RepeatRule | null;
  shortenLinks: boolean | null;
};

function fill<T>(value: T, over: Partial<Record<PlatformId, T>> = {}): Record<PlatformId, T> {
  const out = {} as Record<PlatformId, T>;
  for (const p of PLATFORM_IDS) out[p] = over[p] ?? value;
  return out;
}

export function blankComposerState(): ComposerState {
  return {
    draftId: undefined,
    mainCaption: "",
    firstComment: "",
    tags: [],
    enabled: fill(false, { instagram: true }),
    customize: fill(false),
    customCaption: fill(""),
    mediaUrls: [""],
    igFormat: "feed",
    selectedRuleId: "",
    thread: [],
    repeat: null,
    shortenLinks: null,
  };
}

/**
 * Initial composer state for a saved draft (or a blank composer). Used as the lazy initial
 * state, so a draft opened directly by URL renders filled in on the very first render, and the
 * composer is keyed by draft id so switching drafts never shows the previous one (bug d).
 */
export function composerStateFromDraft(draft?: ComposerDraftInitial | null): ComposerState {
  if (!draft) return blankComposerState();
  const overrides = draft.overrides ?? {};
  const hasOverride = (p: PlatformId) => Object.prototype.hasOwnProperty.call(overrides, p);
  return {
    draftId: draft.id,
    mainCaption: draft.caption ?? "",
    firstComment: draft.firstComment ?? "",
    tags: [...(draft.tags ?? [])],
    // Every saved network is restored: saving rewrites the targets, so one left out here is lost.
    // A draft saved with no platform still opens with Instagram on.
    enabled: fill(false, {
      ...Object.fromEntries(PLATFORM_IDS.map((p) => [p, draft.platforms.includes(p)])),
      ...(draft.platforms.length === 0 ? { instagram: true } : {}),
    }),
    customize: fill(false, Object.fromEntries(PLATFORM_IDS.map((p) => [p, hasOverride(p)]))),
    customCaption: fill("", Object.fromEntries(PLATFORM_IDS.map((p) => [p, overrides[p] ?? ""]))),
    mediaUrls: draft.mediaUrls.length ? [...draft.mediaUrls] : [""],
    igFormat: draft.igFormat === "story" ? "story" : "feed",
    selectedRuleId: draft.dmRuleId ?? "",
    // Stored values are re-checked on the way in, so an old or hand-edited row never breaks the editor.
    thread: parseThread(draft.thread),
    repeat: parseRepeatRule(draft.repeat),
    shortenLinks: typeof draft.shortenLinks === "boolean" ? draft.shortenLinks : null,
  };
}

/** A network that is not connected (any more) can't be switched on, but one a saved post still has can be switched off. */
export function canToggleNetwork(connected: boolean, on: boolean): boolean {
  return connected || on;
}

/** Threads publishes one image (src/lib/publisher.ts): said before saving when a post has more. */
export function threadsImageWarning(threadsOn: boolean, mediaCount: number): string | null {
  return threadsOn && mediaCount > 1 ? "Threads gets only the first image of this post." : null;
}

export type YouTubeFields = { title: string; tags: string; privacy: "public" | "unlisted" | "private"; shorts: boolean; madeForKids: boolean | null };

/** The composer's YouTube fields from a saved post (a new post starts empty and public). */
export function youtubeFieldsFromDraft(raw: unknown): YouTubeFields {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    title: typeof o.title === "string" ? o.title : "",
    tags: Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === "string").join(", ") : "",
    privacy: o.privacy === "unlisted" || o.privacy === "private" ? o.privacy : "public",
    shorts: o.shorts === true,
    madeForKids: typeof o.madeForKids === "boolean" ? o.madeForKids : null,
  };
}

/** `YYYY-MM-DDTHH:mm` in the browser's (process's) local time zone, for <input type="datetime-local">. */
export function toLocalInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export type ScheduleOrigin = { local: string; iso: string };

/** The stored instant shown as a local input value, remembered so an untouched time saves unchanged. */
export function scheduleOrigin(iso: string | null | undefined): ScheduleOrigin | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return { local: toLocalInputValue(d), iso: d.toISOString() };
}

/**
 * The UTC instant to save for the schedule input (bug e). An untouched value keeps the
 * draft's exact stored instant (local wall times are ambiguous across DST and drop seconds).
 * A changed value is read in the local time zone and must round-trip (no DST-gap times).
 */
export function scheduleInstantForSave(
  localValue: string,
  origin: ScheduleOrigin | null,
): { ok: true; iso: string | null } | { ok: false } {
  if (!localValue) return { ok: true, iso: null };
  if (origin && origin.local === localValue) return { ok: true, iso: origin.iso };
  const d = new Date(localValue);
  if (Number.isNaN(d.getTime()) || toLocalInputValue(d) !== localValue) return { ok: false };
  return { ok: true, iso: d.toISOString() };
}
