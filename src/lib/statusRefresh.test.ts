import assert from "node:assert/strict";
import { test } from "node:test";
import { finishedNotice, nextStatusRefresh, shownStatus } from "./statusRefresh.ts";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

test("nextStatusRefresh waits for the next due post, then looks every 10 seconds, later every 20", () => {
  assert.equal(nextStatusRefresh([], NOW), null);
  assert.equal(nextStatusRefresh([NOW + 2 * MIN, NOW + 10 * MIN], NOW), 2 * MIN + 5_000);
  assert.equal(nextStatusRefresh([NOW], NOW), 5_000);
  assert.equal(nextStatusRefresh([NOW - 5_000], NOW), 10_000);
  assert.equal(nextStatusRefresh([NOW - 6 * MIN], NOW), 20_000);
});

test("nextStatusRefresh gives up on old posts and ignores far-away and dateless ones", () => {
  assert.equal(nextStatusRefresh([NOW - 16 * MIN, NOW + 7 * 60 * MIN, NaN], NOW), null);
});

test("a due post shows as Publishing at once; future, retrying, long overdue and other posts keep their status", () => {
  const at = (ms: number) => new Date(NOW + ms).toISOString();
  assert.equal(shownStatus("scheduled", at(0), false, NOW), "publishing");
  assert.equal(shownStatus("scheduled", at(-MIN), false, NOW), "publishing");
  assert.equal(shownStatus("scheduled", at(MIN), false, NOW), "scheduled");
  assert.equal(shownStatus("scheduled", at(-MIN), true, NOW), "scheduled");
  assert.equal(shownStatus("scheduled", at(-20 * MIN), false, NOW), "scheduled");
  assert.equal(shownStatus("draft", at(-MIN), false, NOW), "draft");
  assert.equal(shownStatus("scheduled", null, false, NOW), "scheduled");
});

test("finishedNotice speaks only about posts that were being waited for", () => {
  const done = [{ id: "a", status: "published", where: "TikTok" }, { id: "b", status: "failed", where: "X" }, { id: "old", status: "published", where: "Threads" }];
  assert.deepEqual(finishedNotice(["a"], [], done), { ok: true, text: "Published to TikTok." });
  assert.equal(finishedNotice(["a", "b"], [], done)?.ok, false);
  assert.equal(finishedNotice(["a"], ["a"], done), null);
  assert.equal(finishedNotice(["deleted"], [], done), null);
  assert.equal(finishedNotice([], ["c"], done), null);
});
