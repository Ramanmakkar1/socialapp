// Server only: one entry per new network: is it set up on this server, how to publish, how to refresh.
import { safeFetch } from "@/lib/netGuard";
import { NetworkAuthError, NETWORK_IDS, str, type Fetch, type NetAccount, type NetworkId, type PublishInput, type PublishOutcome, type TokenSet } from "@/lib/networks/common";
import { BLUESKY_DEFAULT_SERVICE, blueskyInsights, createBlueskySession, jwtExpiresIn, publishToBluesky, refreshBlueskySession, replyToBluesky } from "@/lib/networks/bluesky";
import { commentOnLinkedIn, isLinkedInConfigured, linkedinInsights, publishToLinkedIn, refreshLinkedInToken } from "@/lib/networks/linkedin";
import { mastodonInsights, publishToMastodon, replyToMastodon } from "@/lib/networks/mastodon";
import { isPinterestConfigured, pinterestInsights, publishToPinterest, refreshPinterestToken } from "@/lib/networks/pinterest";
import { isTikTokConfigured, publishToTikTok, refreshTikTokToken } from "@/lib/networks/tiktok";
import { isXConfigured, publishToX, refreshXToken, replyOnX, xInsights } from "@/lib/networks/x";
import { isGbpConfigured, publishToGbp, refreshGbpToken } from "@/lib/networks/gbp";
import { publishReminder } from "@/lib/networks/reminderSend";
import { publishToDevto, publishToDiscourse, publishToGhost, publishToHashnode, publishToListmonk, publishToWordPress } from "@/lib/networks/blogs";
import { publishToDiscord, publishToMatrix, publishToMattermost, publishToSlack, publishToTelegram, replyToMatrix, replyToTelegram } from "@/lib/networks/chat";
import { misskeyInsights, publishToMisskey, publishToPeerTube, publishToPixelfed, refreshPeerTube, replyToMisskey, replyToPixelfed } from "@/lib/networks/fediverse";
import { isTokenNetwork } from "@/lib/networks/tokenNetworks";
import { publishToNostr, replyToNostr } from "@/lib/networks/nostr";
import {
  isFarcasterConfigured,
  isPlurkConfigured,
  isTumblrConfigured,
  isTwitchConfigured,
  isWpcomConfigured,
  publishToFarcaster,
  publishToPlurk,
  publishToTumblr,
  publishToTwitch,
  publishToWpcom,
  refreshTumblrToken,
  refreshTwitchToken,
} from "@/lib/networks/apps";
import { publishToLemmy, publishToMedium, publishToMoltbook } from "@/lib/networks/moreTokens";
import {
  isDribbbleConfigured,
  isKickConfigured,
  isMeweConfigured,
  isRedditConfigured,
  isTikTokBusinessConfigured,
  isVkConfigured,
  isWhopConfigured,
  publishToDribbble,
  publishToKick,
  publishToMewe,
  publishToReddit,
  publishToTikTokBusiness,
  publishToVk,
  publishToWhop,
  refreshKickToken,
  refreshRedditToken,
  refreshTikTokBusinessToken,
  refreshVkToken,
  refreshWhopToken,
} from "@/lib/networks/moreApps";

export type NetworkAdapter = {
  configured: () => boolean;
  publish: (input: PublishInput) => Promise<PublishOutcome>;
  /** New tokens for this account; throws NetworkAuthError(tokenDead) when the user must reconnect. */
  refresh?: (account: NetAccount, fetchImpl?: Fetch) => Promise<TokenSet>;
  /** Refresh before publishing when the access token expires within this many seconds. */
  refreshSkewSec: number;
  /** Post a follow-up part as a reply / comment (input.reply set). Absent = the network has no threads. */
  reply?: (input: PublishInput) => Promise<PublishOutcome>;
  /** Stats for one published post (common shape in src/lib/networkInsights.ts); null = not available. */
  insights?: (account: NetAccount, externalId: string, fetchImpl?: Fetch) => Promise<Record<string, number> | null>;
};

