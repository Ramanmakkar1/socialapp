import assert from "node:assert/strict";
import { test } from "node:test";
import { movedToLocalDay, weekMonthLabel, withMovedPost, zonedParts, type CalendarPost } from "./calendarUtils.ts";

test("moving a post across a daylight-saving change keeps its local time and lands on the picked day", () => {
  const tz = "America/Toronto"; // EST until 2027-03-14, then EDT
  const nine = movedToLocalDay("2027-03-10T14:00:00Z", "2027-03-20", tz);
  assert.equal(nine, "2027-03-20T13:00:00.000Z");
  assert.deepEqual(zonedParts(nine, tz), { key: "2027-03-20", hour: 9, minute: 0 });
  // 23:30 used to end up on the next day.
  assert.deepEqual(zonedParts(movedToLocalDay("2027-03-11T04:30:00Z", "2027-03-20", tz), tz), { key: "2027-03-20", hour: 23, minute: 30 });
  // And back again, over the autumn change.
  assert.deepEqual(zonedParts(movedToLocalDay("2027-11-01T13:00:00Z", "2027-11-10", tz), tz), { key: "2027-11-10", hour: 9, minute: 0 });
});

test("reschedule picker: a local day maps to the UTC date that keeps the local time", () => {
  // 2026-11-12 03:30 UTC is the evening of Nov 11 in Edmonton.
  const at = "2026-11-12T03:30:00Z";
  const tz = "America/Edmonton";
  assert.equal(zonedParts(at, tz).key, "2026-11-11");
  const moved = movedToLocalDay(at, "2026-11-14", tz);
  assert.equal(moved.slice(0, 10), "2026-11-15");
  const before = zonedParts(at, tz);
  assert.deepEqual(zonedParts(moved, tz), { key: "2026-11-14", hour: before.hour, minute: before.minute });
  // UTC zone (before hydration) is a no-op mapping.
  assert.equal(movedToLocalDay(at, "2026-11-14", "").slice(0, 10), "2026-11-14");
});

test("week header shows both months when the week crosses a month", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  assert.equal(weekMonthLabel(d("2026-11-09"), d("2026-11-15")), "November 2026");
  assert.equal(weekMonthLabel(d("2026-10-26"), d("2026-11-01")), "Oct – Nov 2026");
  assert.equal(weekMonthLabel(d("2026-12-28"), d("2027-01-03")), "Dec 2026 – Jan 2027");
});

test("optimistic move keeps the local time of day and only touches the moved post", () => {
  const tz = "America/Edmonton";
  const at = "2026-11-12T16:30:00.000Z"; // 09:30 local
  const moved = movedToLocalDay(at, "2026-11-14", tz);
  assert.equal(zonedParts(moved, tz).key, "2026-11-14");
  assert.equal(new Date(moved).getUTCHours(), 16);
  assert.equal(new Date(moved).getUTCMinutes(), 30);
  const posts: CalendarPost[] = [
    { id: "a", caption: "", scheduled_at: at, status: "scheduled", platforms: [] },
    { id: "b", caption: "", scheduled_at: at, status: "scheduled", platforms: [] },
  ];
  const next = withMovedPost(posts, "a", moved);
  assert.equal(next[0].scheduled_at, moved);
  assert.equal(next[1], posts[1]);
  assert.equal(posts[0].scheduled_at, at);
});

test("month grid follows the week start: whole weeks, Sunday or Monday first", async () => {
  const { monthGridDays, weekdayNames } = await import("./calendarUtils.ts");
  assert.deepEqual(weekdayNames(0).slice(0, 2), ["Sun", "Mon"]);
  assert.deepEqual(weekdayNames(1), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  // December 2026: the 1st is a Tuesday, the 31st a Thursday.
  const sun = monthGridDays("2026-12", 0);
  assert.equal(sun[0], "2026-11-29");
  assert.equal(sun.at(-1), "2027-01-02");
  assert.equal(sun.length % 7, 0);
  const mon = monthGridDays("2026-12", 1);
  assert.equal(mon[0], "2026-11-30");
  assert.equal(mon.at(-1), "2027-01-03");
  assert.equal(mon.length, 35);
  // February 2027 starts on a Monday: no leading days in a Monday-first grid.
  assert.equal(monthGridDays("2027-02", 1)[0], "2027-02-01");
});
