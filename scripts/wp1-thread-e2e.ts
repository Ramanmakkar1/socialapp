// WP1 local end-to-end check (throwaway DB 127.0.0.1:55440 only, mocked network):
//   npx tsx scripts/wp1-thread-e2e.ts
// A Bluesky post with a 3-part thread and a daily repeat is created through the REST v1 operation,
// made due, and published by OVERLAPPING publisher runs through the publishDuePosts test seam.
// Asserts: every part goes out exactly once, in order, each reply pointing at the right root /
// parent (uri + cid); ids are stored; the next repeat occurrence is inserted exactly once with its
// target and thread parts; a delayed chain claimed by three overlapping follow-up runs is sent once;
// a switched-off channel is refused. Uses its own user and removes it at the end.
import "./e2e/env";
import assert from "node:assert/strict";
import { encryptToken } from "@/lib/crypto";
import { getPool } from "@/lib/db";
import { publishDueFollowups } from "@/lib/postChain";
import { publishDuePosts } from "@/lib/publisher";
import { scheduleNextOccurrence } from "@/lib/repeatPostsDb";
import { ApiError, type ApiContext } from "@/lib/restApi";
import { createPost, getPost, updatePost } from "@/lib/restApiOps";

const EMAIL = "e2e-wp1@poskoo.test";
const DID = "did:plc:wp1e2e";

type Sent = { text: string; reply?: { root: { uri: string; cid: string }; parent: { uri: string; cid: string } } };
const sent: Sent[] = [];
let lookups = 0;

/** Bluesky PDS mock: createRecord answers a new uri + cid after a short wait (so overlapping runs really overlap). */
const fetchImpl: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("/xrpc/com.atproto.repo.createRecord")) {
    const body = JSON.parse(String(init?.body ?? "{}")) as { repo: string; record: Sent };
    assert.equal(body.repo, DID);
    await new Promise((r) => setTimeout(r, 40));
    sent.push({ text: body.record.text, reply: body.record.reply });
    const n = sent.length;
    return Response.json({ uri: `at://${DID}/app.bsky.feed.post/wp1-${n}`, cid: `cid-wp1-${n}` });
  }
  if (url.includes("/xrpc/com.atproto.repo.getRecord")) {
    lookups += 1;
    return Response.json({ cid: "cid-looked-up" });
  }
  throw new Error(`wp1 e2e: unexpected request ${url.split("?")[0]}`);
};

