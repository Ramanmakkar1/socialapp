import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHomeCharts, lastDays, ringParts } from "./homeChartsShared.ts";

test("lastDays crosses months and ends today", () => {
  assert.deepEqual(lastDays("2027-01-02", 4), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
});

test("buildHomeCharts counts published and failed per day, and only published per network", () => {
  const c = buildHomeCharts("2026-12-28", [
    { day: "2026-12-28", platform: "twitch", status: "published", count: 1 },
    { day: "2026-12-28", platform: "tiktok", status: "failed", count: 2 },
    { day: "2026-12-26", platform: "tumblr", status: "published", count: 2 },
    { day: "2026-01-01", platform: "x", status: "published", count: 9 },
  ], [{ day: "2026-12-27", kind: "click", count: 3 }, { day: "2026-12-27", kind: "dm", count: 1 }]);
  assert.equal(c.bars.length, 30);
  assert.deepEqual(c.bars.at(-1), { day: "2026-12-28", published: 1, failed: 2 });
  assert.deepEqual(c.networks, [{ platform: "tumblr", count: 2 }, { platform: "twitch", count: 1 }]);
  assert.equal(c.lines.posts.length, 14);
  assert.deepEqual(c.lines.posts.slice(-3), [2, 0, 1]);
  assert.deepEqual(c.lines.clicks.slice(-2), [3, 0]);
  assert.equal(c.lines.leads.every((v) => v === 0), true);
});

test("ringParts: five networks by name, the rest as Other, shares add up to one", () => {
  const parts = ringParts(["a", "b", "c", "d", "e", "f", "g"].map((platform, i) => ({ platform, count: 7 - i })));
  assert.equal(parts.length, 6);
  assert.equal(parts[5].platform, null);
  assert.equal(parts[5].count, 3);
  assert.ok(Math.abs(parts.reduce((s, p) => s + p.share, 0) - 1) < 1e-9);
  assert.ok(Math.abs(parts[5].start + parts[5].share - 1) < 1e-9);
  assert.deepEqual(ringParts([]), []);
});
