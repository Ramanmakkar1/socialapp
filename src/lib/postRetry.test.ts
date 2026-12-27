// retryFailedPost: the shared retry path (calendar Retry + admin Retry).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { retryFailedPost } from "./postRetry.ts";
import { retryWithConfirm, type RetryAnswer } from "./retryConfirm.ts";

const POST = "7b494478-a7c8-4871-a22e-55af6d313158";
const USER = "3230f748-f38f-46ea-b7f0-1e11e21b1487";

function handlers(opts: { scheduledThisMonth?: number; postUpdated?: boolean; targetsUpdated?: number; unconfirmed?: string[] }): FakeHandler[] {
  return [
    { match: /select email from socialapp.users/, reply: () => [] },
    { match: /from socialapp.billing_subscriptions/, reply: () => [] },
    { match: /select count\(\*\)::int as n from socialapp.scheduled_posts/, reply: () => [{ n: opts.scheduledThisMonth ?? 0 }] },
    { match: /array_agg\(distinct t\.platform/, reply: () => (opts.unconfirmed ? [{ version: "1700000000.123456", networks: opts.unconfirmed }] : []) },
    { match: /^update scheduled_posts/, reply: () => (opts.postUpdated === false ? [] : [{ id: POST }]) },
    { match: /^update post_targets/, reply: () => Array.from({ length: opts.targetsUpdated ?? 1 }, (_, i) => ({ id: String(i) })) },
  ];
}

test("retryFailedPost requeues the post and its failed targets in one transaction, for that owner only", async () => {
  const fake = createFakePool(handlers({}));
  const restore = installFakePool(fake.pool);
  try {
    assert.deepEqual(await retryFailedPost(POST, USER), { ok: true });
    const tx = fake.calls.filter((c) => c.client !== "pool").map((c) => c.sql.split(" ")[0]);
    assert.deepEqual(tx, ["begin", "update", "update", "commit"]);
    const upd = fake.calls.find((c) => c.sql.startsWith("update scheduled_posts"))!;
    assert.deepEqual(upd.params, [POST, USER]);
    assert.match(upd.sql, /status='failed'/);
  } finally {
    restore();
  }
});

test("retryFailedPost rolls back when the post is not this user's failed post", async () => {
  const fake = createFakePool(handlers({ postUpdated: false }));
  const restore = installFakePool(fake.pool);
  try {
    assert.deepEqual(await retryFailedPost(POST, USER), { ok: false, error: "Post not found." });
    assert.ok(fake.calls.some((c) => c.sql === "rollback"));
    assert.ok(!fake.calls.some((c) => c.sql.startsWith("update post_targets")));
  } finally {
    restore();
  }
});

test("retryFailedPost rolls back when no target was failed", async () => {
  const fake = createFakePool(handlers({ targetsUpdated: 0 }));
  const restore = installFakePool(fake.pool);
  try {
    assert.deepEqual(await retryFailedPost(POST, USER), { ok: false, error: "Could not retry post." });
    assert.ok(fake.calls.some((c) => c.sql === "rollback"));
    assert.ok(!fake.calls.some((c) => c.sql === "commit"));
  } finally {
    restore();
  }
});

test("retryFailedPost keeps the owner's monthly plan limit (Free: 10)", async () => {
  const fake = createFakePool(handlers({ scheduledThisMonth: 10 }));
  const restore = installFakePool(fake.pool);
  try {
    const res = await retryFailedPost(POST, USER);
    assert.equal(res.ok, false);
    assert.match(res.ok ? "" : res.error, /10 scheduled posts per month/);
    assert.ok(!fake.calls.some((c) => c.sql.startsWith("update")));
  } finally {
    restore();
  }
});

test("retryFailedPost never requeues a target that may already be live without a confirmation", async () => {
  const fake = createFakePool(handlers({}));
  const restore = installFakePool(fake.pool);
  try {
    await retryFailedPost(POST, USER);
    assert.match(fake.calls.find((c) => c.sql.startsWith("update post_targets"))!.sql, /status='failed' and error_kind is distinct from 'ambiguous' returning id$/);
  } finally {
    restore();
  }
});

test("retryFailedPost: only unconfirmed targets left -> nothing is queued, the networks are named", async () => {
  const fake = createFakePool(handlers({ targetsUpdated: 0, unconfirmed: ["facebook", "threads"] }));
  const restore = installFakePool(fake.pool);
  try {
    const res = await retryFailedPost(POST, USER);
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.match(res.error, /may already be live on Facebook and Threads/);
    assert.equal(res.unconfirmed, "1700000000.123456");
    assert.ok(!fake.calls.some((c) => c.sql === "commit"));
  } finally {
    restore();
  }
});

test("retryFailedPost: a confirmation only covers the exact failure that was shown", async () => {
  for (const postUpdated of [true, false]) {
    const fake = createFakePool(handlers({ postUpdated }));
    const restore = installFakePool(fake.pool);
    try {
      const res = await retryFailedPost(POST, USER, "1700000000.123456");
      const upd = fake.calls.find((c) => c.sql.startsWith("update scheduled_posts"))!;
      assert.deepEqual(upd.params, [POST, USER, "1700000000.123456"]);
      assert.match(upd.sql, /status='failed' and extract\(epoch from updated_at\)::text=\$3/);
      if (postUpdated) assert.deepEqual(res, { ok: true });
      else assert.match(res.ok ? "" : res.error, /changed in the meantime/);
    } finally {
      restore();
    }
  }
});

test("retryWithConfirm: asks only about an unconfirmed post, and sends the confirmation it was given", async () => {
  const run = async (first: RetryAnswer, yes: boolean) => {
    const sent: (string | undefined)[] = [];
    const asked: string[] = [];
    const answer = await retryWithConfirm(async (c) => (sent.push(c), c ? { ok: true } : first), (q) => (asked.push(q), yes));
    return { sent, asked: asked.length, ok: answer.ok };
  };
  const unsure = { ok: false, error: "may already be live", unconfirmed: "v1" };
  assert.deepEqual(await run({ ok: true }, true), { sent: [undefined], asked: 0, ok: true });
  assert.deepEqual(await run({ ok: false, error: "x" }, true), { sent: [undefined], asked: 0, ok: false });
  assert.deepEqual(await run(unsure, false), { sent: [undefined], asked: 1, ok: false });
  assert.deepEqual(await run(unsure, true), { sent: [undefined, "v1"], asked: 1, ok: true });
});
