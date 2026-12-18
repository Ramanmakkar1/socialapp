// Meta data deletion (B2/B8), retry of failed deletions, and the retention purges (B3, disconnected accounts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import {
  disconnectAccounts,
  findAccountIdsByMetaUser,
  handleDataDeletionRequest,
  purgeDisconnectedAccountData,
  purgeOldMetaEvents,
  retryPendingDeletions,
} from "./accountData.ts";

function withPool(handlers: FakeHandler[]) {
  const fake = createFakePool(handlers);
  const restore = installFakePool(fake.pool);
  return { ...fake, restore };
}

const deleteHandlers = (accounts: { id: string; user_id: string; external_id: string; page_id: string | null }[]): FakeHandler[] => [
  { match: /select id, user_id, external_id, page_id from socialapp\.social_accounts where id = any/, reply: () => accounts },
  { match: /delete from socialapp\.post_targets/, reply: () => [] },
  { match: /^delete from socialapp\.(dm_queue|contacts|events|social_accounts)/, reply: () => [] },
];

test("findAccountIdsByMetaUser matches Instagram, Facebook and Threads rows by default", async () => {
  const { calls, restore } = withPool([{ match: /from socialapp\.social_accounts where platform = any/, reply: () => [{ id: "a1" }, { id: "t1" }] }]);
  try {
    assert.deepEqual(await findAccountIdsByMetaUser("123"), ["a1", "t1"]);
    assert.deepEqual(calls[0].params, ["123", ["instagram", "facebook", "threads"]]);
    await findAccountIdsByMetaUser("9", ["threads"]);
    assert.deepEqual(calls[1].params, ["9", ["threads"]]);
  } finally {
    restore();
  }
});

test("data deletion deletes every matched account, events by IG id and Page id, and completes the request", async () => {
  const { calls, restore } = withPool([
    { match: /insert into socialapp\.data_deletion_requests/, reply: () => [] },
    { match: /from socialapp\.social_accounts where platform = any/, reply: () => [{ id: "ig" }, { id: "th" }] },
    ...deleteHandlers([
      { id: "ig", user_id: "u1", external_id: "178", page_id: "page9" },
      { id: "th", user_id: "u1", external_id: "th55", page_id: null },
    ]),
    { match: /update socialapp\.data_deletion_requests set status=\$2/, reply: () => [] },
  ]);
  try {
    const r = await handleDataDeletionRequest("app-scoped-1", "instagram");
    assert.equal(r.status, "completed");
    const insert = calls.find((c) => c.sql.startsWith("insert into socialapp.data_deletion_requests"));
    assert.equal(insert?.params[1], "instagram");
    assert.equal(insert?.params[3], "app-scoped-1", "raw id kept only until the request finishes");
    const eventDeletes = calls.filter((c) => c.sql.startsWith("delete from socialapp.events")).map((c) => c.params[0]);
    assert.deepEqual(eventDeletes, ["178", "page9", "th55"]);
    const done = calls.find((c) => /set status=\$2/.test(c.sql));
    assert.deepEqual(done?.params, [r.code, "completed", 2]);
    assert.match(done!.sql, /meta_user_id=null/);
  } finally {
    restore();
  }
});

test("data deletion with no matching account is not_found (not a false 'completed')", async () => {
  const { calls, restore } = withPool([
    { match: /insert into socialapp\.data_deletion_requests/, reply: () => [] },
    { match: /from socialapp\.social_accounts where platform = any/, reply: () => [] },
    { match: /update socialapp\.data_deletion_requests set status=\$2/, reply: () => [] },
  ]);
  try {
    const r = await handleDataDeletionRequest("x", "threads", ["threads"]);
    assert.equal(r.status, "not_found");
    assert.equal(calls.find((c) => c.sql.startsWith("insert"))?.params[1], "threads");
  } finally {
    restore();
  }
});

