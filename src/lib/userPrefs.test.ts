import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { DEFAULT_PREFS, loadUserPrefs, normalizeWeekStart, parseTimezoneInput, saveUserPrefs } from "./userPrefs.ts";

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

test("parseTimezoneInput: empty / browser = follow the browser; valid IANA kept; unknown refused", () => {
  assert.deepEqual(parseTimezoneInput(""), { ok: true, timezone: null });
  assert.deepEqual(parseTimezoneInput("browser"), { ok: true, timezone: null });
  assert.deepEqual(parseTimezoneInput(" Asia/Kolkata "), { ok: true, timezone: "Asia/Kolkata" });
  assert.equal(parseTimezoneInput("Mars/Base").ok, false);
});

test("normalizeWeekStart: 1 = Monday, everything else Sunday (the default)", () => {
  assert.equal(normalizeWeekStart("1"), 1);
  assert.equal(normalizeWeekStart(1), 1);
  assert.equal(normalizeWeekStart("0"), 0);
  assert.equal(normalizeWeekStart("7"), 0);
  assert.equal(normalizeWeekStart(null), 0);
});

test("loadUserPrefs: saved values; defaults when the columns are missing or the zone went bad", async () => {
  let reply: () => unknown[] = () => [{ timezone: "Europe/Berlin", week_start: 1 }];
  const { pool, calls } = createFakePool([
    { match: /select timezone, week_start from socialapp\.users/, reply: () => reply() },
    { match: /update socialapp\.users set timezone/, reply: () => [] },
  ]);
  restore = installFakePool(pool);
  assert.deepEqual(await loadUserPrefs("u1"), { timezone: "Europe/Berlin", weekStart: 1 });
  reply = () => [{ timezone: "Nowhere/Land", week_start: 0 }];
  assert.deepEqual(await loadUserPrefs("u1"), { timezone: null, weekStart: 0 });
  reply = () => {
    throw new Error('column "timezone" does not exist');
  };
  assert.deepEqual(await loadUserPrefs("u1"), DEFAULT_PREFS);
  await saveUserPrefs("u1", { timezone: "Asia/Tokyo", weekStart: 1 });
  assert.deepEqual(calls.at(-1)!.params, ["u1", "Asia/Tokyo", 1]);
});
