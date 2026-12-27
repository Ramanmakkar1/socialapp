import { test } from "node:test";
import assert from "node:assert/strict";
import { tileChange } from "./homeChange.ts";

test("dashboard tiles: tiny numbers never show a scary percentage", () => {
  assert.deepEqual(tileChange(0, 1), { badge: null, tone: "flat", foot: "1 in the 7 days before" });
  assert.deepEqual(tileChange(0, 0), { badge: null, tone: "flat", foot: "0 in the 7 days before" });
  assert.deepEqual(tileChange(3, 0), { badge: "↑ new", tone: "up", foot: "0 in the 7 days before" });
});

test("dashboard tiles: real changes, capped at +999%, and nothing when a number is unknown", () => {
  assert.deepEqual(tileChange(15, 10), { badge: "+50%", tone: "up", foot: "10 in the 7 days before" });
  assert.deepEqual(tileChange(5, 10), { badge: "-50%", tone: "down", foot: "10 in the 7 days before" });
  assert.deepEqual(tileChange(10, 10), { badge: "0%", tone: "flat", foot: "10 in the 7 days before" });
  assert.equal(tileChange(5000, 5).badge, "+999+%");
  assert.deepEqual(tileChange(null, 4), { badge: null, tone: "flat", foot: null });
  assert.deepEqual(tileChange(4, null), { badge: null, tone: "flat", foot: null });
});
