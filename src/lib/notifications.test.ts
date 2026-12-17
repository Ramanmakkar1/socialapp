import test from "node:test";
import assert from "node:assert/strict";
import { cleanHref, clip, networkName, postResultNotification, timeAgo, toneOf } from "./notifications";

test("cleanHref keeps dashboard paths only", () => {
  assert.equal(cleanHref("/app/publish?view=list"), "/app/publish?view=list");
  assert.equal(cleanHref("/app"), "/app");
  assert.equal(cleanHref(" /app/inbox#x "), "/app/inbox#x");
  for (const bad of ["https://evil.test/app", "//evil.test/app", "/apple", "/admin", "/app/..//evil", "/app\\evil", "javascript:alert(1)", "", null, undefined]) {
    assert.equal(cleanHref(bad as string | null), null, String(bad));
  }
  assert.equal(cleanHref(`/app/${"a".repeat(600)}`), null);
});

test("clip collapses whitespace and cuts with an ellipsis", () => {
  assert.equal(clip("  hello \n  world  ", 50), "hello world");
  assert.equal(clip("abcdefghij", 5), "abcd…");
  assert.equal(clip(null, 5), "");
  assert.equal(clip("abcde", 5), "abcde");
});

test("networkName uses the platform label, else a readable id", () => {
  assert.equal(networkName("instagram"), "Instagram");
  assert.equal(networkName("some_new-network"), "Some New Network");
});

test("toneOf maps kinds to a tone", () => {
  assert.equal(toneOf("post_published"), "success");
  assert.equal(toneOf("post_failed"), "danger");
  assert.equal(toneOf("channel_reconnect"), "danger");
  assert.equal(toneOf("approval_requested"), "info");
  assert.equal(toneOf("anything-else"), "info");
});

const facts = { target_id: "t1", post_id: "p1", platform: "instagram", caption: "Launch day!\nCome by.", account_username: "@trail", error: null };

test("published post: success entry with the caption, deduped per target", () => {
  const n = postResultNotification(facts, "post.published");
  assert.equal(n.kind, "post_published");
  assert.equal(n.title, "Your post went live on Instagram (@trail)");
  assert.equal(n.body, "Launch day! Come by.");
  assert.equal(n.dedupeKey, "post:t1:published");
  assert.equal(cleanHref(n.href), n.href);
});

test("failed post: shows the error and links to the post", () => {
  const n = postResultNotification({ ...facts, account_username: null, error: "Instagram rejected the image: aspect ratio" }, "post.failed");
  assert.equal(n.kind, "post_failed");
  assert.equal(n.title, "A post failed on Instagram");
  assert.equal(n.body, "Instagram rejected the image: aspect ratio");
  assert.equal(n.href, "/app/publish?draft=p1");
  assert.equal(n.dedupeKey, "post:t1:failed");
  assert.equal(postResultNotification({ ...facts, error: null }, "post.failed").body, "Launch day! Come by.");
});

test("timeAgo", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  assert.equal(timeAgo("2026-12-17T11:59:30Z", now), "just now");
  assert.equal(timeAgo("2026-12-17T11:55:00Z", now), "5 min ago");
  assert.equal(timeAgo("2026-12-17T09:00:00Z", now), "3 h ago");
  assert.equal(timeAgo("2026-12-15T12:00:00Z", now), "2 d ago");
  assert.equal(timeAgo("2026-12-01T12:00:00Z", now), "Dec 1");
  assert.equal(timeAgo("2026-12-18T12:00:00Z", now), "just now");
  assert.equal(timeAgo("nope", now), "");
});
