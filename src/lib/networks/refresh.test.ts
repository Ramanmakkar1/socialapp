// Daily token upkeep for the OAuth app networks: rotated refresh tokens are stored before use,
// a refused grant (invalid_grant / 400 / 401) marks the account expired, a 5xx / timeout keeps it.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { createFakePool, installFakePool } from "../../test-utils/fakePool.ts";
import { json, mockFetch, type MockRoute } from "../../test-utils/mockFetch.ts";
import { decryptToken, encryptToken } from "../crypto.ts";
import { NetworkAuthError, type NetAccount, type NetworkId } from "./common.ts";
import { refreshVkToken, refreshWhopToken, refreshTikTokBusinessToken, exchangeMeweLogin, publishToMewe } from "./moreApps.ts";
import { REFRESHABLE, refreshNetworkTokens } from "./refresh.ts";
import { NETWORKS } from "./registry.ts";
import { refreshUnderLock } from "./store.ts";

const ENV: Record<string, string> = { X_CLIENT_ID: "x-id", X_CLIENT_SECRET: "x-secret", VK_CLIENT_ID: "vk-id", WHOP_CLIENT_ID: "wh-id", TIKTOK_BUSINESS_CLIENT_ID: "ttb", TIKTOK_BUSINESS_CLIENT_SECRET: "ttb-s", MEWE_APP_ID: "mw", MEWE_API_KEY: "mw-key" };
const savedEnv: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;

