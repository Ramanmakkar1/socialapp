// Saving a Threads account at the end of the OAuth callback (src/app/api/threads/callback/route.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { decryptToken } from "./crypto.ts";
import { saveThreadsAccount } from "./threadsAccounts.ts";

const input = { externalId: "17841405793187219", username: "poskoo", accessToken: "synthetic-token", expiresIn: 5000000, scopes: ["threads_basic"] };

async function save(rows: unknown[], over: Partial<typeof input> = {}) {
  const { pool, calls } = createFakePool([
    { match: /^select user_id from|^with moved as|starts_with\(external_id/, reply: () => [] },
    { match: /insert into socialapp\.social_accounts/, reply: () => rows },
  ]);
  const restore = installFakePool(pool);
  try {
    const saved = await saveThreadsAccount("u1", { ...input, ...over });
    const call = calls.find((c) => /insert into socialapp\.social_accounts/.test(c.sql))!;
    return { saved, call, token: decryptToken(String(call.params[3])) };
  } finally {
    restore();
  }
}

test("saveThreadsAccount: stores the encrypted token and Meta's expiry", async () => {
  const { saved, call, token } = await save([{ id: "acc" }]);
  assert.equal(saved, true);
  assert.deepEqual(call.params.slice(0, 3), ["u1", input.externalId, "poskoo"]);
  assert.notEqual(call.params[3], input.accessToken);
  assert.equal(token, input.accessToken);
  assert.equal(call.params[4], "5000000");
});

test("saveThreadsAccount: a missing or unreadable expires_in means 60 days, not 'expired now'", async () => {
  for (const expiresIn of [0, Number.NaN]) {
    assert.equal((await save([{ id: "acc" }], { expiresIn })).call.params[4], "5184000");
  }
});

test("saveThreadsAccount: false when the account belongs to another user (no row written)", async () => {
  const { saved, call } = await save([]);
  assert.equal(saved, false);
  assert.match(call.sql, /where social_accounts\.user_id = excluded\.user_id returning id$/);
});
