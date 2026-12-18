// Route-level tests for every OAuth app network's /api/<network>/callback: the real route handlers,
// a fake cookie jar / signed-in user / account save (setOAuthRouteDepsForTests) and a mocked fetch.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { json, mockFetch, type MockRoute } from "../../test-utils/mockFetch.ts";
import { NetworkAuthError, oauthCookieName, sealOAuthFlow, type NetworkId, type OAuthFlow } from "./common.ts";
import { callbackErrorCode, setOAuthRouteDepsForTests } from "./routes.ts";
import type { SaveAccountInput } from "./store.ts";
import { GET as xCallback } from "../../app/api/x/callback/route.ts";
import { GET as linkedinCallback } from "../../app/api/linkedin/callback/route.ts";
import { GET as pinterestCallback } from "../../app/api/pinterest/callback/route.ts";
import { GET as tiktokCallback } from "../../app/api/tiktok/callback/route.ts";
import { GET as tiktokBusinessCallback } from "../../app/api/tiktok_business/callback/route.ts";
import { GET as gbpCallback } from "../../app/api/gbp/callback/route.ts";
import { GET as meweCallback } from "../../app/api/mewe/callback/route.ts";
import { GET as vkCallback } from "../../app/api/vk/callback/route.ts";
import { GET as redditCallback } from "../../app/api/reddit/callback/route.ts";
import { GET as tumblrCallback } from "../../app/api/tumblr/callback/route.ts";
import { GET as twitchCallback } from "../../app/api/twitch/callback/route.ts";
import { GET as dribbbleCallback } from "../../app/api/dribbble/callback/route.ts";
import { GET as kickCallback } from "../../app/api/kick/callback/route.ts";
import { GET as plurkCallback } from "../../app/api/plurk/callback/route.ts";
import { GET as whopCallback } from "../../app/api/whop/callback/route.ts";
import { GET as wpcomCallback } from "../../app/api/wpcom/callback/route.ts";

type Handler = (req: Request) => Promise<Response>;

const ENV: Record<string, string> = {
  X_CLIENT_ID: "x-id", X_CLIENT_SECRET: "x-secret",
  LINKEDIN_CLIENT_ID: "li-id", LINKEDIN_CLIENT_SECRET: "li-secret",
  PINTEREST_APP_ID: "pin-id", PINTEREST_APP_SECRET: "pin-secret",
  TIKTOK_CLIENT_KEY: "tt-key", TIKTOK_CLIENT_SECRET: "tt-secret",
  TIKTOK_BUSINESS_CLIENT_ID: "ttb-id", TIKTOK_BUSINESS_CLIENT_SECRET: "ttb-secret",
  GBP_CLIENT_ID: "gbp-id", GBP_CLIENT_SECRET: "gbp-secret",
  MEWE_APP_ID: "mewe-id", MEWE_API_KEY: "mewe-key",
  VK_CLIENT_ID: "vk-id",
  REDDIT_CLIENT_ID: "rd-id", REDDIT_CLIENT_SECRET: "rd-secret",
  TUMBLR_CLIENT_ID: "tb-id", TUMBLR_CLIENT_SECRET: "tb-secret",
  TWITCH_CLIENT_ID: "tw-id", TWITCH_CLIENT_SECRET: "tw-secret",
  DRIBBBLE_CLIENT_ID: "dr-id", DRIBBBLE_CLIENT_SECRET: "dr-secret",
  KICK_CLIENT_ID: "k-id", KICK_CLIENT_SECRET: "k-secret",
  PLURK_APP_KEY: "pl-key", PLURK_APP_SECRET: "pl-secret",
  WHOP_CLIENT_ID: "wh-id",
  WPCOM_CLIENT_ID: "wp-id", WPCOM_CLIENT_SECRET: "wp-secret",
};