before(() => {
  for (const [k, v] of Object.entries(ENV)) {
    savedEnv[k] = process.env[k];
    process.env[k] = v;
  }
  savedEnv.TOKEN_ENCRYPTION_KEY = process.env.TOKEN_ENCRYPTION_KEY;
  if (!process.env.TOKEN_ENCRYPTION_KEY) process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
});
after(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(routes: MockRoute[]) {
  const m = mockFetch(routes);
  globalThis.fetch = m.fetchImpl;
  return m;
}

function account(platform: NetworkId, over: Partial<NetAccount> = {}): NetAccount {
  return { id: "acc-1", platform, externalId: "e1", username: "u", accessToken: "AT-OLD", refreshToken: "RT-OLD", tokenExpiresAt: new Date(), meta: {}, secret: {}, ...over };
}

test("every network with an adapter refresh is in the daily pass (Reddit, VK, Kick, Whop, TikTok Business too)", () => {
  for (const id of Object.keys(NETWORKS) as NetworkId[]) {
    assert.equal(REFRESHABLE.includes(id), Boolean(NETWORKS[id].refresh), id);
  }
  for (const id of ["tiktok", "x", "pinterest", "linkedin", "gbp", "reddit", "vk", "kick", "whop", "tiktok_business", "bluesky"] as NetworkId[]) {
    assert.ok(REFRESHABLE.includes(id), id);
  }
  assert.ok(!REFRESHABLE.includes("mastodon"));
});

test("refreshUnderLock stores the rotated refresh token (encrypted) before handing the account back", async () => {
  const updates: unknown[][] = [];
  const { pool, calls } = createFakePool([
    {
      match: /for update/,
      reply: () => [{ id: "acc-1", platform: "x", external_id: "e1", username: "u", access_token_enc: encryptToken("AT-OLD"), refresh_token_enc: encryptToken("RT-OLD"), token_expires_at: new Date(), meta: {}, secret_enc: null }],
    },
    { match: /update socialapp\.social_accounts set access_token_enc/, reply: (p) => (updates.push(p), []) },
  ]);
  const restore = installFakePool(pool);
  try {
    stubFetch([{ match: /POST https:\/\/api\.x\.com\/2\/oauth2\/token/, reply: () => json({ access_token: "AT-NEW", refresh_token: "RT-NEW", expires_in: 7200 }) }]);
    const fresh = await refreshUnderLock("acc-1", () => true, (a) => NETWORKS.x.refresh!(a));
    assert.equal(fresh.accessToken, "AT-NEW");
    assert.equal(fresh.refreshToken, "RT-NEW");
    assert.equal(updates.length, 1);
    assert.equal(decryptToken(String(updates[0][1])), "AT-NEW");
    assert.equal(decryptToken(String(updates[0][2])), "RT-NEW");
    // Stored and committed inside the lock.
    const order = calls.map((c) => c.sql.split(" ")[0].toLowerCase());
    assert.deepEqual(order.slice(-2), ["update", "commit"]);
    assert.ok(!JSON.stringify(calls).includes("RT-NEW"), "the plain refresh token never reaches SQL");
  } finally {
    restore();
  }
});

test("refreshUnderLock keeps the stored refresh token when the network doesn't rotate it (Google)", async () => {
  const updates: unknown[][] = [];
  const { pool } = createFakePool([
    { match: /for update/, reply: () => [{ id: "acc-1", platform: "gbp", external_id: "e1", username: "u", access_token_enc: encryptToken("A"), refresh_token_enc: encryptToken("RT-KEEP"), token_expires_at: new Date(), meta: {}, secret_enc: null }] },
    { match: /update socialapp\.social_accounts set access_token_enc/, reply: (p) => (updates.push(p), []) },
  ]);
  const restore = installFakePool(pool);
  try {
    const fresh = await refreshUnderLock("acc-1", () => true, async () => ({ accessToken: "A2", expiresIn: 3600 }));
    assert.equal(updates[0][2], null, "coalesce keeps the stored refresh token");
    assert.equal(fresh.refreshToken, "RT-KEEP");
  } finally {
    restore();
  }
});

type Row = { id: string; platform: NetworkId; has_refresh: boolean; expired: boolean };

async function runPass(rows: Row[], refreshFor: (p: NetworkId) => ((a: NetAccount) => Promise<unknown>) | undefined) {
  const expired: string[] = [];
  const result = await refreshNetworkTokens(100, {
    query: async <T,>() => rows as unknown as T[],
    markAccountExpired: async (id) => void expired.push(id),
    refreshUnderLock: async (id, _needs, refresh) => {
      const a = account(rows.find((r) => r.id === id)!.platform, { id });
      await refresh(a);
      return a;
    },
    refreshFor: refreshFor as never,
  });
  return { result, expired };
}

test("refresh pass: invalid_grant marks expired, 5xx keeps the account for the next run", async () => {
  const fetches: Record<string, MockRoute> = {
    dead: { match: (u, m) => m === "POST" && u.includes("api.x.com"), reply: () => json({ error: "invalid_grant", error_description: "revoked" }, 400) },
  };
  stubFetch([fetches.dead]);
  const dead = await runPass([{ id: "a-dead", platform: "x", has_refresh: true, expired: false }], (p) => (a) => NETWORKS[p].refresh!(a));
  assert.deepEqual(dead.result, { refreshed: 0, failed: 0, expired: 1 });
  assert.deepEqual(dead.expired, ["a-dead"]);

  stubFetch([{ match: /api\.x\.com/, reply: () => json({ title: "Service Unavailable" }, 503) }]);
  const down = await runPass([{ id: "a-down", platform: "x", has_refresh: true, expired: false }], (p) => (a) => NETWORKS[p].refresh!(a));
  assert.deepEqual(down.result, { refreshed: 0, failed: 1, expired: 0 });
  assert.deepEqual(down.expired, []);
});

test("refresh pass: an account with no refresh token is only expired once its access has run out", async () => {
  const r = await runPass(
    [
      { id: "still-valid", platform: "linkedin", has_refresh: false, expired: false },
      { id: "ran-out", platform: "linkedin", has_refresh: false, expired: true },
    ],
    () => async () => assert.fail("never refreshed without a refresh token"),
  );
  assert.deepEqual(r.expired, ["ran-out"]);
  assert.deepEqual(r.result, { refreshed: 0, failed: 0, expired: 1 });
});

test("refresh pass: an unexpected error is counted as failed, never expired", async () => {
  const r = await runPass([{ id: "a", platform: "x", has_refresh: true, expired: false }], () => async () => {
    throw new Error("db hiccup");
  });
  assert.deepEqual(r.result, { refreshed: 0, failed: 1, expired: 0 });
});

// ---- VK: device_id on every refresh; dead only on a refused grant -----------------------------------

test("VK refresh sends the device_id from connect time and the rotated tokens come back", async () => {
  const m = mockFetch([{ match: /POST https:\/\/id\.vk\.ru\/oauth2\/auth/, reply: () => json({ access_token: "VA2", refresh_token: "VR2", expires_in: 3600, user_id: 1 }) }]);
  const t = await refreshVkToken("VR1", "dev-7", m.fetchImpl);
  assert.equal(t.accessToken, "VA2");
  assert.equal(t.refreshToken, "VR2");
  const body = new URLSearchParams(String(m.calls[0].body));
  assert.equal(body.get("device_id"), "dev-7");
  assert.equal(body.get("grant_type"), "refresh_token");
  assert.equal(body.get("refresh_token"), "VR1");
});

test("VK registry refresh without a stored device_id asks for a reconnect (dead)", async () => {
  await assert.rejects(NETWORKS.vk.refresh!(account("vk")), (e: unknown) => e instanceof NetworkAuthError && e.tokenDead);
  stubFetch([{ match: /id\.vk\.ru/, reply: () => json({ access_token: "V", refresh_token: "R", expires_in: 1 }) }]);
  const t = await NETWORKS.vk.refresh!(account("vk", { meta: { deviceId: "dev-x" } }));
  assert.equal(t.accessToken, "V");
});

const deadness = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    assert.ok(e instanceof NetworkAuthError);
    assert.ok(!e.message.includes("RT-SECRET"), "refresh token redacted");
    return e.tokenDead ? "dead" : "kept";
  }
};

