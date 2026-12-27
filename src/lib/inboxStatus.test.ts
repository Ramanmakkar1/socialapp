// Inbox writes: comment flags, the one private reply per comment, and the comment totals.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { claimPrivateReply, commentTotals, markCommentDone, markCommentLiked, releasePrivateReply, toggleCommentDone, toggleCommentHidden } from "./inbox.ts";

async function sqlOf(handlers: FakeHandler[], run: () => Promise<unknown>) {
  const { pool, calls } = createFakePool(handlers);
  const restore = installFakePool(pool);
  try {
    return { result: await run(), sql: calls.map((c) => c.sql) };
  } finally {
    restore();
  }
}

test("the first Done / Hide / Like click is stored: the inserted row already has the new value", async () => {
  const cases = [
    [toggleCommentDone, "done", "not socialapp.comment_status.done"],
    [toggleCommentHidden, "hidden", "not socialapp.comment_status.hidden"],
    [markCommentDone, "done", "true"],
    [markCommentLiked, "liked", "true"],
  ] as const;
  for (const [write, column, next] of cases) {
    const { sql } = await sqlOf([{ match: /comment_status/, reply: () => [] }], () => write("u", "a", "c"));
    assert.ok(sql[0].includes(`(user_id, social_account_id, comment_id, ${column}) values ($1,$2,$3,true)`), sql[0]);
    assert.ok(sql[0].includes(`do update set ${column} = ${next},`), sql[0]);
  }
});

test("a private reply takes over only an auto-DM that was certainly never sent, and only its own claim is released", async () => {
  const claim = await sqlOf([{ match: /^insert into socialapp\.dm_queue as q/, reply: () => [] }], () => claimPrivateReply("u", "a", "c", "p", "hi"));
  assert.equal(claim.result, null, "taken: no row comes back");
  assert.match(claim.sql[0], /where q\.user_id = excluded\.user_id and \(q\.kind <> 'manual_reply' and \(\(q\.status = 'skipped' and q\.attempts = 0\) or \(q\.status = 'failed' and q\.attempts <= 1\)\)\)/);
  const release = await sqlOf([{ match: /^delete from socialapp\.dm_queue/, reply: () => [] }], () => releasePrivateReply("q1"));
  assert.match(release.sql[0], /status='skipped' and kind='manual_reply'/);
});

test("commentTotals reports everything counted by the database, not the inbox page's 100 comments", async () => {
  const { result, sql } = await sqlOf(
    [{ match: /^with c as/, reply: () => [{ name: "ana", n: 150, total: 420, commenters: 90, unanswered: 240 }] }],
    () => commentTotals("u"),
  );
  assert.deepEqual(result, { total: 420, commenters: 90, unanswered: 240, top: [{ name: "ana", count: 150 }] });
  assert.doesNotMatch(sql[0], /limit \d/);
});
