import assert from "node:assert/strict";
import { test } from "node:test";
import { parseThread, publishDueFollowups, replyRefFor, sendMetaFollowup, threadError, type ClaimedFollowup } from "./postChain.ts";
import type { NetAccount, PublishInput } from "./networks/common.ts";

test("parseThread: trims, drops empty parts, clamps delays, accepts plain strings", () => {
  const parts = parseThread([" one ", "", { text: "two", delayMinutes: 99999 }, { text: " ", media: [] }, { text: "three", delayMinutes: -5, media: ["https://x.test/a.jpg", 3] }, 7]);
  assert.deepEqual(parts, [
    { text: "one", media: [], delayMinutes: 0 },
    { text: "two", media: [], delayMinutes: 7 * 24 * 60 },
    { text: "three", media: ["https://x.test/a.jpg"], delayMinutes: 0 },
  ]);
  assert.deepEqual(parseThread("nope"), []);
});

test("threadError: per-network part count and per-part length, other networks ignore the thread", () => {
  const part = (text: string) => ({ text, media: [], delayMinutes: 0 });
  assert.equal(threadError(["threads"], []), null);
  assert.equal(threadError(["threads"], [part("ok")]), null);
  assert.match(threadError(["threads"], [part("ok"), part("x".repeat(501))]) ?? "", /^Part 3 of the thread/);
  assert.match(threadError(["instagram"], Array.from({ length: 6 }, () => part("hi"))) ?? "", /Instagram takes up to 5 follow-up comments/);
  // YouTube takes no follow-ups: a long part is not its problem.
  assert.equal(threadError(["youtube"], [part("x".repeat(9000))]), null);
  assert.match(threadError(["threads"], Array.from({ length: 26 }, () => part("hi"))) ?? "", /up to 25/);
});

const base = { external_post_id: "https://bsky.app/profile/a/post/1", reply_ref: { id: "at://root", meta: { cid: "rootcid" } } };

test("replyRefFor: part 0 replies to the main post, later parts to the part before (root cid carried)", () => {
  assert.deepEqual(replyRefFor({ ...base, idx: 0, prev_id: null, prev_meta: null }), { parentId: "at://root", rootId: "at://root", parentMeta: { cid: "rootcid" } });
  assert.deepEqual(replyRefFor({ ...base, idx: 2, prev_id: "at://p1", prev_meta: { cid: "c1" } }), {
    parentId: "at://p1",
    rootId: "at://root",
    parentMeta: { cid: "c1", rootCid: "rootcid" },
  });
  assert.equal(replyRefFor({ ...base, idx: 1, prev_id: null, prev_meta: null }), null);
  // Meta targets keep the id itself in external_post_id.
  assert.deepEqual(replyRefFor({ external_post_id: "1789", reply_ref: null, idx: 0, prev_id: null, prev_meta: null }), { parentId: "1789", rootId: "1789", parentMeta: {} });
});

type Part = { id: string; idx: number; status: string; external_id: string | null; meta: Record<string, unknown> | null; text: string };

/** In-memory follow-up table with the claim rule of CLAIM_SQL (one JS turn = atomic, like SKIP LOCKED). */
function chain(platform: string, texts: string[]) {
  const parts: Part[] = texts.map((text, idx) => ({ id: `f${idx}`, idx, status: "pending", external_id: null, meta: null, text }));
  const claim = async (limit: number): Promise<ClaimedFollowup[]> => {
    const out: ClaimedFollowup[] = [];
    for (const f of parts) {
      if (out.length >= limit) break;
      const prev = parts.find((p) => p.idx === f.idx - 1);
      if (f.status !== "pending" || (prev && prev.status !== "published")) continue;
      f.status = "publishing";
      out.push({
        id: f.id, target_id: "t1", idx: f.idx, text: f.text, media: [], platform, post_id: "p1", user_id: "u1", social_account_id: "acc1",
        ...base, net_options: {}, prev_id: prev?.external_id ?? null, prev_meta: prev?.meta ?? null,
      });
    }
    return out;
  };
  const markPublished = async (id: string, externalId: string, meta?: Record<string, unknown>) => {
    const f = parts.find((p) => p.id === id)!;
    assert.equal(f.status, "publishing");
    Object.assign(f, { status: "published", external_id: externalId, meta: meta ?? null });
  };
  const markFailed = async (row: ClaimedFollowup) => {
    for (const f of parts) {
      if (f.id === row.id) f.status = "failed";
      else if (f.idx > row.idx && f.status === "pending") f.status = "skipped";
    }
  };
  return { parts, claim, markPublished, markFailed };
}

const account: NetAccount = { id: "acc1", platform: "bluesky", externalId: "did:plc:a", username: "a", accessToken: "secret-token", refreshToken: "", tokenExpiresAt: null, meta: {}, secret: {} };

