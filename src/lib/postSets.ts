// Sets, the pure part: a set is a named, reusable composer preset (networks, picked accounts, main
// caption, per-network captions, tags, first comment and per-network options). It never holds media
// or a date. Client-safe: no database here (see src/lib/postSetStore.ts). Table: socialapp.post_sets
// (migration 058). The older "post templates" (caption + first comment + tags) are a separate feature.
import { initialPicks, type AccountChoices } from "@/lib/accountChoices";
import { blankComposerState, type ComposerState } from "@/lib/composerDraft";
import { PLATFORM_IDS, type PlatformId } from "@/lib/platforms";
import { parseTags, tagValidationError } from "@/lib/tagFilter";

export const SET_NAME_MAX = 80;
/** Sets a workspace can keep. */
export const SET_LIMIT = 50;
const CAPTION_MAX = 63206;
const FIRST_COMMENT_MAX = 2200;
const NET_OPTIONS_MAX_JSON = 8000;
const ACCOUNTS_PER_NETWORK = 50;

export type SetYouTube = { title: string; tags: string; privacy: "public" | "unlisted" | "private"; shorts: boolean };

export type SetContent = {
  /** Selected networks, in the order they were saved. */
  platforms: PlatformId[];
  /** Picked account ids per network (only networks with several connected accounts). */
  accounts: Record<string, string[]>;
  caption: string;
  /** Per-network caption overrides ("Customize for this network"). */
  overrides: Partial<Record<PlatformId, string>>;
  tags: string[];
  firstComment: string;
  igFormat: "feed" | "story";
  /** Per-network options as the composer keeps them (TikTok, Pinterest, GBP, LinkedIn…). */
  netOptions: Record<string, Record<string, unknown>>;
  youtube: SetYouTube | null;
};

export type PostSet = { id: string; name: string; content: SetContent };

function isPlatform(v: unknown): v is PlatformId {
  return typeof v === "string" && (PLATFORM_IDS as string[]).includes(v);
}

function plainObject(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/**
 * Any stored or submitted value as a well-formed SetContent. Unknown networks, wrong types and
 * oversized pieces are dropped, so the composer can apply the result without further checks. Used
 * on the way into the database and again on the way out.
 */
export function cleanSetContent(raw: unknown): SetContent {
  const src = plainObject(raw) ?? {};
  const platforms = [...new Set(Array.isArray(src.platforms) ? src.platforms.filter(isPlatform) : [])];

  const accounts: Record<string, string[]> = {};
  for (const [platform, ids] of Object.entries(plainObject(src.accounts) ?? {})) {
    if (!platforms.includes(platform as PlatformId) || !Array.isArray(ids)) continue;
    const list = [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 64))].slice(0, ACCOUNTS_PER_NETWORK);
    if (list.length) accounts[platform] = list;
  }

  const overrides: Partial<Record<PlatformId, string>> = {};
  for (const [platform, value] of Object.entries(plainObject(src.overrides) ?? {})) {
    if (platforms.includes(platform as PlatformId) && typeof value === "string") overrides[platform as PlatformId] = value.slice(0, CAPTION_MAX);
  }

  const netOptions: Record<string, Record<string, unknown>> = {};
  for (const [platform, value] of Object.entries(plainObject(src.netOptions) ?? {})) {
    const options = plainObject(value);
    if (!options || !platforms.includes(platform as PlatformId) || Object.keys(options).length === 0) continue;
    let json: string;
    try {
      json = JSON.stringify(options);
    } catch {
      continue;
    }
    if (json.length <= NET_OPTIONS_MAX_JSON) netOptions[platform] = JSON.parse(json) as Record<string, unknown>;
  }

  const yt = plainObject(src.youtube);
  const youtube: SetYouTube | null =
    yt && platforms.includes("youtube")
      ? {
          title: text(yt.title, 100),
          tags: text(yt.tags, 500),
          privacy: yt.privacy === "unlisted" || yt.privacy === "private" ? yt.privacy : "public",
          shorts: yt.shorts === true,
        }
      : null;

  return {
    platforms,
    accounts,
    caption: text(src.caption, CAPTION_MAX),
    overrides,
    tags: parseTags(Array.isArray(src.tags) ? src.tags.filter((t): t is string => typeof t === "string") : []).slice(0, 10).map((t) => t.slice(0, 50)),
    firstComment: text(src.firstComment, FIRST_COMMENT_MAX),
    igFormat: src.igFormat === "story" && platforms.includes("instagram") ? "story" : "feed",
    netOptions,
    youtube,
  };
}

/** Cleans a set name, or says what is wrong with it. */
export function cleanSetName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) return { ok: false, error: "Give the set a name." };
  if (name.length > SET_NAME_MAX) return { ok: false, error: `Set names must be ${SET_NAME_MAX} characters or fewer.` };
  return { ok: true, name };
}