// Every OAuth app network: the handler, the query parameter carrying the code, and whether the
// flow cookie must hold a PKCE verifier.
const NETS: { net: NetworkId; get: Handler; codeParam?: string; pkce?: boolean }[] = [
  { net: "x", get: xCallback, pkce: true },
  { net: "linkedin", get: linkedinCallback },
  { net: "pinterest", get: pinterestCallback },
  { net: "tiktok", get: tiktokCallback },
  { net: "tiktok_business", get: tiktokBusinessCallback },
  { net: "gbp", get: gbpCallback, pkce: true },
  { net: "mewe", get: meweCallback, codeParam: "loginRequestToken" },
  { net: "vk", get: vkCallback, pkce: true },
  { net: "reddit", get: redditCallback },
  { net: "tumblr", get: tumblrCallback },
  { net: "twitch", get: twitchCallback },
  { net: "dribbble", get: dribbbleCallback },
  { net: "kick", get: kickCallback, pkce: true },
  { net: "plurk", get: plurkCallback, codeParam: "oauth_verifier" },
  { net: "whop", get: whopCallback, pkce: true },
  { net: "wpcom", get: wpcomCallback },
];

const saved: { userId: string; network: NetworkId; input: SaveAccountInput }[] = [];
let cookieValue: string | undefined;
const deleted: string[] = [];
const savedEnv: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;

before(() => {
  for (const [k, v] of Object.entries(ENV)) {
    savedEnv[k] = process.env[k];
    process.env[k] = v;
  }
  savedEnv.TOKEN_ENCRYPTION_KEY = process.env.TOKEN_ENCRYPTION_KEY;
  if (!process.env.TOKEN_ENCRYPTION_KEY) process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 3).toString("base64");
  setOAuthRouteDepsForTests({
    user: async () => ({ id: "user-1" }),
    cookieJar: async () => ({
      get: () => (cookieValue === undefined ? undefined : { value: cookieValue }),
      delete: (o: { name: string }) => deleted.push(o.name),
    }),
    complete: async (userId, network, input) => {
      saved.push({ userId, network, input });
      return new URL(`https://poskoo.test/app/publish?connected=${network}`);
    },
  });
});

after(() => {
  setOAuthRouteDepsForTests();
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

afterEach(() => {
  saved.length = 0;
  deleted.length = 0;
  cookieValue = undefined;
  globalThis.fetch = realFetch;
});

function flowFor(pkce: boolean, extra?: Record<string, string>): OAuthFlow {
  return { state: "STATE-OK", ...(pkce ? { verifier: "v".repeat(64) } : {}), ...(extra ? { extra } : {}) };
}

function req(net: string, params: Record<string, string>): Request {
  return new Request(`https://poskoo.test/api/${net}/callback?${new URLSearchParams(params).toString()}`);
}

function connectError(res: Response): string | null {
  const loc = res.headers.get("location");
  assert.ok(loc, "redirects");
  return new URL(loc).searchParams.get("connect_error");
}

function stubFetch(routes: MockRoute[]) {
  const m = mockFetch(routes);
  globalThis.fetch = m.fetchImpl;
  return m;
}

for (const n of NETS) {
  const codeParam = n.codeParam ?? "code";

  test(`${n.net} callback: state mismatch is a state_error and nothing is saved`, async () => {
    cookieValue = sealOAuthFlow(flowFor(Boolean(n.pkce)));
    const res = await n.get(req(n.net, { [codeParam]: "CODE", state: "STATE-OTHER" }));
    assert.equal(connectError(res), "state_error");
    assert.equal(saved.length, 0);
    assert.ok(deleted.includes(oauthCookieName(n.net)), "the one-time flow cookie is cleared");
  });

  test(`${n.net} callback: no flow cookie (expired / other browser) is a state_error`, async () => {
    const res = await n.get(req(n.net, { [codeParam]: "CODE", state: "STATE-OK" }));
    assert.equal(connectError(res), "state_error");
    assert.equal(saved.length, 0);
  });

  test(`${n.net} callback: denied consent goes back with "declined"`, async () => {
    cookieValue = sealOAuthFlow(flowFor(Boolean(n.pkce)));
    const res = await n.get(req(n.net, { error: "access_denied", state: "STATE-OK" }));
    assert.equal(connectError(res), "declined");
    assert.equal(saved.length, 0);
  });

  test(`${n.net} callback: a provider error other than denial is a plain error`, async () => {
    cookieValue = sealOAuthFlow(flowFor(Boolean(n.pkce)));
    const res = await n.get(req(n.net, { error: "server_error", state: "STATE-OK" }));
    assert.equal(connectError(res), "error");
  });

  if (n.pkce) {
    test(`${n.net} callback: a flow cookie without the PKCE verifier is a state_error and never calls the network`, async () => {
      const m = stubFetch([]);
      cookieValue = sealOAuthFlow(flowFor(false));
      const res = await n.get(req(n.net, { [codeParam]: "CODE", state: "STATE-OK", device_id: "dev-1" }));
      assert.equal(connectError(res), "state_error");
      assert.equal(m.calls.length, 0);
      assert.equal(saved.length, 0);
    });
  }
}

// ---- Success: the exchanged tokens and the profile are saved for the signed-in user -------------

async function connectOk(net: NetworkId, get: Handler, routes: MockRoute[], params: Record<string, string> = {}, pkce = false, extra?: Record<string, string>) {
  const m = stubFetch(routes);
  cookieValue = sealOAuthFlow(flowFor(pkce, extra));
  const res = await get(req(net, { code: "CODE-1", state: "STATE-OK", ...params }));
  const loc = res.headers.get("location") ?? "";
  assert.equal(new URL(loc).searchParams.get("connect_error"), null, `no error for ${net}: ${loc}`);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].userId, "user-1");
  assert.equal(saved[0].network, net);
  return { input: saved[0].input, calls: m.calls, loc };
}

