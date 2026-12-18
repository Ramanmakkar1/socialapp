import assert from "node:assert/strict";
import { test } from "node:test";
import { parseThread, threadDelayLabel, threadPartLimit, threadPartsError } from "./threadParts.ts";

test("threadPartLimit: the tightest selected network sets the per-part counter", () => {
  assert.deepEqual(threadPartLimit(["threads", "bluesky", "mastodon"]), { max: 300, platform: "bluesky" });
  assert.deepEqual(threadPartLimit(["mastodon"], { mastodon: 5000 }), { max: 5000, platform: "mastodon" });
  assert.equal(threadPartLimit([]), null);
});

test("threadPartsError: per-network part count and length, with the part number the user sees", () => {
  const parts = parseThread([{ text: "two" }, { text: "x".repeat(301) }]);
  assert.equal(threadPartsError([], parts), null, "no thread network selected: nothing to check");
  assert.match(threadPartsError(["bluesky"], parts) ?? "", /^Part 3 of the thread: 1 characters over the Bluesky limit of 300/);
  assert.equal(threadPartsError(["mastodon"], parts), null);
  const six = parseThread(Array.from({ length: 6 }, (_, i) => `c${i}`));
  assert.match(threadPartsError(["instagram"], six) ?? "", /Instagram takes up to 5 follow-up comments/);
  assert.equal(threadPartsError(["bluesky"], six), null);
});

test("threadDelayLabel: known choices and custom delays from the API", () => {
  assert.equal(threadDelayLabel(0), "Right away");
  assert.equal(threadDelayLabel(60), "1 hour later");
  assert.equal(threadDelayLabel(120), "2 hours later");
  assert.equal(threadDelayLabel(2880), "2 days later");
  assert.equal(threadDelayLabel(7), "7 minutes later");
});
