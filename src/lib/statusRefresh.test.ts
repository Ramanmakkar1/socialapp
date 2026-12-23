import assert from "node:assert/strict";
import { test } from "node:test";
import { nextStatusRefresh } from "./statusRefresh.ts";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

test("nextStatusRefresh waits for the next due post, then looks every 20 seconds", () => {
  assert.equal(nextStatusRefresh([], NOW), null);
  assert.equal(nextStatusRefresh([NOW + 2 * MIN, NOW + 10 * MIN], NOW), 2 * MIN + 30_000);
  assert.equal(nextStatusRefresh([NOW], NOW), 30_000);
  assert.equal(nextStatusRefresh([NOW - 5 * MIN], NOW), 20_000);
});

test("nextStatusRefresh gives up on old posts and ignores far-away and dateless ones", () => {
  assert.equal(nextStatusRefresh([NOW - 16 * MIN, NOW + 7 * 60 * MIN, NaN], NOW), null);
});
