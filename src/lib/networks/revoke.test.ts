// Disconnect / Delete withdraws Poskoo's access at TikTok and X, and never throws.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../../test-utils/fakePool.ts";

Object.assign(process.env, {
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  TIKTOK_CLIENT_KEY: "ck", TIKTOK_CLIENT_SECRET: "cs", X_CLIENT_ID: "xid", X_CLIENT_SECRET: "xs",
});

async function run(platform: string | null, fetchImpl: typeof fetch) {
  const { encryptToken } = await import("../crypto.ts");
  const { revokeNetworkAccess } = await import("./revoke.ts");
  const fake = createFakePool([
    { match: /select platform, access_token_enc from socialapp\.social_accounts/, reply: () => (platform ? [{ platform, access_token_enc: encryptToken("AT") }] : []) },
  ]);
  const restore = installFakePool(fake.pool);
  try {
    await revokeNetworkAccess("acc-1", fetchImpl);
  } finally {
    restore();
  }
}

test("TikTok and X tokens are revoked at the network", async () => {
  const seen: { url: string; body: URLSearchParams; auth: string | null }[] = [];
  const ok = (async (url: string, init: RequestInit) => {
    seen.push({ url, body: new URLSearchParams(String(init.body)), auth: new Headers(init.headers).get("authorization") });
    return new Response("{}");
  }) as unknown as typeof fetch;
  await run("tiktok", ok);
  await run("x", ok);
  assert.equal(seen[0].url, "https://open.tiktokapis.com/v2/oauth/revoke/");
  assert.deepEqual(Object.fromEntries(seen[0].body), { client_key: "ck", client_secret: "cs", token: "AT" });
  assert.equal(seen[1].url, "https://api.x.com/2/oauth2/revoke");
  assert.equal(seen[1].body.get("token"), "AT");
  assert.equal(seen[1].auth, `Basic ${Buffer.from("xid:xs").toString("base64")}`);
});

test("other channels make no request, and a network failure is swallowed", async () => {
  let calls = 0;
  const down = (async () => {
    calls += 1;
    throw new Error("down");
  }) as unknown as typeof fetch;
  await run(null, down);
  assert.equal(calls, 0);
  await run("tiktok", down);
  assert.equal(calls, 1);
});
