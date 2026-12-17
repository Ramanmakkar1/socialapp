import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAIN_CAPTION,
  SHARE_COMMENT_MAX,
  SHARE_NAME_MAX,
  SHARE_QUOTE_MAX,
  anchorMatches,
  captionViews,
  cleanCommentBody,
  cleanDisplayName,
  commentExcerpt,
  highlightSegments,
  parseAnchor,
  threadComments,
  validateAnchor,
  type ShareComment,
} from "./shareAnchors.ts";

test("cleanCommentBody trims, normalises line breaks and rejects empty / invisible / oversized text", () => {
  assert.equal(cleanCommentBody("  Looks good\r\n\r\n\r\n\r\nShip it  "), "Looks good\n\nShip it");
  assert.equal(cleanCommentBody(""), null);
  assert.equal(cleanCommentBody("   \n\t "), null);
  assert.equal(cleanCommentBody("\u200B\u200B\uFEFF"), null);
  assert.equal(cleanCommentBody("\u200D\u200C"), null);
  assert.equal(cleanCommentBody(42), null);
  assert.equal(cleanCommentBody(null), null);
  assert.equal(cleanCommentBody("a".repeat(SHARE_COMMENT_MAX))?.length, SHARE_COMMENT_MAX);
  assert.equal(cleanCommentBody("a".repeat(SHARE_COMMENT_MAX + 1)), null);
});

test("cleanCommentBody strips control and bidi-override characters but keeps markup as plain text and emoji joiners", () => {
  assert.equal(cleanCommentBody("ok\u0000\u0007 \u202Egnp.exe"), "ok gnp.exe");
  assert.equal(cleanCommentBody("<script>alert(1)</script>"), "<script>alert(1)</script>");
  assert.equal(cleanCommentBody("👩‍💻 nice"), "👩‍💻 nice");
});

test("cleanDisplayName gives one short line or null", () => {
  assert.equal(cleanDisplayName("  Asha \n  Rao "), "Asha Rao");
  assert.equal(cleanDisplayName(" \u200B "), null);
  assert.equal(cleanDisplayName(undefined), null);
  assert.equal(cleanDisplayName("x".repeat(200))?.length, SHARE_NAME_MAX);
  assert.equal(cleanDisplayName("x".repeat(401)), null);
});

test("parseAnchor accepts a well-formed anchor and rejects everything else", () => {
  assert.equal(parseAnchor(null), null);
  assert.equal(parseAnchor(undefined), null);
  assert.deepEqual(parseAnchor({ target: "main", start: 2, end: 5, quote: "abc", extra: 1 }), { target: "main", start: 2, end: 5, quote: "abc" });
  for (const bad of [
    "main",
    { target: "Main", start: 0, end: 1, quote: "a" },
    { target: "../x", start: 0, end: 1, quote: "a" },
    { target: "main", start: -1, end: 1, quote: "ab" },
    { target: "main", start: 3, end: 3, quote: "" },
    { target: "main", start: 0.5, end: 2, quote: "ab" },
    { target: "main", start: "0", end: 2, quote: "ab" },
    { target: "main", start: 0, end: 2, quote: "abc" },
    { target: "main", start: 0, end: 2, quote: "  " },
    { target: "main", start: 0, end: SHARE_QUOTE_MAX + 1, quote: "a".repeat(SHARE_QUOTE_MAX + 1) },
  ]) {
    assert.equal(parseAnchor(bad), "invalid", JSON.stringify(bad));
  }
});

test("anchorMatches detects a caption edited after the comment", () => {
  const anchor = { target: "main", start: 4, end: 9, quote: "fresh" };
  assert.equal(anchorMatches("Our fresh roast", anchor), true);
  assert.equal(anchorMatches("Our  fresh roast", anchor), false);
  assert.equal(anchorMatches("Our", anchor), false);
  assert.equal(anchorMatches(undefined, anchor), false);
});

