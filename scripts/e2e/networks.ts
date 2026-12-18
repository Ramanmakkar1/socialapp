// WP6 e2e: per-network seed setup + mocked network APIs (no real requests ever leave the process).
import { NETWORK_IDS, type NetworkId } from "@/lib/networks/common";

export type Target = NetworkId | "instagram" | "facebook" | "threads" | "youtube";
export const HAND_LOOPS: Target[] = ["instagram", "facebook", "threads", "youtube"];
export const ALL_TARGETS: Target[] = [...HAND_LOOPS, ...NETWORK_IDS];

export type Setup = {
  media?: "image" | "video" | "none";
  netOptions?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  secret?: Record<string, string>;
  externalId?: string;
  /** Stored access token when the adapter checks its format (Ghost admin key, Nostr secret key). */
  token?: string;
};

const DEFAULT: Setup = { media: "image" };
const TEXT_ONLY: Target[] = ["slack", "mattermost", "devto", "hashnode", "listmonk", "nostr", "medium", "lemmy", "moltbook", "plurk", "twitch", "farcaster", "vk", "kick", "whop"];
const B = "https://srv.e2e.example";
const OVERRIDES: Partial<Record<Target, Setup>> = {
  ...Object.fromEntries(TEXT_ONLY.map((t) => [t, { media: "none" }])),
  youtube: { media: "video" },
  peertube: { media: "video", meta: { base: B, channelId: "7", clientId: "e2e-client" }, secret: { clientSecret: "e2e-client-secret" } },
  tiktok: { media: "video", netOptions: { privacyLevel: "SELF_ONLY", mode: "direct" } },
  tiktok_business: { media: "video" },
  pinterest: { netOptions: { boardId: "e2e-board", title: "E2E pin" } },
  reddit: { media: "none", netOptions: { dest: "r/e2etest" } },
  whop: { media: "none", meta: { defaultExperience: "exp_e2e" } },
  telegram: { meta: { chatId: "-1001234567890", chatUsername: "e2echan" } },
  matrix: { meta: { base: B, roomId: "!room:e2e.example" } },
  ghost: { meta: { base: B }, token: `${"ab12".repeat(6)}:${"cd34".repeat(16)}` },
  nostr: { media: "none", meta: { mode: "nsec", relays: ["wss://relay.e2e.example"] }, token: "11".repeat(32) },
  wordpress: { meta: { base: B, user: "e2e" } },
  discourse: { meta: { base: B, user: "e2e" } },
  listmonk: { media: "none", meta: { base: B, user: "e2e", lists: [1] } },
  misskey: { meta: { base: B } },
  pixelfed: { meta: { instance: "srv.e2e.example" } },
  mastodon: { meta: { instance: "srv.e2e.example" } },
  lemmy: { media: "none", meta: { instance: B, communityId: 5 } },
  tumblr: { meta: { blog: "e2eblog" } },
  wpcom: { meta: { blogId: "123456" } },
  gbp: { meta: { account: "accounts/1" }, externalId: "locations/2" },
  twitch: { media: "none", meta: { login: "e2e_twitch" } },
  farcaster: { media: "none", meta: { username: "e2e" } },
};

export const SETUP = new Proxy({} as Record<Target, Setup>, {
  get: (_t, key: string) => ({ ...DEFAULT, ...(OVERRIDES[key as Target] ?? {}) }),
});

// ---------------------------------------------------------------------------------------------
// Mocked fetch. `mode` picks the scenario for every network call (media downloads always succeed).
//   ok       every API answers success
//   401      every API rejects the token
//   429      every API is rate limited (Retry-After: 120; X also sends its x-rate-limit-reset headers)
//   500      every API answers 500 (may have happened AFTER the post was accepted: never auto-retried)
//   503      every API answers 503 (request refused, nothing posted: safe to auto-retry)
//   network  the connection drops (fetch throws)
export type Mode = "ok" | "401" | "429" | "500" | "503" | "network";
export const MODES: Mode[] = ["ok", "401", "429", "500", "503", "network"];
// stateQuery: a resumable-upload status question (PUT with "Content-Range: bytes */<size>"), which carries no data.
export type Call = { url: string; method: string; body: string; stateQuery: boolean };

export const MEDIA_HOST = "https://cdn.e2e.example/";
/** Seconds from now that the mocked X 429 says its limit resets (x-rate-limit-reset). */
export const X_RESET_IN_SEC = 3 * 3600;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function media(url: string, method: string): Response {
  const video = url.endsWith(".mp4");
  // Google Business Profile refuses photos under 10 KB, so the fake photo is 20 KB.
  const size = video ? 4096 : 20 * 1024;
  const headers = { "content-type": video ? "video/mp4" : "image/jpeg", "content-length": String(size) };
  return new Response(method === "HEAD" ? null : new Uint8Array(size).fill(7), { status: 200, headers });
}

