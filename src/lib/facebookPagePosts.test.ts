import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { changeFacebookPagePost, FacebookPageError, listFacebookPagePosts } from "./facebookPagePosts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function stub(...answers: { status?: number; body: unknown }[]) {
  const calls: { url: string; method: string }[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? "GET" });
    const a = answers.shift()!;
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as typeof fetch;
  return calls;
}

test("lists only the Page's own posts and never returns Graph paging URLs or tokens", async () => {
  stub({ body: {
    data: [
      { id: "10_1", message: "Hi", created_time: "2026-12-22T00:00:00+0000", permalink_url: "https://evil.example/x" },
      { id: "99_2", message: "Other Page", created_time: "2026-12-22T00:00:00+0000" },
    ],
    paging: { next: "https://graph.facebook.com/?access_token=SECRET", cursors: { after: "CUR" } },
  } });
  const feed = await listFacebookPagePosts("10", "SECRET", false);
  assert.deepEqual(feed.posts.map((p) => p.id), ["10_1"]);
  assert.equal(feed.posts[0].permalink, "https://www.facebook.com/10_1");
  assert.equal(feed.next, "CUR");
  assert.ok(!JSON.stringify(feed).includes("SECRET"));
});

test("an optional permission that was revoked still shows the posts, without counts", async () => {
  const calls = stub({ status: 403, body: { error: { code: 200 } } }, { body: { data: [] } });
  const feed = await listFacebookPagePosts("10", "t", true);
  assert.equal(calls.length, 2);
  assert.equal(feed.limited, true);
});

test("a post of another Page, or one another author wrote, is never changed", async () => {
  const none = stub();
  await assert.rejects(changeFacebookPagePost("10", "t", "99_1", { kind: "delete" }), FacebookPageError);
  assert.equal(none.length, 0);
  const calls = stub({ body: { id: "10_1", from: { id: "77" } } });
  await assert.rejects(changeFacebookPagePost("10", "t", "10_1", { kind: "delete" }), /verify the Page/);
  assert.deepEqual(calls.map((c) => c.method), ["GET"]);
});

test("delete and edit run after the owner check and need Facebook's confirmation", async () => {
  const calls = stub({ body: { id: "10_1", from: { id: "10" } } }, { body: { success: true } });
  await changeFacebookPagePost("10", "t", "10_1", { kind: "delete" });
  assert.deepEqual(calls.map((c) => c.method), ["GET", "DELETE"]);
  stub({ body: { id: "10_1", from: { id: "10" } } }, { body: { success: false } });
  await assert.rejects(changeFacebookPagePost("10", "t", "10_1", { kind: "edit", message: "New" }), /did not confirm/);
  await assert.rejects(changeFacebookPagePost("10", "t", "10_1", { kind: "edit", message: "  " }), /Enter a Facebook message/);
});