test("validateAnchor needs a caption this post has and the quoted text at that place", () => {
  const captions = { main: "Our fresh roast", threads: "Short one" };
  assert.deepEqual(validateAnchor(null, captions), { ok: true, anchor: null });
  assert.deepEqual(validateAnchor({ target: "threads", start: 0, end: 5, quote: "Short" }, captions), { ok: true, anchor: { target: "threads", start: 0, end: 5, quote: "Short" } });
  assert.deepEqual(validateAnchor({ target: "main", start: 0, end: 5, quote: "Short" }, captions), { ok: false, reason: "changed" });
  assert.deepEqual(validateAnchor({ target: "linkedin", start: 0, end: 5, quote: "Short" }, captions), { ok: false, reason: "invalid" });
  assert.deepEqual(validateAnchor({ target: "constructor", start: 0, end: 5, quote: "Short" }, captions), { ok: false, reason: "invalid" });
  assert.deepEqual(validateAnchor({ target: "main" }, captions), { ok: false, reason: "invalid" });
});

test("captionViews: networks with their own caption get their own target, the rest share main", () => {
  const { views, texts } = captionViews("Main text", [
    { platform: "facebook", captionOverride: null },
    { platform: "instagram", captionOverride: null },
    { platform: "instagram", captionOverride: "second account, ignored" },
    { platform: "threads", captionOverride: "Short" },
    { platform: "x", captionOverride: "" },
  ]);
  assert.deepEqual(views, [
    { platform: "facebook", target: MAIN_CAPTION, text: "Main text" },
    { platform: "instagram", target: MAIN_CAPTION, text: "Main text" },
    { platform: "threads", target: "threads", text: "Short" },
    { platform: "x", target: "x", text: "" },
  ]);
  assert.deepEqual(texts, { main: "Main text", threads: "Short", x: "" });
  assert.deepEqual(captionViews("Only a draft", []).texts, { main: "Only a draft" });
});

test("highlightSegments splits around ranges, handles overlap and always rebuilds the text", () => {
  const text = "Hello brave new world";
  const segs = highlightSegments(text, [
    { id: "a", start: 6, end: 15 },
    { id: "b", start: 12, end: 21 },
    { id: "bad", start: 5, end: 99 },
    { id: "empty", start: 3, end: 3 },
  ]);
  assert.equal(segs.map((s) => s.text).join(""), text);
  assert.deepEqual(segs, [
    { text: "Hello ", start: 0, ids: [] },
    { text: "brave ", start: 6, ids: ["a"] },
    { text: "new", start: 12, ids: ["a", "b"] },
    { text: " world", start: 15, ids: ["b"] },
  ]);
  assert.deepEqual(highlightSegments("plain", []), [{ text: "plain", start: 0, ids: [] }]);
  assert.deepEqual(highlightSegments("", []), []);
  assert.deepEqual(highlightSegments("whole", [{ id: "w", start: 0, end: 5 }]), [{ text: "whole", start: 0, ids: ["w"] }]);
});

test("threadComments nests replies one level, oldest first, and drops orphans", () => {
  const c = (id: string, parentId: string | null, createdAt: string): ShareComment => ({ id, parentId, authorName: "A", isTeam: false, body: "b", anchor: null, resolved: false, createdAt });
  const threads = threadComments([c("r2", "t1", "2026-01-03"), c("t2", null, "2026-01-02"), c("t1", null, "2026-01-01"), c("r1", "t1", "2026-01-02"), c("lost", "gone", "2026-01-01")]);
  assert.deepEqual(threads.map((t) => [t.comment.id, t.replies.map((r) => r.id)]), [["t1", ["r1", "r2"]], ["t2", []]]);
});

test("commentExcerpt is one short line", () => {
  assert.equal(commentExcerpt("Hi\n\n there"), "Hi there");
  const long = commentExcerpt("word ".repeat(100));
  assert.ok(long.length <= 140 && long.endsWith("…"));
});