test("a failed deletion stays 'received' with the error recorded, and the daily retry finishes it", async () => {
  let fail = true;
  const { calls, restore } = withPool([
    { match: /insert into socialapp\.data_deletion_requests/, reply: () => [] },
    {
      match: /from socialapp\.social_accounts where platform = any/,
      reply: () => {
        if (fail) throw new Error("db down");
        return [{ id: "ig" }];
      },
    },
    { match: /set attempts=attempts\+1, last_error=\$2/, reply: () => [] },
    {
      match: /select code, platform, meta_user_id, attempts from socialapp\.data_deletion_requests/,
      reply: () => [
        { code: "C1", platform: "threads", meta_user_id: "th55", attempts: 1 },
        { code: "OLD", platform: "instagram", meta_user_id: null, attempts: 0 },
      ],
    },
    ...deleteHandlers([{ id: "ig", user_id: "u1", external_id: "th55", page_id: null }]),
    { match: /update socialapp\.data_deletion_requests set status=\$2/, reply: () => [] },
  ]);
  try {
    // findAccountIdsByMetaUser falls back to a second query when the first throws: both fail here.
    const r = await handleDataDeletionRequest("th55", "instagram");
    assert.equal(r.status, "received");
    assert.ok(calls.some((c) => /last_error=\$2/.test(c.sql) && c.params[1] === "db down"));
    fail = false;
    const retry = await retryPendingDeletions();
    assert.deepEqual(retry, { retried: 2, finished: 1, failed: 1 });
    const lookup = calls.filter((c) => /where platform = any/.test(c.sql)).at(-1);
    assert.deepEqual(lookup?.params, ["th55", ["threads"]], "a Threads request only matches Threads rows");
    assert.ok(calls.some((c) => /set status=\$2/.test(c.sql) && c.params[0] === "C1"));
  } finally {
    restore();
  }
});

test("disconnect wipes tokens and skips pending DMs", async () => {
  const { calls, restore } = withPool([
    { match: /update socialapp\.social_accounts set status='disconnected'/, reply: () => [{ id: "a" }] },
    { match: /set secret_enc=null/, reply: () => [] },
    { match: /update socialapp\.dm_queue set status='skipped'/, reply: () => [] },
  ]);
  try {
    assert.equal(await disconnectAccounts(["a"]), 1);
    assert.match(calls[0].sql, /access_token_enc=null, refresh_token_enc=null/);
    assert.equal(await disconnectAccounts([]), 0);
  } finally {
    restore();
  }
});

test("purgeOldMetaEvents deletes Meta payloads older than 30 days", async () => {
  const { calls, restore } = withPool([{ match: /delete from socialapp\.events where source='meta' and received_at/, reply: () => [{ id: "1" }, { id: "2" }] }]);
  try {
    assert.equal(await purgeOldMetaEvents(), 2);
    assert.deepEqual(calls[0].params, [30]);
  } finally {
    restore();
  }
});

test("purgeDisconnectedAccountData removes contacts, DM text and events of accounts disconnected 30+ days", async () => {
  const { calls, restore } = withPool([
    { match: /select a\.id, a\.external_id, a\.page_id from socialapp\.social_accounts a/, reply: () => [{ id: "acc", external_id: "178", page_id: null }] },
    { match: /^delete from socialapp\.(dm_queue|contacts|events)/, reply: () => [] },
  ]);
  try {
    assert.equal(await purgeDisconnectedAccountData(), 1);
    assert.match(calls[0].sql, /status='disconnected' and a\.disconnected_at < now\(\) - make_interval/);
    assert.deepEqual(calls[0].params, [30, 200]);
    const deletes = calls.slice(1).map((c) => c.sql.split(" ")[2]);
    assert.deepEqual(deletes, ["socialapp.dm_queue", "socialapp.contacts", "socialapp.events"]);
    assert.ok(!calls.some((c) => /delete from socialapp\.social_accounts/.test(c.sql)), "the account row stays");
  } finally {
    restore();
  }
});
