// Auto Post constants shared with the browser (the settings form). No Node imports here: the
// parser and item hashing are in src/lib/autoPost.ts, which is server-only.

export const DEFAULT_TEMPLATE = "{title}\n\n{link}";
export const MAX_TEMPLATE_CHARS = 2000;
export const MAX_TITLE_CHARS = 120;

export const FEED_ACTIONS = ["draft", "queue", "now"] as const;
export type FeedAction = (typeof FEED_ACTIONS)[number];

/**
 * Networks whose rules need the user to choose each post: Pinterest ("the end user must choose each Pin
 * to be published"), LinkedIn (API Terms: no automated posting) and Google Business Profile (automated
 * actions need prior specific consent). Auto Post only ever saves drafts for them, whatever the action.
 */
export const DRAFT_ONLY_AUTOPOST_NETWORKS: readonly string[] = ["pinterest", "linkedin", "gbp"];

export const DRAFT_ONLY_AUTOPOST_NOTE =
  "Pinterest, LinkedIn and Google Business Profile always get a draft for each new item: you review and schedule each one yourself, as their rules require.";

export function isDraftOnlyAutoPostNetwork(platform: string): boolean {
  return DRAFT_ONLY_AUTOPOST_NETWORKS.includes(platform);
}

/** Splits a feed's networks into those that follow the feed's action and those that only get drafts. */
export function splitAutoPostPlatforms<T extends string>(platforms: readonly T[]): { automated: T[]; draftOnly: T[] } {
  return {
    automated: platforms.filter((p) => !isDraftOnlyAutoPostNetwork(p)),
    draftOnly: platforms.filter((p) => isDraftOnlyAutoPostNetwork(p)),
  };
}

export const FEED_ACTION_LABEL: Record<FeedAction, string> = {
  draft: "Save as draft",
  queue: "Add to queue",
  now: "Post right away",
};
