// Deauthorize / data-deletion callbacks for the Meta app and the Threads app (B2, B8).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { META_APP, THREADS_APP, dataDeletionCallback, deauthorizeCallback } from "./metaDeletionCallbacks.ts";
import { signRequest } from "./signedRequest.ts";

const saved = { ...process.env };
afterEach(() => {
  for (const k of ["META_APP_SECRET", "INSTAGRAM_APP_SECRET", "THREADS_APP_SECRET"]) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function post(signed: string): Request {
  return new Request("https://poskoo.test/api/x", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ signed_request: signed }).toString(),
  });
}

test("Threads callbacks accept only the Threads app secret", async () => {
  process.env.META_APP_SECRET = "meta-secret";
  process.env.THREADS_APP_SECRET = "threads-secret";
  const res = await deauthorizeCallback(post(signRequest({ user_id: "t1", algorithm: "HMAC-SHA256" }, "meta-secret")), THREADS_APP);
  assert.equal(res.status, 400);
  delete process.env.THREADS_APP_SECRET;
  const none = await dataDeletionCallback(post(signRequest({ user_id: "t1" }, "threads-secret")), THREADS_APP);
  assert.equal(none.status, 400, "no Threads secret configured: nothing verifies");
});

test("Threads data deletion deletes Threads rows and returns the status URL + code", async () => {
  process.env.THREADS_APP_SECRET = "threads-secret";
  const { pool, calls } = createFakePool([
    { match: /insert into socialapp\.data_deletion_requests/, reply: () => [] },
    { match: /from socialapp\.social_accounts where platform = any/, reply: () => [{ id: "th" }] },
    { match: /select id, user_id, external_id, page_id/, reply: () => [{ id: "th", user_id: "u", external_id: "t1", page_id: null }] },
    { match: /delete from socialapp\.post_targets/, reply: () => [] },
    { match: /^delete from/, reply: () => [] },
    { match: /update socialapp\.data_deletion_requests/, reply: () => [] },
  ]);
  const restore = installFakePool(pool);
  try {
    const res = await dataDeletionCallback(post(signRequest({ user_id: "t1", algorithm: "HMAC-SHA256" }, "threads-secret")), THREADS_APP);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { url: string; confirmation_code: string };
    assert.match(body.url, /\/data-deletion\/status\?code=/);
    assert.ok(body.confirmation_code.length > 0);
    assert.deepEqual(calls.find((c) => /where platform = any/.test(c.sql))?.params, ["t1", ["threads"]]);
    assert.equal(calls.find((c) => c.sql.startsWith("insert"))?.params[1], "threads");
    assert.ok(calls.some((c) => c.sql.startsWith("delete from socialapp.social_accounts")));
  } finally {
    restore();
  }
});

test("Meta app deauthorize disconnects Instagram, Facebook and Threads rows of that user", async () => {
  process.env.META_APP_SECRET = "meta-secret";
  const { pool, calls } = createFakePool([
    { match: /from socialapp\.social_accounts where platform = any/, reply: () => [{ id: "ig" }, { id: "th" }] },
    { match: /update socialapp\.social_accounts set status='disconnected'/, reply: () => [{ id: "ig" }, { id: "th" }] },
    { match: /set secret_enc=null|update socialapp\.dm_queue/, reply: () => [] },
  ]);
  const restore = installFakePool(pool);
  try {
    const res = await deauthorizeCallback(post(signRequest({ user_id: "555" }, "meta-secret")), META_APP);
    assert.deepEqual(await res.json(), { success: true, disconnected: 2 });
    assert.deepEqual(calls[0].params, ["555", ["instagram", "facebook", "threads"]]);
  } finally {
    restore();
  }
});