async function refreshBluesky(account: NetAccount, fetchImpl: Fetch = safeFetch): Promise<TokenSet> {
  const service = str(account.meta.service) || BLUESKY_DEFAULT_SERVICE;
  try {
    if (!account.refreshToken) throw new NetworkAuthError("refresh_failed", "no refresh JWT", true);
    return await refreshBlueskySession(service, account.refreshToken, fetchImpl);
  } catch (err) {
    // An expired refresh JWT: log in again with the stored app password (revoked password = reconnect).
    const password = account.secret.appPassword;
    if (!(err instanceof NetworkAuthError && err.tokenDead) || !password) throw err;
    const session = await createBlueskySession(account.externalId, password, service, fetchImpl);
    return { accessToken: session.accessJwt, refreshToken: session.refreshJwt, expiresIn: jwtExpiresIn(session.accessJwt) };
  }
}

function needsRefreshToken(fn: (rt: string, f?: Fetch) => Promise<TokenSet>, label: string) {
  return (account: NetAccount, fetchImpl?: Fetch) => {
    if (!account.refreshToken) {
      throw new NetworkAuthError("refresh_failed", `${label} access expired and there is no refresh token. Reconnect ${label} in Settings.`, true);
    }
    return fn(account.refreshToken, fetchImpl);
  };
}

/** VK ID refreshes need the device_id it gave at connect time (account meta). */
async function refreshVk(account: NetAccount, fetchImpl?: Fetch): Promise<TokenSet> {
  const deviceId = str(account.meta.deviceId);
  if (!account.refreshToken || !deviceId) throw new NetworkAuthError("refresh_failed", "VK access expired. Reconnect VK in Settings.", true);
  return refreshVkToken(account.refreshToken, deviceId, fetchImpl);
}

export const NETWORKS: Record<NetworkId, NetworkAdapter> = {
  tiktok: { configured: isTikTokConfigured, publish: publishToTikTok, refresh: needsRefreshToken(refreshTikTokToken, "TikTok"), refreshSkewSec: 15 * 60 },
  bluesky: { configured: () => true, publish: publishToBluesky, reply: replyToBluesky, insights: blueskyInsights, refresh: refreshBluesky, refreshSkewSec: 10 * 60 },
  mastodon: { configured: () => true, publish: publishToMastodon, reply: replyToMastodon, insights: mastodonInsights, refreshSkewSec: 0 },
  linkedin: { configured: isLinkedInConfigured, publish: publishToLinkedIn, reply: commentOnLinkedIn, insights: linkedinInsights, refresh: needsRefreshToken(refreshLinkedInToken, "LinkedIn"), refreshSkewSec: 60 * 60 },
  pinterest: { configured: isPinterestConfigured, publish: publishToPinterest, insights: pinterestInsights, refresh: needsRefreshToken(refreshPinterestToken, "Pinterest"), refreshSkewSec: 60 * 60 },
  x: { configured: isXConfigured, publish: publishToX, reply: replyOnX, insights: xInsights, refresh: needsRefreshToken(refreshXToken, "X"), refreshSkewSec: 10 * 60 },
  gbp: { configured: isGbpConfigured, publish: publishToGbp, refresh: needsRefreshToken(refreshGbpToken, "Google Business Profile"), refreshSkewSec: 5 * 60 },
  // Reminder channels (no posting API): an e-mail to the owner instead of a publish. Need no keys.
  ig_personal: { configured: () => true, publish: publishReminder, refreshSkewSec: 0 },
  fb_group: { configured: () => true, publish: publishReminder, refreshSkewSec: 0 },
  // Token networks (src/lib/networks/tokenNetworks.ts): the user brings a token / key / webhook, so
  // they need no keys on this server. Only PeerTube tokens expire (1 day, refresh token 2 weeks).
  telegram: { configured: () => true, publish: publishToTelegram, reply: replyToTelegram, refreshSkewSec: 0 },
  discord: { configured: () => true, publish: publishToDiscord, refreshSkewSec: 0 },
  slack: { configured: () => true, publish: publishToSlack, refreshSkewSec: 0 },
  mattermost: { configured: () => true, publish: publishToMattermost, refreshSkewSec: 0 },
  matrix: { configured: () => true, publish: publishToMatrix, reply: replyToMatrix, refreshSkewSec: 0 },
  misskey: { configured: () => true, publish: publishToMisskey, reply: replyToMisskey, insights: misskeyInsights, refreshSkewSec: 0 },
  pixelfed: { configured: () => true, publish: publishToPixelfed, reply: replyToPixelfed, insights: mastodonInsights, refreshSkewSec: 0 },
  peertube: { configured: () => true, publish: publishToPeerTube, refresh: refreshPeerTube, refreshSkewSec: 10 * 60 },
  devto: { configured: () => true, publish: publishToDevto, refreshSkewSec: 0 },
  hashnode: { configured: () => true, publish: publishToHashnode, refreshSkewSec: 0 },
  ghost: { configured: () => true, publish: publishToGhost, refreshSkewSec: 0 },
  wordpress: { configured: () => true, publish: publishToWordPress, refreshSkewSec: 0 },
  discourse: { configured: () => true, publish: publishToDiscourse, refreshSkewSec: 0 },
  listmonk: { configured: () => true, publish: publishToListmonk, refreshSkewSec: 0 },
  nostr: { configured: () => true, publish: (input) => publishToNostr(input), reply: (input) => replyToNostr(input), refreshSkewSec: 0 },
  // App networks (src/lib/networks/apps.ts): need the owner's client keys in env vars.
  tumblr: { configured: isTumblrConfigured, publish: publishToTumblr, refresh: needsRefreshToken(refreshTumblrToken, "Tumblr"), refreshSkewSec: 5 * 60 },
  wpcom: { configured: isWpcomConfigured, publish: publishToWpcom, refreshSkewSec: 0 },
  plurk: { configured: isPlurkConfigured, publish: publishToPlurk, refreshSkewSec: 0 },
  twitch: { configured: isTwitchConfigured, publish: publishToTwitch, refresh: needsRefreshToken(refreshTwitchToken, "Twitch"), refreshSkewSec: 10 * 60 },
  farcaster: { configured: isFarcasterConfigured, publish: publishToFarcaster, refreshSkewSec: 0 },
  // 2026-11-24 (ported from Postiz): token networks need no keys; app networks wait for their env keys.
  medium: { configured: () => true, publish: publishToMedium, refreshSkewSec: 0 },
  lemmy: { configured: () => true, publish: publishToLemmy, refreshSkewSec: 0 },
  moltbook: { configured: () => true, publish: publishToMoltbook, refreshSkewSec: 0 },
  reddit: { configured: isRedditConfigured, publish: publishToReddit, refresh: needsRefreshToken(refreshRedditToken, "Reddit"), refreshSkewSec: 5 * 60 },
  dribbble: { configured: isDribbbleConfigured, publish: publishToDribbble, refreshSkewSec: 0 },
  vk: { configured: isVkConfigured, publish: publishToVk, refresh: refreshVk, refreshSkewSec: 10 * 60 },
  kick: { configured: isKickConfigured, publish: publishToKick, refresh: needsRefreshToken(refreshKickToken, "Kick"), refreshSkewSec: 10 * 60 },
  whop: { configured: isWhopConfigured, publish: publishToWhop, refresh: needsRefreshToken(refreshWhopToken, "Whop"), refreshSkewSec: 5 * 60 },
  mewe: { configured: isMeweConfigured, publish: publishToMewe, refreshSkewSec: 0 },
  tiktok_business: { configured: isTikTokBusinessConfigured, publish: publishToTikTokBusiness, refresh: needsRefreshToken(refreshTikTokBusinessToken, "TikTok Business"), refreshSkewSec: 15 * 60 },
};

