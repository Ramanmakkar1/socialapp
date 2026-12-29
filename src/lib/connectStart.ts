import { isTokenNetwork } from "@/lib/networks/tokenNetworks";

/** Pure (client-safe): where one click starts connecting a network. Networks without a sign-in page open their form. */
export function connectStartHref(net: string): string {
  if (net === "bluesky" || net === "mastodon" || net === "ig_personal" || net === "fb_group" || net === "farcaster" || isTokenNetwork(net)) {
    return `/app/settings?connect=${encodeURIComponent(net)}#connect`;
  }
  if (net === "facebook") return "/api/instagram/connect?via=facebook";
  return `/api/${encodeURIComponent(net)}/connect`;
}