const tokens = (extra: Record<string, unknown> = {}) => json({ access_token: "AT-1", refresh_token: "RT-1", expires_in: 7200, ...extra });

test("x callback: PKCE code exchange + /2/users/me saves the account", async () => {
  const { input, calls } = await connectOk(
    "x",
    xCallback,
    [
      { match: /POST https:\/\/api\.x\.com\/2\/oauth2\/token/, reply: () => tokens() },
      { match: /GET https:\/\/api\.x\.com\/2\/users\/me/, reply: () => json({ data: { id: "123", username: "poskoo", name: "Poskoo" } }) },
    ],
    {},
    true,
  );
  assert.equal(input.externalId, "123");
  assert.equal(input.username, "poskoo");
  assert.equal(input.tokens.refreshToken, "RT-1");
  assert.match(String(calls[0].body), /code_verifier=v{64}/);
});

test("linkedin callback: member profile saved (no Pages picker while Pages are off)", async () => {
  const { input, loc } = await connectOk("linkedin", linkedinCallback, [
    { match: /POST https:\/\/www\.linkedin\.com\/oauth\/v2\/accessToken/, reply: () => tokens() },
    { match: /GET https:\/\/api\.linkedin\.com\/v2\/userinfo/, reply: () => json({ sub: "abc", name: "Ann" }) },
  ]);
  assert.equal(input.externalId, "abc");
  assert.match(loc, /connected=linkedin/);
});

test("pinterest callback: profile id saved", async () => {
  const { input } = await connectOk("pinterest", pinterestCallback, [
    { match: /POST https:\/\/api\.pinterest\.com\/v5\/oauth\/token/, reply: () => tokens() },
    { match: /GET https:\/\/api\.pinterest\.com\/v5\/user_account/, reply: () => json({ id: "p1", username: "pins" }) },
  ]);
  assert.equal(input.externalId, "p1");
});

test("tiktok callback: without a posting scope the connect is declined", async () => {
  stubFetch([{ match: /oauth\/token/, reply: () => tokens({ open_id: "o1", scope: "user.info.basic" }) }]);
  cookieValue = sealOAuthFlow(flowFor(false));
  const res = await tiktokCallback(req("tiktok", { code: "C", state: "STATE-OK" }));
  assert.equal(connectError(res), "declined");
  assert.equal(saved.length, 0);
});

test("mewe callback: loginRequestToken swapped for an API token, profile saved", async () => {
  const m = stubFetch([
    { match: /GET https:\/\/mewe\.com\/api\/dev\/token\?loginRequestToken=LRT/, reply: () => json({ apiToken: "MT-1", expiresAt: new Date(Date.now() + 86_400_000).toISOString() }) },
    { match: /GET https:\/\/mewe\.com\/api\/dev\/me/, reply: () => json({ userId: "m1", handle: "mew" }) },
  ]);
  cookieValue = sealOAuthFlow(flowFor(false));
  const res = await meweCallback(req("mewe", { loginRequestToken: "LRT", state: "STATE-OK" }));
  assert.match(res.headers.get("location") ?? "", /connected=mewe/);
  assert.equal(saved[0].input.externalId, "m1");
  assert.equal(saved[0].input.tokens.accessToken, "MT-1");
  assert.equal(m.calls[0].headers["x-api-key"], "mewe-key");
});