test("publishDueFollowups: a 3-part Bluesky chain replies in order, each id stored before the next part", async () => {
  const db = chain("bluesky", ["two", "three", "four"]);
  const seen: PublishInput[] = [];
  const result = await publishDueFollowups(20, {
    ...db,
    loadAccount: async () => account,
    ensureFresh: async (a) => a,
    publish: async (_platform, input) => {
      seen.push(input);
      const n = seen.length;
      return { ok: true, id: `at://p${n}`, meta: { cid: `c${n}` } };
    },
  });
  assert.deepEqual(result, { published: 3, failed: 0, recovered: 0 });
  assert.deepEqual(seen.map((i) => i.text), ["two", "three", "four"]);
  assert.deepEqual(seen.map((i) => i.idempotencyKey), ["t1:0", "t1:1", "t1:2"]);
  assert.deepEqual(seen.map((i) => i.reply?.parentId), ["at://root", "at://p1", "at://p2"]);
  assert.ok(seen.every((i) => i.reply?.rootId === "at://root"));
  assert.equal(seen[2].reply?.parentMeta?.cid, "c2");
  assert.equal(seen[2].reply?.parentMeta?.rootCid, "rootcid");
});

test("publishDueFollowups: a failed part fails only itself, later parts are skipped, the token never leaks", async () => {
  const db = chain("bluesky", ["two", "three", "four"]);
  const errors: string[] = [];
  let calls = 0;
  const result = await publishDueFollowups(20, {
    ...db,
    markFailed: async (row, error) => {
      errors.push(error);
      await db.markFailed(row, error);
    },
    loadAccount: async () => account,
    ensureFresh: async (a) => a,
    publish: async () => {
      calls += 1;
      return calls === 2 ? { ok: false, error: "HTTP 500 secret-token broke" } : { ok: true, id: `at://p${calls}` };
    },
  });
  assert.deepEqual(result, { published: 1, failed: 1, recovered: 0 });
  assert.deepEqual(db.parts.map((p) => p.status), ["published", "failed", "skipped"]);
  assert.equal(calls, 2, "nothing after the failed part is sent");
  assert.ok(!errors[0].includes("secret-token"));
});

test("publishDueFollowups: two overlapping runs send each part exactly once", async () => {
  const db = chain("bluesky", ["a", "b", "c", "d"]);
  const sent: string[] = [];
  const deps = {
    ...db,
    loadAccount: async () => account,
    ensureFresh: async (a: NetAccount) => a,
    publish: async (_p: unknown, input: PublishInput) => {
      sent.push(input.text);
      await new Promise((r) => setTimeout(r, 2));
      return { ok: true as const, id: `id-${input.text}` };
    },
  };
  const [r1, r2] = await Promise.all([publishDueFollowups(20, deps), publishDueFollowups(20, deps)]);
  assert.deepEqual([...sent].sort(), ["a", "b", "c", "d"]);
  assert.equal(r1.published + r2.published, 4);
});

test("publishDueFollowups: a network without a reply adapter fails the part instead of posting a loose post", async () => {
  const db = chain("pinterest", ["two"]);
  const result = await publishDueFollowups(5, { ...db, loadAccount: async () => account, ensureFresh: async (a) => a });
  assert.equal(result.failed, 1);
  assert.equal(db.parts[0].status, "failed");
});

test("sendMetaFollowup: Threads reply container with reply_to_id, then publish; Instagram comments on the root", async () => {
  const calls: { url: string; body: URLSearchParams }[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: new URLSearchParams(String(init?.body ?? "")) });
    return new Response(JSON.stringify({ id: `id${calls.length}` }));
  }) as typeof fetch;
  const meta = { externalId: "th-user", pageId: null, token: "tok-123456", authType: null };
  const res = await sendMetaFollowup("threads", meta, { parentId: "parent1", rootId: "root1" }, "hello", fetchImpl);
  assert.deepEqual(res, { ok: true, id: "id2" });
  assert.match(calls[0].url, /\/th-user\/threads$/);
  assert.equal(calls[0].body.get("reply_to_id"), "parent1");
  assert.equal(calls[0].body.get("media_type"), "TEXT");
  assert.match(calls[1].url, /\/threads_publish$/);
  assert.equal(calls[1].body.get("creation_id"), "id1");

  calls.length = 0;
  const ig = await sendMetaFollowup("instagram", { ...meta, authType: "facebook_login" }, { parentId: "p", rootId: "media9" }, "more", fetchImpl);
  assert.equal(ig.ok, true);
  assert.match(calls[0].url, /graph\.facebook\.com\/v[\d.]+\/media9\/comments$/);
  assert.equal(calls[0].body.get("message"), "more");

  const failing = (async () => new Response(JSON.stringify({ error: { message: "bad tok-123456" } }), { status: 400 })) as unknown as typeof fetch;
  const bad = await sendMetaFollowup("facebook", meta, { parentId: "p", rootId: "1_2" }, "x", failing);
  assert.equal(bad.ok, false);
  assert.ok(!bad.ok && !bad.error.includes("tok-123456"));
});
