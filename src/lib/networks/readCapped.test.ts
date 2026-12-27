import assert from "node:assert/strict";
import { test } from "node:test";
import { publishDueFollowups, type ClaimedFollowup } from "../postChain.ts";
import { downloadMedia, readCapped, type NetAccount, type PublishInput } from "./common.ts";

/** A body without Content-Length that never ends on its own. */
function endless(onPull: () => void): Response {
  return new Response(new ReadableStream({ pull(c) { onPull(); c.enqueue(new Uint8Array(1000)); } }));
}

test("readCapped stops at the cap instead of holding an endless body", async () => {
  let pulls = 0;
  assert.equal(await readCapped(endless(() => { pulls += 1; }), 5_000), null);
  assert.ok(pulls < 20, `read ${pulls} chunks`);
  assert.equal((await readCapped(endless(() => undefined), 5_000, { truncate: true }))?.length, 5_000);
  assert.equal((await readCapped(new Response("hello"), 5))?.toString(), "hello");
});

test("readCapped gives up on a body that stalls", async () => {
  await assert.rejects(readCapped(new Response(new ReadableStream({})), 100, { idleMs: 20 }), /stopped sending/);
});

test("downloadMedia refuses an oversized body that declares no length", async () => {
  const out = await downloadMedia("https://cdn.test/a.png", (async () => endless(() => undefined)) as typeof fetch, 5_000);
  assert.deepEqual(out, { ok: false, error: "The media file is too large for this network." });
});

test("thread parts hand adapters no fetch of their own, so user-supplied hosts keep safeFetch", async () => {
  const row = { id: "f0", target_id: "t", post_id: "p", user_id: "u", platform: "mastodon", idx: 0, text: "part", media: [], net_options: {}, social_account_id: "a", external_post_id: "1", reply_ref: null, prev_id: null, prev_meta: null } as unknown as ClaimedFollowup;
  let left = [row];
  const seen: PublishInput[] = [];
  const out = await publishDueFollowups(5, {
    claim: async () => { const r = left; left = []; return r; },
    markPublished: async () => undefined,
    markFailed: async (_r, e) => assert.fail(e),
    loadAccount: async () => ({ id: "a", platform: "mastodon", accessToken: "tok", meta: {}, secret: {} }) as unknown as NetAccount,
    ensureFresh: async (a) => a,
    shorten: async (_u, _p, _n, text) => text,
    publish: async (_p, input) => { seen.push(input); return { ok: true, id: "2" }; },
  });
  assert.equal(out.published, 1);
  assert.equal("fetchImpl" in seen[0]!, false);
});
