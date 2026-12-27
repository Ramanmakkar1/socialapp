// Unconfirmed Threads posts against a real, throwaway Postgres: row locks, overlapping runs and stale
// confirmations can't be proven with the fake pool. Skipped unless POSKOO_TEST_PG points at a migrated
// database called poskoo_test on a unix socket (never a server on the network) that nothing else is
// using at the same time (a worker claims every due post in it), for example:
//   initdb -D "$D/data" && pg_ctl -D "$D/data" -o "-k $D -c listen_addresses=''" start
//   createdb -h "$D" poskoo_test
//   export DATABASE_SSL=false POSKOO_TEST_PG="postgresql:///poskoo_test?host=$D"
//   DATABASE_URL="$POSKOO_TEST_PG" node scripts/migrate.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { encryptToken } from "./crypto.ts";
import { getPool } from "./db.ts";
import { retryFailedPost } from "./postRetry.ts";
import { publishDuePosts, recoverStuckPublishing } from "./publisher.ts";

const url = process.env.POSKOO_TEST_PG ?? "";
const usable = /^postgres(ql)?:\/\/\/poskoo_test\?host=\//.test(url);
const opts = { skip: usable ? false : "POSKOO_TEST_PG is not set" };
const realError = console.error;

before(() => {
  if (!usable) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = "false";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
  console.error = () => undefined;
});
after(async () => {
  console.error = realError;
  if (usable) await getPool().end();
});

type TargetSeed = { platform: string; status: string; kind?: string };
async function seed(status: string, targets: TargetSeed[]) {
  const db = getPool();
  const user = randomUUID();
  const post = randomUUID();
  await db.query("insert into users (id, email, password_hash) values ($1, $2, 'x')", [user, `${user}@example.test`]);
  await db.query("insert into social_accounts (user_id, platform, external_id, access_token_enc) values ($1, 'threads', $2, $3)", [user, `th-${user}`, encryptToken("synthetic")]);
  await db.query("insert into scheduled_posts (id, user_id, caption, status, scheduled_at) values ($1, $2, 'hi', $3, now() - interval '1 minute')", [post, user, status]);
  for (const t of targets) {
    await db.query("insert into post_targets (post_id, platform, status, error, error_kind) values ($1, $2, $3, $4, $5)", [post, t.platform, t.status, t.kind ? "synthetic error" : null, t.kind ?? null]);
  }
  const read = async () => {
    const r = await db.query("select platform, status, error_kind, external_post_id from post_targets where post_id=$1 order by platform", [post]);
    return Object.fromEntries(r.rows.map((x) => [x.platform, x])) as Record<string, { status: string; error_kind: string | null; external_post_id: string | null }>;
  };
  const postStatus = async () => (await db.query("select status from scheduled_posts where id=$1", [post])).rows[0].status as string;
  return { user, post, read, postStatus };
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Fake Threads: counts threads_publish calls and answers them with `answer`. */
function threads(answer: (n: number) => Response | Promise<Response>) {
  const net = { sent: 0 };
  const fetchImpl = (async (u: string) => {
    if (String(u).endsWith("/threads")) return reply({ id: "container" });
    if (!String(u).endsWith("/threads_publish")) throw new Error(`unexpected request ${u}`);
    net.sent += 1;
    return answer(net.sent);
  }) as unknown as typeof fetch;
  return Object.assign(net, { run: () => publishDuePosts(20, { fetchImpl, sleep: async () => undefined }) });
}

async function warned(post: string, user: string): Promise<string> {
  const res = await retryFailedPost(post, user);
  assert.equal(res.ok, false);
  const version = res.ok ? undefined : res.unconfirmed;
  assert.ok(version, "asks for a confirmation");
  return version;
}

test("pg: an unconfirmed post is never re-sent by later runs or an unconfirmed Retry", opts, async () => {
  const s = await seed("scheduled", [{ platform: "threads", status: "pending" }]);
  const net = threads(() => reply({}, 502));
  await net.run();
  assert.equal((await s.read()).threads.error_kind, "ambiguous");
  assert.equal(await s.postStatus(), "failed");
  await net.run();
  const version = await warned(s.post, s.user);
  assert.equal(await warned(s.post, s.user), version, "asking changes nothing");
  await net.run();
  assert.equal(net.sent, 1);
});

test("pg: retrying another network's failure leaves the unconfirmed Threads target alone", opts, async () => {
  const s = await seed("failed", [{ platform: "instagram", status: "failed", kind: "reconnect" }, { platform: "threads", status: "failed", kind: "ambiguous" }]);
  const net = threads(() => reply({ id: "dup" }));
  assert.deepEqual(await retryFailedPost(s.post, s.user), { ok: true });
  assert.equal((await s.read()).instagram.status, "pending");
  await net.run(); // Instagram has no account here and fails again
  assert.equal(net.sent, 0);
  assert.equal((await s.read()).threads.error_kind, "ambiguous");
  assert.equal(await s.postStatus(), "failed");
});

test("pg: owner and admin confirming at the same moment queue it once", opts, async () => {
  const s = await seed("failed", [{ platform: "threads", status: "failed", kind: "ambiguous" }]);
  const version = await warned(s.post, s.user);
  const answers = await Promise.all([1, 2, 3, 4].map(() => retryFailedPost(s.post, s.user, version)));
  assert.equal(answers.filter((a) => a.ok).length, 1);
  const net = threads(() => reply({ id: "live-1" }));
  await Promise.all([net.run(), net.run(), net.run()]); // overlapping cron runs
  assert.equal(net.sent, 1);
  assert.equal((await s.read()).threads.external_post_id, "live-1");
});

test("pg: a confirmation left open in a tab is refused after another attempt", opts, async () => {
  const s = await seed("failed", [{ platform: "threads", status: "failed", kind: "ambiguous" }]);
  const stale = await warned(s.post, s.user);
  assert.deepEqual(await retryFailedPost(s.post, s.user, stale), { ok: true });
  const net = threads(() => reply({}, 504));
  await net.run();
  assert.equal(await s.postStatus(), "failed");
  const res = await retryFailedPost(s.post, s.user, stale);
  assert.match(res.ok ? "" : res.error, /changed in the meantime/);
  await net.run();
  assert.equal(net.sent, 1);
  assert.notEqual(await warned(s.post, s.user), stale);
});

test("pg: a run that wakes up after recovery and a retry can't turn the live post into a failure", opts, async () => {
  const s = await seed("scheduled", [{ platform: "threads", status: "pending" }]);
  let started!: () => void;
  let wake!: (r: Response) => void;
  const reached = new Promise<void>((r) => (started = r));
  const slow = threads(() => (started(), new Promise<Response>((r) => (wake = r))));
  const slowRun = slow.run();
  await reached;
  await getPool().query("update scheduled_posts set updated_at = now() - interval '1 hour' where id=$1", [s.post]);
  await recoverStuckPublishing();
  assert.equal((await s.read()).threads.error_kind, "ambiguous");
  assert.deepEqual(await retryFailedPost(s.post, s.user, await warned(s.post, s.user)), { ok: true });
  await threads(() => reply({ id: "live-2" })).run();
  wake(reply({ error: { message: "Invalid parameter", code: 100 } }, 400));
  await slowRun;
  assert.deepEqual({ ...(await s.read()).threads }, { platform: "threads", status: "published", error_kind: null, external_post_id: "live-2" });
  assert.equal(await s.postStatus(), "published");
});