/** Why this content cannot be saved as a set, or null. Checked BEFORE cleaning, so nothing is cut silently. */
export function setContentError(raw: unknown): string | null {
  const src = plainObject(raw);
  if (!src) return "There is nothing to save yet.";
  if (!Array.isArray(src.platforms) || src.platforms.filter(isPlatform).length === 0) return "Pick at least one channel before saving a set.";
  const captions = [src.caption, ...Object.values(plainObject(src.overrides) ?? {})];
  if (captions.some((c) => typeof c === "string" && c.length > CAPTION_MAX)) return "A caption in this set is too long.";
  if (typeof src.firstComment === "string" && src.firstComment.length > FIRST_COMMENT_MAX) return "First comment must be 2,200 characters or fewer.";
  return tagValidationError(parseTags(Array.isArray(src.tags) ? src.tags.filter((t): t is string => typeof t === "string") : []));
}

/** The parts of the composer a set remembers (no media, no date, no Auto-DM rule). */
export type SetSnapshot = Pick<ComposerState, "mainCaption" | "firstComment" | "tags" | "enabled" | "customize" | "customCaption" | "igFormat"> & {
  /** Accounts picked per network; only networks that actually offer a choice are kept. */
  picked: Record<string, string[]>;
  accountChoices: AccountChoices;
  netOptions: Record<string, Record<string, unknown>>;
  youtube: SetYouTube;
};

/** What "Save as set" stores for the composer as it is right now. */
export function setContentFromComposer(s: SetSnapshot): SetContent {
  const platforms = PLATFORM_IDS.filter((p) => s.enabled[p]);
  return cleanSetContent({
    platforms,
    accounts: Object.fromEntries(platforms.filter((p) => (s.accountChoices[p]?.length ?? 0) > 1 && s.picked[p]?.length).map((p) => [p, s.picked[p]])),
    caption: s.mainCaption,
    overrides: Object.fromEntries(platforms.filter((p) => s.customize[p]).map((p) => [p, s.customCaption[p] ?? ""])),
    tags: s.tags,
    firstComment: s.firstComment,
    igFormat: s.igFormat,
    netOptions: Object.fromEntries(platforms.filter((p) => s.netOptions[p]).map((p) => [p, s.netOptions[p]])),
    youtube: s.enabled.youtube ? s.youtube : null,
  });
}

export type AppliedSet = {
  /** Composer fields to set. mediaUrls / draftId / selectedRuleId are the blank defaults: a set never changes them. */
  state: ComposerState;
  picked: Record<string, string[]>;
  netOptions: Record<string, Record<string, unknown>>;
  youtube: SetYouTube | null;
  /** The tab to show: the first network of the set that is on. */
  activeTab: PlatformId;
  /** Networks saved in the set that are not connected in this workspace any more. */
  skipped: PlatformId[];
};

/**
 * The composer state a set produces in THIS workspace today. Networks that are no longer connected
 * are left out (and reported in `skipped`), together with their caption override, options and
 * accounts; saved account picks that no longer exist fall back to the default account.
 */
export function applySet(content: SetContent, env: { livePlatforms: readonly PlatformId[]; accountChoices: AccountChoices }): AppliedSet {
  const clean = cleanSetContent(content);
  const live = clean.platforms.filter((p) => env.livePlatforms.includes(p));
  const skipped = clean.platforms.filter((p) => !env.livePlatforms.includes(p));
  const blank = blankComposerState();
  const state: ComposerState = {
    ...blank,
    mainCaption: clean.caption,
    firstComment: clean.firstComment,
    tags: [...clean.tags],
    igFormat: live.includes("instagram") ? clean.igFormat : "feed",
  };
  if (live.length > 0) {
    for (const p of PLATFORM_IDS) {
      const on = live.includes(p);
      const override = on ? clean.overrides[p] : undefined;
      state.enabled[p] = on;
      state.customize[p] = override !== undefined;
      state.customCaption[p] = override ?? "";
    }
  }
  return {
    state,
    picked: initialPicks(env.accountChoices, clean.accounts),
    netOptions: Object.fromEntries(live.filter((p) => clean.netOptions[p]).map((p) => [p, { ...clean.netOptions[p] }])),
    youtube: live.includes("youtube") ? clean.youtube : null,
    activeTab: live[0] ?? "instagram",
    skipped,
  };
}

/** Short "Instagram, TikTok +2" style summary for lists. */
export function setSummary(content: SetContent, labelOf: (p: PlatformId) => string, max = 3): string {
  if (content.platforms.length === 0) return "No channels";
  const shown = content.platforms.slice(0, max).map(labelOf).join(", ");
  const more = content.platforms.length - max;
  return more > 0 ? `${shown} +${more}` : shown;
}