test("vk callback: device_id is required and stored in meta for later refreshes", async () => {
  stubFetch([]);
  cookieValue = sealOAuthFlow(flowFor(true));
  const missing = await vkCallback(req("vk", { code: "C", state: "STATE-OK" }));
  assert.equal(connectError(missing), "state_error");

  const { input, calls } = await connectOk(
    "vk",
    vkCallback,
    [
      { match: /POST https:\/\/id\.vk\.ru\/oauth2\/auth/, reply: () => tokens({ user_id: 77 }) },
      { match: /POST https:\/\/id\.vk\.ru\/oauth2\/user_info/, reply: () => json({ user: { user_id: "77", first_name: "Iv", last_name: "An" } }) },
    ],
    { device_id: "dev-9" },
    true,
  );
  assert.equal(input.externalId, "77");
  assert.deepEqual(input.meta, { deviceId: "dev-9" });
  assert.match(String(calls[0].body), /device_id=dev-9/);
});

test("kick, whop, reddit, dribbble callbacks save the profile id", async () => {
  const kick = await connectOk(
    "kick",
    kickCallback,
    [
      { match: /POST https:\/\/id\.kick\.com\/oauth\/token/, reply: () => tokens() },
      { match: /GET https:\/\/api\.kick\.com\/public\/v1\/users/, reply: () => json({ data: [{ user_id: 5, name: "kk" }] }) },
    ],
    {},
    true,
  );
  assert.equal(kick.input.externalId, "5");
  saved.length = 0;

  const whop = await connectOk(
    "whop",
    whopCallback,
    [
      { match: /POST https:\/\/api\.whop\.com\/oauth\/token/, reply: () => tokens() },
      { match: /GET https:\/\/api\.whop\.com\/oauth\/userinfo/, reply: () => json({ sub: "user_w", preferred_username: "wh" }) },
      { match: /api\.whop\.com/, reply: () => json({ data: [] }) },
    ],
    {},
    true,
  );
  assert.equal(whop.input.externalId, "user_w");
  saved.length = 0;

  const reddit = await connectOk("reddit", redditCallback, [
    { match: /POST https:\/\/www\.reddit\.com\/api\/v1\/access_token/, reply: () => tokens() },
    { match: /GET https:\/\/oauth\.reddit\.com\/api\/v1\/me/, reply: () => json({ id: "r1", name: "redd" }) },
  ]);
  assert.equal(reddit.input.externalId, "r1");
  saved.length = 0;

  const dribbble = await connectOk("dribbble", dribbbleCallback, [
    { match: /POST https:\/\/dribbble\.com\/oauth\/token/, reply: () => tokens() },
    { match: /GET https:\/\/api\.dribbble\.com\/v2\/user/, reply: () => json({ id: 9, login: "drib" }) },
  ]);
  assert.equal(dribbble.input.externalId, "9");
});

test("a token exchange failure goes back with a plain error, never saving or echoing the code", async () => {
  stubFetch([{ match: /oauth2\/token/, reply: () => json({ error: "invalid_request", error_description: "bad CODE-1" }, 400) }]);
  cookieValue = sealOAuthFlow(flowFor(true));
  const res = await xCallback(req("x", { code: "CODE-1", state: "STATE-OK" }));
  assert.equal(connectError(res), "error");
  assert.equal(saved.length, 0);
  assert.ok(!(res.headers.get("location") ?? "").includes("CODE-1"));
});

test("callbackErrorCode keeps only the reasons the Connect dialog explains", () => {
  assert.equal(callbackErrorCode(new NetworkAuthError("state_error", "x")), "state_error");
  assert.equal(callbackErrorCode(new NetworkAuthError("declined", "x")), "declined");
  assert.equal(callbackErrorCode(new NetworkAuthError("instance_unreachable", "x")), "instance_unreachable");
  assert.equal(callbackErrorCode(new NetworkAuthError("exchange_failed", "x")), "error");
  assert.equal(callbackErrorCode(new Error("boom")), "error");
});
