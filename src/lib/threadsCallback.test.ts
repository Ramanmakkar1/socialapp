// The real /api/threads/callback route with a fake signed-in user, cookie jar, database and fetch.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { json, mockFetch } from "../test-utils/mockFetch.ts";
import { GET } from "../app/api/threads/callback/route.ts";
import { setOAuthRouteDepsForTests } from "./networks/routes.ts";

const ID = "17841405793187219";
const realFetch = globalThis.fetch;
const saved = { id: process.env.THREADS_APP_ID, secret: process.env.THREADS_APP_SECRET };

beforeEach(() => {
  process.env.THREADS_APP_ID = "1234";
  process.env.THREADS_APP_SECRET = "synthetic-secret";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setOAuthRouteDepsForTests();
  for (const [k, v] of [["THREADS_APP_ID", saved.id], ["THREADS_APP_SECRET", saved.secret]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

/** `owner`: who has the account when the route checks; `lost`: another user saves it before we do. */
async function callback(query: string, opts: { cookie?: string | null; owner?: string; lost?: boolean } = {}) {
  const deleted: string[] = [];
  const cookie = opts.cookie === undefined ? "st-1" : opts.cookie;
  setOAuthRouteDepsForTests({
    user: async () => ({ id: "u1" }),
    cookieJar: async () => ({
      get: (name) => (name === "threads_oauth_state" && cookie ? { value: cookie } : undefined),
      delete: (o) => deleted.push(`${o.name} ${o.path}`),
    }),
  });
  const net = mockFetch([
    { match: /POST .*\/oauth\/access_token$/, reply: () => json({ access_token: "short", user_id: 1 }) },
    { match: /GET .*\/access_token\?/, reply: () => json({ access_token: "long" }) },
    { match: /GET .*\/me\?/, reply: () => json({ id: ID, username: "poskoo" }) },
  ]);
  globalThis.fetch = net.fetchImpl;
  const { pool, calls } = createFakePool([
    { match: /^select user_id from socialapp\.social_accounts/, reply: () => (opts.owner ? [{ user_id: opts.owner }] : []) },
    { match: /^with moved as|starts_with\(external_id/, reply: () => [] }, // nothing to move
    { match: /^insert into socialapp\.social_accounts/, reply: () => (opts.lost ? [] : [{ id: "acc" }]) },
    { match: /^select/, reply: () => [] }, // plan limit look-ups: free plan, nothing connected yet
  ]);
  const restore = installFakePool(pool);
  try {
    const res = await GET(new Request(`https://poskoo.test/api/threads/callback?${query}`));
    const to = new URL(res.headers.get("location")!);
    return { to: to.pathname + to.search, deleted, requests: net.calls.length, insert: calls.find((c) => c.sql.startsWith("insert into socialapp.social_accounts")) };
  } finally {
    restore();
  }
}

test("Threads callback: a valid state saves the account for this user", async () => {
  const r = await callback("code=c&state=st-1");
  assert.equal(r.to, "/app/publish?connected=threads");
  assert.deepEqual(r.insert?.params.slice(0, 3), ["u1", ID, "poskoo"]);
  assert.equal(r.insert?.params[4], "5184000", "no expires_in means 60 days");
  assert.deepEqual(r.deleted, ["threads_oauth_state /api/threads"]);
});

test("Threads callback: another user saving the account first offers to connect it here, not 'connected'", async () => {
  const r = await callback("code=c&state=st-1", { lost: true });
  assert.ok(r.insert, "the ownership check passed and the save lost the race");
  assert.equal(r.to, "/app/publish?net=threads&connect_error=taken");
});

test("Threads callback: an account in use elsewhere is not written without the person's choice", async () => {
  const r = await callback("code=c&state=st-1", { owner: "u2" });
  assert.equal(r.to, "/app/publish?net=threads&connect_error=taken");
  assert.equal(r.insert, undefined);
});

test("Threads callback: a wrong, missing or expired state stops before any request, and is used up", async () => {
  for (const [query, cookie] of [["code=c&state=other", "st-1"], ["code=c", "st-1"], ["state=st-1", "st-1"], ["code=c&state=st-1", null]] as const) {
    const r = await callback(query, { cookie });
    assert.equal(r.to, "/app/settings?threads=state_error", query);
    assert.equal(r.requests, 0);
    assert.equal(r.insert, undefined);
    assert.equal(r.deleted.length, 1);
  }
});

test("Threads callback: declining on Meta's page saves nothing", async () => {
  const r = await callback("error=access_denied&state=st-1");
  assert.equal(r.to, "/app/settings?threads=declined");
  assert.equal(r.requests, 0);
});