async function main() {
  const pool = getPool();
  const q = async <T>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

  const others = await q<{ n: number }>(
    `select count(*)::int as n from socialapp.scheduled_posts p join socialapp.users u on u.id = p.user_id
     where u.email <> $1 and p.status in ('scheduled','publishing') and p.scheduled_at <= now()`,
    [EMAIL],
  );
  if (others[0].n > 0) throw new Error("another package has due posts in this DB right now: run again when they are done (this run would publish them through the mock)");

  await pool.query("delete from socialapp.users where email=$1", [EMAIL]);
  const [{ id: userId }] = await q<{ id: string }>("insert into socialapp.users (email, name, email_verified_at) values ($1, 'E2E WP1', now()) returning id", [EMAIL]);
  await pool.query("insert into socialapp.billing_subscriptions (user_id, stripe_customer_id, plan, status) values ($1, 'cus_e2e_wp1', 'Agency', 'active')", [userId]);
  const [{ id: accountId }] = await q<{ id: string }>(
    `insert into socialapp.social_accounts (user_id, platform, external_id, username, access_token_enc, refresh_token_enc, token_expires_at, meta)
     values ($1, 'bluesky', $2, 'wp1.bsky.social', $3, $4, now() + interval '30 days', '{}') returning id`,
    [userId, DID, encryptToken("wp1-access-jwt"), encryptToken("wp1-refresh-jwt")],
  );
  const api: ApiContext = { userId, canPublish: true, keyHash: "wp1-e2e" };
  const soon = () => new Date(Date.now() + 10 * 60_000).toISOString();
  const makeDue = (postId: string) => pool.query("update socialapp.scheduled_posts set scheduled_at = now() - interval '1 minute' where id=$1", [postId]);

  // ---- 1. A 3-part thread with a daily repeat, created through REST v1 ----------------------------
  const created = await createPost(api, {
    caption: "WP1 e2e: part one of three",
    networks: ["bluesky"],
    thread: ["Part two", { text: "Part three", delayMinutes: 0 }],
    repeat: { every: "day", count: 3 },
    scheduledAt: soon(),
    mode: "schedule",
  });
  const post = created.body as { id: string; status: string; thread: unknown[]; repeat: unknown; targets: { id: string; threadParts: unknown[] }[] };
  assert.equal(created.status, 201);
  assert.equal(post.status, "scheduled");
  assert.deepEqual(post.thread, [{ text: "Part two", delayMinutes: 0 }, { text: "Part three", delayMinutes: 0 }]);
  assert.deepEqual(post.repeat, { every: "day", interval: 1, until: null, count: 3 });
  assert.equal(post.targets[0].threadParts.length, 2);

  // A PATCH that does not mention the thread keeps it (targets and follow-ups are rewritten on save).
  await updatePost(api, post.id, { caption: "WP1 e2e: part one of three (edited)" });
  const [{ n: kept }] = await q<{ n: number }>("select count(*)::int as n from socialapp.post_target_followups f join socialapp.post_targets t on t.id=f.target_id where t.post_id=$1", [post.id]);
  assert.equal(kept, 2, "thread parts survive an update that leaves `thread` out");

  await makeDue(post.id);
  // Two publisher runs at the same moment, then two more (nothing may be left to send).
  const runs = await Promise.all([publishDuePosts(20, { fetchImpl }), publishDuePosts(20, { fetchImpl })]);
  await Promise.all([publishDuePosts(20, { fetchImpl }), publishDuePosts(20, { fetchImpl })]);
  assert.equal(runs[0].published + runs[1].published, 1, "the main post is published by exactly one run");

  assert.deepEqual(sent.map((s) => s.text), ["WP1 e2e: part one of three (edited)", "Part two", "Part three"], "three records, in order, none twice");
  const uri = (n: number) => `at://${DID}/app.bsky.feed.post/wp1-${n}`;
  assert.equal(sent[0].reply, undefined);
  assert.deepEqual(sent[1].reply, { root: { uri: uri(1), cid: "cid-wp1-1" }, parent: { uri: uri(1), cid: "cid-wp1-1" } });
  assert.deepEqual(sent[2].reply, { root: { uri: uri(1), cid: "cid-wp1-1" }, parent: { uri: uri(2), cid: "cid-wp1-2" } });
  assert.equal(lookups, 0, "cids come from the stored outcome, no getRecord lookups");

  const after = (await getPost(userId, post.id)) as { status: string; targets: { status: string; warning: string | null; threadParts: { index: number; status: string; remotePostId: string }[] }[] };
  assert.equal(after.status, "published");
  assert.equal(after.targets[0].status, "published");
  assert.equal(after.targets[0].warning, null);
  assert.deepEqual(after.targets[0].threadParts.map((p) => [p.index, p.status, p.remotePostId]), [[0, "published", uri(2)], [1, "published", uri(3)]]);

  // ---- 2. Repeat: the next occurrence exists exactly once, with its target and thread parts --------
  const next = await q<{ id: string; status: string; scheduled_at: Date; repeat_parent_id: string; targets: number; parts: number }>(
    `select p.id, p.status, p.scheduled_at, p.repeat_parent_id,
       (select count(*)::int from socialapp.post_targets t where t.post_id=p.id) as targets,
       (select count(*)::int from socialapp.post_target_followups f join socialapp.post_targets t on t.id=f.target_id where t.post_id=p.id and f.status='pending') as parts
     from socialapp.scheduled_posts p where p.repeat_parent_id=$1`,
    [post.id],
  );
  assert.equal(next.length, 1, "one next occurrence, although two runs finished the post");
  assert.equal(next[0].status, "scheduled");
  assert.equal(next[0].targets, 1);
  assert.equal(next[0].parts, 2);
  assert.ok(next[0].scheduled_at.getTime() > Date.now() && next[0].scheduled_at.getTime() < Date.now() + 25 * 3600_000, "tomorrow, same time");
  const again = await Promise.all([scheduleNextOccurrence(post.id), scheduleNextOccurrence(post.id)]);
  assert.deepEqual(again.map((r) => r.reason), ["exists", "exists"]);
  // Deleting the upcoming post stops the series: a later status refresh does not bring it back.
  await pool.query("delete from socialapp.scheduled_posts where id=$1", [next[0].id]);
  assert.equal((await scheduleNextOccurrence(post.id)).reason, "exists");
  const [{ n: left }] = await q<{ n: number }>("select count(*)::int as n from socialapp.scheduled_posts where repeat_parent_id=$1", [post.id]);
  assert.equal(left, 0);

  // ---- 3. A delayed chain claimed by three overlapping follow-up runs ----------------------------
  sent.length = 0;
  const second = (await createPost(api, {
    caption: "WP1 e2e: delayed chain",
    networks: ["bluesky"],
    accounts: { bluesky: [accountId] },
    thread: [{ text: "Later one", delayMinutes: 5 }, { text: "Later two", delayMinutes: 5 }],
    scheduledAt: soon(),
    mode: "schedule",
  })).body as { id: string };
  await makeDue(second.id);
  await publishDuePosts(20, { fetchImpl });
  assert.deepEqual(sent.map((s) => s.text), ["WP1 e2e: delayed chain"], "parts wait for their delay");
  await pool.query("update socialapp.post_targets set published_at = now() - interval '6 minutes' where post_id=$1", [second.id]);
  const overlap = await Promise.all([publishDueFollowups(20, { fetchImpl }), publishDueFollowups(20, { fetchImpl }), publishDueFollowups(20, { fetchImpl })]);
  assert.equal(overlap.reduce((n, r) => n + r.published, 0), 1, "the first delayed part is sent once by three overlapping runs");
  assert.deepEqual(sent.map((s) => s.text), ["WP1 e2e: delayed chain", "Later one"], "part two still waits for its own delay");
  await pool.query("update socialapp.post_target_followups f set published_at = now() - interval '6 minutes' from socialapp.post_targets t where t.id=f.target_id and t.post_id=$1 and f.idx=0", [second.id]);
  await Promise.all([publishDueFollowups(20, { fetchImpl }), publishDueFollowups(20, { fetchImpl })]);
  await publishDueFollowups(20, { fetchImpl });
  assert.deepEqual(sent.map((s) => s.text), ["WP1 e2e: delayed chain", "Later one", "Later two"]);
  assert.equal(sent[2].reply?.parent.uri, uri(2));
  assert.equal(sent[2].reply?.root.uri, uri(1));

  // ---- 4. A failed part warns on the live post and never re-sends anything ------------------------
  sent.length = 0;
  const third = (await createPost(api, { caption: "WP1 e2e: failing chain", networks: ["bluesky"], thread: ["Will fail", "Never sent"], scheduledAt: soon(), mode: "schedule" })).body as { id: string };
  await makeDue(third.id);
  let failNext = true;
  const flaky: typeof fetch = async (input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { record?: Sent };
    if (body.record?.reply && failNext) {
      failNext = false;
      return Response.json({ error: "InvalidRequest", message: "boom" }, { status: 400 });
    }
    return fetchImpl(input, init);
  };
  await publishDuePosts(20, { fetchImpl: flaky });
  await publishDuePosts(20, { fetchImpl: flaky });
  const failed = (await getPost(userId, third.id)) as { status: string; targets: { status: string; warning: string | null; threadParts: { status: string }[] }[] };
  assert.equal(failed.status, "published", "the post itself stays published");
  assert.deepEqual(failed.targets[0].threadParts.map((p) => p.status), ["failed", "skipped"]);
  assert.match(failed.targets[0].warning ?? "", /part 2 of the thread didn't go out/);
  assert.deepEqual(sent.map((s) => s.text), ["WP1 e2e: failing chain"], "the main post was sent once and never again");

  // ---- 5. A switched-off channel is refused --------------------------------------------------------
  await pool.query("update socialapp.social_accounts set disabled_at = now() where id=$1", [accountId]);
  await assert.rejects(
    createPost(api, { caption: "WP1 e2e: channel is off", networks: ["bluesky"], scheduledAt: soon(), mode: "schedule" }),
    (err: unknown) => err instanceof ApiError && err.status === 422 && /Connect Bluesky first/.test(err.message),
  );

  await pool.query("delete from socialapp.users where email=$1", [EMAIL]);
  console.log("wp1 thread e2e: OK (3-part Bluesky thread once and in order under overlapping runs; repeat occurrence once; delayed chain once; failed part warns; disabled channel refused)");
}

main()
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error("wp1 thread e2e: FAILED\n", err);
    await getPool().query("delete from socialapp.users where email=$1", [EMAIL]).catch(() => undefined);
    process.exit(1);
  });
