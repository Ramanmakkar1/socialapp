// Shared (client + server): what each platform can do beyond a single post.
// thread  = follow-up parts post as replies to the previous part (a visible thread / chain).
// comment = follow-up parts post as comments under the root post (Instagram, Facebook, LinkedIn, YouTube).
// insights = the platform has a stats call wired (src/lib/networkInsights.ts reads this flag).
// maxFollowups caps the extra parts per post (the root not counted).
import type { PlatformId } from "@/lib/platforms";

export type Capability = { thread: boolean; comment: boolean; insights: boolean; maxFollowups: number };

const NONE: Capability = { thread: false, comment: false, insights: false, maxFollowups: 0 };
const THREAD = (maxFollowups = 24): Capability => ({ thread: true, comment: false, insights: false, maxFollowups });
const COMMENT = (maxFollowups = 10): Capability => ({ thread: false, comment: true, insights: false, maxFollowups });

const CAPS: Partial<Record<PlatformId, Capability>> = {
  instagram: { ...COMMENT(5), insights: true },
  facebook: { ...COMMENT(10), insights: true },
  threads: { ...THREAD(24), insights: true },
  youtube: { ...NONE, insights: true },
  x: { ...THREAD(24), insights: true },
  bluesky: { ...THREAD(24), insights: true },
  mastodon: { ...THREAD(24), insights: true },
  misskey: { ...THREAD(24), insights: true },
  pixelfed: { ...COMMENT(10), insights: true },
  nostr: THREAD(24),
  telegram: THREAD(10),
  matrix: THREAD(24),
  linkedin: { ...COMMENT(10), insights: true },
  pinterest: { ...NONE, insights: true },
};

export function capabilitiesOf(platform: string): Capability {
  return CAPS[platform as PlatformId] ?? NONE;
}

/** Can this platform take follow-up parts (thread replies or comments)? */
export function supportsFollowups(platform: string): boolean {
  const c = capabilitiesOf(platform);
  return (c.thread || c.comment) && c.maxFollowups > 0;
}

export function supportsInsights(platform: string): boolean {
  return capabilitiesOf(platform).insights;
}
