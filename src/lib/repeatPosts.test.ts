import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { describeRepeatRule, nextOccurrenceAt, parseRepeatRule, repeatRuleError } from "./repeatPosts.ts";
import { scheduleNextOccurrence } from "./repeatPostsDb.ts";

test("parseRepeatRule: accepts day/week/month with interval, until and count; rejects junk", () => {
  assert.deepEqual(parseRepeatRule({ every: "week" }), { every: "week", interval: 1, until: null, count: null });
  assert.deepEqual(parseRepeatRule({ every: "day", interval: "3", until: "2027-01-31", count: 10 }), { every: "day", interval: 3, until: "2027-01-31", count: 10 });
  assert.equal(parseRepeatRule({ every: "year" }), null);
  assert.equal(parseRepeatRule({ every: "day", interval: 0 }), null);
  assert.equal(parseRepeatRule({ every: "day", interval: 13 }), null);
  assert.equal(parseRepeatRule(null), null);
  assert.equal(parseRepeatRule({ every: "day", until: "31/01/2027", count: 1 })?.until, null);
  assert.equal(parseRepeatRule({ every: "day", count: 1 })?.count, null, "a count below 2 is no limit");
  assert.equal(parseRepeatRule({ every: "day", count: 9999 })?.count, 365);
  assert.equal(describeRepeatRule(parseRepeatRule({ every: "week", interval: 2, count: 4 })), "Repeats every 2 weeks, 4 times");
});

const rule = (r: object) => parseRepeatRule(r)!;

test("nextOccurrenceAt: days, weeks and months in UTC; months clamp to the last day", () => {
  const at = new Date("2027-01-31T09:00:00Z");
  assert.equal(nextOccurrenceAt(rule({ every: "day" }), at)?.toISOString(), "2027-02-01T09:00:00.000Z");
  assert.equal(nextOccurrenceAt(rule({ every: "week", interval: 2 }), at)?.toISOString(), "2027-02-14T09:00:00.000Z");
  assert.equal(nextOccurrenceAt(rule({ every: "month" }), at)?.toISOString(), "2027-02-28T09:00:00.000Z");
  // The series keeps its first day: Feb 28 -> Mar 31 when it started on the 31st.
  assert.equal(nextOccurrenceAt(rule({ every: "month" }), new Date("2027-02-28T09:00:00Z"), { anchorDay: 31 })?.toISOString(), "2027-03-31T09:00:00.000Z");
  assert.equal(nextOccurrenceAt(rule({ every: "month", interval: 12 }), at)?.toISOString(), "2028-01-31T09:00:00.000Z");
});

test("nextOccurrenceAt: keeps the wall-clock time across daylight saving in the owner's zone", () => {
  // New York switches to EDT on 2027-03-14: 9:00 EST = 14:00Z, 9:00 EDT = 13:00Z.
  const next = nextOccurrenceAt(rule({ every: "day" }), new Date("2027-03-13T14:00:00Z"), { timeZone: "America/New_York" });
  assert.equal(next?.toISOString(), "2027-03-14T13:00:00.000Z");
  // Unknown zone falls back to UTC instead of throwing.
  assert.equal(nextOccurrenceAt(rule({ every: "day" }), new Date("2027-03-13T14:00:00Z"), { timeZone: "Mars/Base" })?.toISOString(), "2027-03-14T14:00:00.000Z");
});

test("nextOccurrenceAt: count and until end the series; a late publish never schedules into the past", () => {
  const at = new Date("2027-05-01T09:00:00Z");
  assert.equal(nextOccurrenceAt(rule({ every: "day", count: 3 }), at, { done: 3 }), null);
  assert.ok(nextOccurrenceAt(rule({ every: "day", count: 3 }), at, { done: 2 }));
  assert.equal(nextOccurrenceAt(rule({ every: "week", until: "2027-05-07" }), at), null);
  assert.equal(nextOccurrenceAt(rule({ every: "week", until: "2027-05-08" }), at)?.toISOString(), "2027-05-08T09:00:00.000Z");
  const late = nextOccurrenceAt(rule({ every: "day" }), at, { notBefore: new Date("2027-05-04T10:00:00Z") });
  assert.equal(late?.toISOString(), "2027-05-05T09:00:00.000Z");
  assert.equal(repeatRuleError(rule({ every: "day", until: "2027-04-30" }), at), "The repeat end date is before the first post.");
  assert.equal(repeatRuleError(rule({ every: "day" }), null), "Pick a time for the first post of the repeat.");
});

test("scheduleNextOccurrence: inserts the next occurrence once, even when called twice (on conflict do nothing)", async () => {
  const first = new Date(Date.now() - 60_000);
  const occurrences = new Set<string>();
  let targetsCopied = 0;
  let followupsCopied = 0;
  let spawned = false;
  const { pool } = createFakePool([
    {
      match: /select p\.user_id, p\.scheduled_at, p\.repeat_rule/,
      reply: () => [{ user_id: "u1", scheduled_at: first, repeat_rule: { every: "day" }, root_id: "root", timezone: null }],
    },
    { match: /select count\(\*\)::int as done/, reply: () => [{ done: 1, first_at: first }] },
    { match: /from socialapp\.subscriptions|plan/i, reply: () => [] },
    { match: /select count\(\*\)::int as n from socialapp\.scheduled_posts/, reply: () => [{ n: 0 }] },
    {
      match: /set repeat_spawned_at=now\(\)/,
      reply: () => {
        if (spawned) return [];
        spawned = true;
        return [{ id: "p1" }];
      },
    },
    {
      match: /insert into socialapp\.scheduled_posts/,
      reply: (params) => {
        assert.equal(params[2], "root", "the copy points at the series' first post");
        const key = `${params[2]}|${(params[1] as Date).toISOString()}`;
        if (occurrences.has(key)) return [];
        occurrences.add(key);
        return [{ id: "next1" }];
      },
    },
    {
      match: /insert into socialapp\.post_targets/,
      reply: () => {
        targetsCopied += 1;
        return [{ old_id: "t-old", new_id: "t-new" }];
      },
    },
    {
      match: /insert into socialapp\.post_target_followups/,
      reply: (params) => {
        assert.deepEqual(params, ["t-old", "t-new"]);
        followupsCopied += 1;
        return [];
      },
    },
  ]);
  const restore = installFakePool(pool);
  try {
    const a = await scheduleNextOccurrence("p1");
    const b = await scheduleNextOccurrence("p1");
    assert.deepEqual(a, { created: "next1" });
    assert.deepEqual(b, { created: null, reason: "exists" });
    assert.equal(occurrences.size, 1);
    assert.equal(targetsCopied, 1);
    assert.equal(followupsCopied, 1);
  } finally {
    restore();
  }
});

test("a repeat keeps its wall-clock time across daylight saving in the saved browser zone", () => {
  const r = rule({ every: "day", timeZone: "America/New_York" });
  assert.equal(r.timeZone, "America/New_York");
  assert.equal(rule({ every: "day", timeZone: "Not/AZone" }).timeZone, undefined);
  // 9:00 EST on 13 March 2027 -> 9:00 EDT the next day.
  assert.equal(nextOccurrenceAt(r, new Date("2027-03-13T14:00:00Z"), { timeZone: r.timeZone })?.toISOString(), "2027-03-14T13:00:00.000Z");
});
