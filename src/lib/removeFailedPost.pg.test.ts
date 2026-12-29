// "Remove" on failed posts, against a real throwaway Postgres (setup: src/lib/threadsRetry.pg.test.ts).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { getPool } from "./db.ts";
import { removeFailedPost } from "./postMutations.ts";

const url = process.env.POSKOO_TEST_PG ?? "";
const usable = /^postgres(ql)?:\/\/\/poskoo_test\?host=\//.test(url);
const opts = { skip: usable ? false : "POSKOO_TEST_PG is not set" };

before(() => {
  if (!usable) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = "false";
});
after(async () => {
  if (usable) await getPool().end();
});

async function seed(targets: Record<string, string>, status = "failed") {
  const db = getPool();
  const [user, post] = [randomUUID(), randomUUID()];
  await db.query("insert into users (id, email, password_hash) values ($1, $2, 'x')", [user, `${user}@example.test`]);
  await db.query("insert into scheduled_posts (id, user_id, caption, status, scheduled_at) values ($1, $2, 'hi', $3, now())", [post, user, status]);
  for (const [platform, s] of Object.entries(targets)) await db.query("insert into post_targets (post_id, platform, status) values ($1, $2, $3)", [post, platform, s]);
  const read = async () => ({
    post: (await db.query("select status from scheduled_posts where id=$1", [post])).rows[0]?.status as string | undefined,
    targets: (await db.query("select platform from post_targets where post_id=$1 order by 1", [post])).rows.map((r) => r.platform as string),
  });
  return { user, post, read };
}

test("pg: a post that failed everywhere is deleted", opts, async () => {
  const s = await seed({ tiktok: "failed" });
  assert.deepEqual(await removeFailedPost(s.post, s.user), { ok: true });
  assert.deepEqual(await s.read(), { post: undefined, targets: [] });
});

test("pg: a post that is live on one network keeps that copy and counts as published", opts, async () => {
  const s = await seed({ pinterest: "failed", x: "published" });
  assert.deepEqual(await removeFailedPost(s.post, s.user), { ok: true });
  assert.deepEqual(await s.read(), { post: "published", targets: ["x"] });
});

test("pg: someone else's post, and one still going out, are left alone", opts, async () => {
  const s = await seed({ pinterest: "failed", x: "published" });
  assert.equal((await removeFailedPost(s.post, randomUUID())).ok, false);
  assert.deepEqual(await s.read(), { post: "failed", targets: ["pinterest", "x"] });
  const busy = await seed({ pinterest: "failed", x: "publishing" }, "publishing");
  assert.equal((await removeFailedPost(busy.post, busy.user)).ok, false);
  assert.deepEqual((await busy.read()).targets, ["pinterest", "x"]);
});
