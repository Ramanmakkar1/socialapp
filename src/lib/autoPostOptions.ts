// Auto Post constants shared with the browser (the settings form). No Node imports here: the
// parser and item hashing are in src/lib/autoPost.ts, which is server-only.

export const DEFAULT_TEMPLATE = "{title}\n\n{link}";
export const MAX_TEMPLATE_CHARS = 2000;
export const MAX_TITLE_CHARS = 120;

export const FEED_ACTIONS = ["draft", "queue", "now"] as const;
export type FeedAction = (typeof FEED_ACTIONS)[number];

export const FEED_ACTION_LABEL: Record<FeedAction, string> = {
  draft: "Save as draft",
  queue: "Add to queue",
  now: "Post right away",
};