test("VK / Whop / TikTok Business refresh: refused grant = dead, 5xx or timeout = kept", async () => {
  const at = (status: number, body: unknown) => mockFetch([{ match: () => true, reply: () => json(body, status) }]).fetchImpl;
  const down = mockFetch([{ match: () => true, reply: () => Promise.reject(new Error("timeout")) }]).fetchImpl;

  assert.equal(await deadness(refreshVkToken("RT-SECRET", "d", at(200, { error: "invalid_grant" }))), "dead");
  assert.equal(await deadness(refreshVkToken("RT-SECRET", "d", at(400, { error: "invalid_grant" }))), "dead");
  assert.equal(await deadness(refreshVkToken("RT-SECRET", "d", at(502, "bad gateway"))), "kept");
  assert.equal(await deadness(refreshVkToken("RT-SECRET", "d", down)), "kept");

  assert.equal(await deadness(refreshWhopToken("RT-SECRET", at(401, { error: "invalid_grant" }))), "dead");
  assert.equal(await deadness(refreshWhopToken("RT-SECRET", at(503, {}))), "kept");

  assert.equal(await deadness(refreshTikTokBusinessToken("RT-SECRET", at(200, { code: 40105, message: "token invalid" }))), "dead");
  assert.equal(await deadness(refreshTikTokBusinessToken("RT-SECRET", at(200, { code: 40100, message: "rate limited" }))), "kept");
  assert.equal(await deadness(refreshTikTokBusinessToken("RT-SECRET", at(500, {}))), "kept");
});

// ---- MeWe ----------------------------------------------------------------------------------------

test("MeWe login exchange: 5xx keeps, 401 is dead, pending asks to approve first", async () => {
  const at = (status: number, body: unknown) => mockFetch([{ match: () => true, reply: () => json(body, status) }]).fetchImpl;
  assert.equal(await deadness(exchangeMeweLogin("LRT", at(500, {}))), "kept");
  assert.equal(await deadness(exchangeMeweLogin("LRT", at(401, {}))), "dead");
  await assert.rejects(exchangeMeweLogin("LRT", at(200, { pending: true })), /Approve the login in MeWe/);
});

test("MeWe publish: photos uploaded first, then the timeline post with their ids and app headers", async () => {
  const m = mockFetch([
    { match: /GET https:\/\/cdn\.example\/a\.jpg/, reply: () => new Response(new Uint8Array(10), { headers: { "content-type": "image/jpeg" } }) },
    { match: /POST https:\/\/mewe\.com\/api\/dev\/photo\/upload/, reply: () => json({ id: "ph1" }) },
    { match: /POST https:\/\/mewe\.com\/api\/dev\/me\/post/, reply: () => new Response(null, { status: 204 }) },
  ]);
  const out = await publishToMewe({ account: account("mewe", { accessToken: "MT", username: "mew" }), text: "hello", media: [{ type: "image", url: "https://cdn.example/a.jpg" }], options: {}, fetchImpl: m.fetchImpl });
  assert.equal(out.ok, true);
  if (out.ok) assert.equal(out.url, "https://mewe.com/mew/posts");
  const post = m.calls.find((c) => c.url.endsWith("/me/post"))!;
  assert.deepEqual(JSON.parse(String(post.body)), { text: "hello", uploadedPhotoIds: ["ph1"] });
  assert.equal(post.headers.authorization, "Bearer MT");
  assert.equal(post.headers["x-app-id"], "mw");
});

test("MeWe publish: video refused before any call; 401 is a dead token; 420 is a rate limit; token redacted", async () => {
  const none = mockFetch([]);
  const v = await publishToMewe({ account: account("mewe"), text: "x", media: [{ type: "video", url: "https://cdn.example/v.mp4" }], options: {}, fetchImpl: none.fetchImpl });
  assert.equal(v.ok, false);
  assert.equal(none.calls.length, 0);

  const dead = mockFetch([{ match: () => true, reply: () => json({ message: "Unauthorized MT-SECRET" }, 401) }]);
  const d = await publishToMewe({ account: account("mewe", { accessToken: "MT-SECRET" }), text: "x", media: [], options: {}, fetchImpl: dead.fetchImpl });
  assert.equal(d.ok, false);
  if (!d.ok) {
    assert.equal(d.tokenDead, true);
    assert.equal(d.status, 401);
    assert.ok(!d.error.includes("MT-SECRET"));
  }
  const slow = mockFetch([{ match: () => true, reply: () => json({ message: "Enhance Your Calm" }, 420) }]);
  const s = await publishToMewe({ account: account("mewe"), text: "x", media: [], options: {}, fetchImpl: slow.fetchImpl });
  assert.equal(s.ok, false);
  if (!s.ok) assert.equal(s.tokenDead, false);
});
