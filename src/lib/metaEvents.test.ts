// Raw Meta webhook payloads are stored with their owner when the account is known (B3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { storeMetaEvent, webhookEntryIds } from "./metaEvents.ts";

test("webhookEntryIds collects string and numeric entry ids", () => {
  assert.deepEqual(webhookEntryIds({ entry: [{ id: "1" }, { id: 2 }, { id: "1" }, {}] }), ["1", "2"]);
  assert.deepEqual(webhookEntryIds(null), []);
  assert.deepEqual(webhookEntryIds({ entry: "x" }), []);
});

test("storeMetaEvent sets user_id from the matching Instagram account or Page", async () => {
  const { pool, calls } = createFakePool([
    { match: /select user_id from socialapp\.social_accounts/, reply: (p) => ((p[0] as string[]).includes("page9") ? [{ user_id: "u1" }] : []) },
    { match: /insert into socialapp\.events/, reply: () => [] },
  ]);
  const restore = installFakePool(pool);
  try {
    await storeMetaEvent({ object: "page", entry: [{ id: "page9" }] });
    await storeMetaEvent({ object: "instagram", entry: [{ id: "unknown" }] });
    const inserts = calls.filter((c) => c.sql.startsWith("insert"));
    assert.deepEqual(inserts[0].params.slice(0, 3), ["u1", "meta", "page"]);
    assert.deepEqual(inserts[1].params.slice(0, 3), [null, "meta", "instagram"]);
  } finally {
    restore();
  }
});

test("storeMetaEvent still stores the payload when the owner lookup fails", async () => {
  const { pool, calls } = createFakePool([
    { match: /select user_id/, reply: () => { throw new Error("boom"); } },
    { match: /insert into socialapp\.events/, reply: () => [] },
  ]);
  const restore = installFakePool(pool);
  try {
    await storeMetaEvent({ entry: [{ id: "1" }] });
    assert.equal(calls.at(-1)?.params[0], null);
  } finally {
    restore();
  }
});