/** Which new networks can be connected on this server (Bluesky / Mastodon need no keys). */
export function networkAvailability(): Record<NetworkId, boolean> {
  const out = {} as Record<NetworkId, boolean>;
  for (const id of NETWORK_IDS) out[id] = NETWORKS[id].configured();
  return out;
}

/** Where the "Connect" button for a network points (Bluesky / Mastodon use the inline forms in the dialog). */
export function connectHref(platform: string): string {
  switch (platform) {
    case "threads":
      return "/api/threads/connect";
    case "youtube":
      return "/api/youtube/connect";
    case "tiktok":
    case "linkedin":
    case "pinterest":
    case "x":
    case "gbp":
    case "tumblr":
    case "wpcom":
    case "plurk":
    case "twitch":
    case "reddit":
    case "dribbble":
    case "vk":
    case "kick":
    case "whop":
    case "mewe":
    case "tiktok_business":
      return `/api/${platform}/connect`;
    case "farcaster":
      return "/app/settings?connect=farcaster#connect";
    case "bluesky":
    case "mastodon":
    case "ig_personal":
    case "fb_group":
      return `/app/settings?connect=${platform}#connect`;
    default:
      // Token networks open their form inside the Connect dialog.
      if (isTokenNetwork(platform)) return `/app/settings?connect=${platform}#connect`;
      return "/api/instagram/connect";
  }
}