/** A permissive success body that satisfies most response shapes; ROUTES below cover the rest. */
function universal(n: number): Response {
  const id = `e2e-${n}`;
  const url = `https://e2e.example/p/${id}`;
  return json(
    {
      id,
      ok: true,
      success: true,
      code: 0, // TikTok Business
      url,
      uri: `at://did:plc:e2e/app.bsky.feed.post/${id}`,
      cid: `bafye2e${n}`,
      name: `accounts/1/locations/2/localPosts/${id}`,
      data: {
        id,
        url,
        publish_id: id,
        share_id: id,
        upload_url: `https://upload.e2e.example/${id}`,
        // TikTok creator info + publish status
        privacy_level_options: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"],
        creator_username: "e2e_tiktok",
        max_video_post_duration_sec: 600,
        status: "PUBLISH_COMPLETE",
        publicaly_available_post_id: ["7300000000000000001"],
        publishPost: { post: { id, url } }, // Hashnode
      },
      result: { message_id: n, id, url },
      response: { id_string: id, id, post_id: n }, // Tumblr, VK
      plurk_id: n,
      cast: { hash: `0x${String(n).padStart(40, "0")}` },
      post_view: { post: { id: n } }, // Lemmy
      video: { uuid: id, shortUUID: id }, // PeerTube
      value: { uploadUrl: `https://upload.e2e.example/li-${id}`, image: `urn:li:image:${id}` }, // LinkedIn
      message_id: n,
      event_id: `$e2e${n}`,
      createdNote: { id },
      post: { id, url },
      posts: [{ id, url }], // Ghost
      postItemId: id,
      status_code: "FINISHED",
      container_status: "FINISHED",
      status: "FINISHED",
    },
    200,
    // Dribbble and the YouTube resumable session answer in Location; LinkedIn in x-restli-id.
    { location: `https://upload.e2e.example/loc/${id}`, "x-restli-id": `urn:li:share:${n}` },
  );
}

export type Route = { match: RegExp; reply: (url: string, method: string, n: number) => Response };
const ROUTES: Route[] = [
  // Twitch: data is an array of sent messages.
  { match: /api\.twitch\.tv\/helix\/chat\/messages/, reply: (_u, _m, n) => json({ data: [{ message_id: `e2e-${n}`, is_sent: true }] }) },
];

function failure(mode: Exclude<Mode, "ok" | "network">, url: string): Response {
  const tiktok = /open\.tiktokapis\.com/.test(url);
  const google = /googleapis\.com/.test(url);
  if (mode === "401") {
    if (tiktok) return json({ error: { code: "access_token_invalid", message: "The access token is invalid or not found in the request." } }, 401);
    return json({ error: { message: "Invalid OAuth access token", code: 190, status: "UNAUTHENTICATED" }, message: "unauthorized" }, 401);
  }
  if (mode === "429") {
    // Each network's own rate-limit answer where it differs from a plain 429.
    if (tiktok) return json({ error: { code: "rate_limit_exceeded", message: "The API rate limit was exceeded." } }, 429);
    if (google) return json({ error: { code: 429, message: "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute'.", status: "RESOURCE_EXHAUSTED" } }, 429, { "retry-after": "120" });
    const reset = String(Math.floor(Date.now() / 1000) + X_RESET_IN_SEC);
    const x: Record<string, string> = /api\.(x|twitter)\.com/.test(url) ? { "x-rate-limit-remaining": "0", "x-rate-limit-reset": reset } : {};
    return json({ error: "rate limited", message: "Too Many Requests" }, 429, { "retry-after": "120", ...x });
  }
  if (mode === "503") return json({ error: "unavailable", message: "Service Unavailable" }, 503);
  return json({ error: "internal", message: "Internal Server Error" }, 500);
}

/** failApiCall: answer the Nth API call (1-based, media downloads not counted) with HTTP 500. */
export function mockNetworks(mode: Mode = "ok", failApiCall = 0) {
  const calls: Call[] = [];
  let n = 0;
  let api = 0;
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const range = new Headers(init?.headers).get("content-range") ?? "";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : "", stateQuery: range.startsWith("bytes */") });
    n += 1;
    if (url.startsWith(MEDIA_HOST)) return media(url, method);
    api += 1;
    if (api === failApiCall) return failure("500", url);
    if (mode === "network") throw new TypeError("fetch failed");
    if (mode !== "ok") return failure(mode, url);
    for (const r of ROUTES) if (r.match.test(`${method} ${url}`)) return r.reply(url, method, n);
    return universal(n);
  }) as unknown as typeof fetch;
  /** Calls that reached a network API (media downloads from our own fake CDN excluded). */
  const apiCalls = () => calls.filter((c) => !c.url.startsWith(MEDIA_HOST));
  return { fetchImpl, calls, apiCalls };
}

// Nostr publishes over WebSockets, not fetch: a fake relay that answers every EVENT with OK
// (accepted in "ok" mode, refused otherwise) and records the events it was sent.
type Listener = (ev: { data?: unknown }) => void;
export function mockRelay(mode: Mode = "ok") {
  const events: string[] = [];
  const factory = () => {
    const on: Record<string, Listener[]> = {};
    const emit = (type: string, ev: { data?: unknown } = {}) => queueMicrotask(() => (on[type] ?? []).forEach((l) => l(ev)));
    return {
      send(data: string) {
        const msg = JSON.parse(data) as [string, { id: string }];
        if (msg[0] !== "EVENT") return;
        events.push(msg[1].id);
        emit("message", { data: JSON.stringify(["OK", msg[1].id, mode === "ok", mode === "ok" ? "" : `blocked: e2e ${mode}`]) });
      },
      close() {},
      addEventListener(type: string, listener: Listener) {
        (on[type] ??= []).push(listener);
        if (type === "open") emit(mode === "network" ? "error" : "open");
      },
    };
  };
  return { factory, events };
}
