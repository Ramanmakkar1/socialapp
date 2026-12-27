import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nextSlot,
  nextSlotForChannel,
  reassignQueueTimes,
  zonedTimeToUtc,
  type ChannelSchedule,
} from "./postingSchedule.ts";

const MON_09 = Date.UTC(2026, 10, 9, 9, 0); // Mon 2026-11-09 09:00 UTC

test("zonedTimeToUtc resolves a US Eastern wall time (EST, UTC-5 in November)", () => {
  assert.equal(zonedTimeToUtc("America/New_York", 2026, 11, 9, 9, 0), Date.UTC(2026, 10, 9, 14, 0));
});

test("zonedTimeToUtc resolves UTC and a positive offset (Sydney AEDT, UTC+11)", () => {
  assert.equal(zonedTimeToUtc("UTC", 2026, 11, 9, 9, 0), MON_09);
  assert.equal(zonedTimeToUtc("Australia/Sydney", 2026, 11, 9, 9, 0), Date.UTC(2026, 10, 8, 22, 0));
});

test("zonedTimeToUtc returns null for an unknown timezone", () => {
  assert.equal(zonedTimeToUtc("Mars/Olympus_Mons", 2026, 11, 9, 9, 0), null);
});

test("nextSlotForChannel picks the next working day when today's slot passed", () => {
  const schedule: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5], times: ["09:00"] };
  const now = Date.UTC(2026, 10, 4, 10, 0); // Wed 2026-11-04 10:00 UTC
  assert.equal(nextSlotForChannel(schedule, now), Date.UTC(2026, 10, 5, 9, 0)); // Thu 09:00
});

test("nextSlotForChannel keeps today when today's slot is still ahead", () => {
  const schedule: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5], times: ["09:00"] };
  const now = Date.UTC(2026, 10, 4, 8, 0); // Wed 08:00 UTC
  assert.equal(nextSlotForChannel(schedule, now), Date.UTC(2026, 10, 4, 9, 0));
});

test("nextSlotForChannel skips weekends", () => {
  const schedule: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5], times: ["09:00"] };
  const now = Date.UTC(2026, 10, 6, 10, 0); // Fri 2026-11-06 10:00 UTC
  assert.equal(nextSlotForChannel(schedule, now), Date.UTC(2026, 10, 9, 9, 0)); // Mon 09:00
});

test("nextSlotForChannel honours the channel timezone (09:00 New York = 14:00 UTC in November)", () => {
  const schedule: ChannelSchedule = { platform: "instagram", timezone: "America/New_York", days: [1, 2, 3, 4, 5], times: ["09:00"] };
  const now = Date.UTC(2026, 10, 9, 12, 0); // Mon 2026-11-09 12:00 UTC = 07:00 New York
  assert.equal(nextSlotForChannel(schedule, now), Date.UTC(2026, 10, 9, 14, 0));
});

test("nextSlotForChannel returns null with no days or no times", () => {
  assert.equal(nextSlotForChannel({ platform: "threads", timezone: "UTC", days: [], times: ["09:00"] }, Date.now()), null);
  assert.equal(nextSlotForChannel({ platform: "threads", timezone: "UTC", days: [1], times: [] }, Date.now()), null);
});

test("nextSlotForChannel skips a slot less than one minute away", () => {
  const schedule: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5, 6, 7], times: ["14:00"] };
  const now = Date.UTC(2026, 10, 9, 13, 59, 30); // 30 s before today's 14:00
  assert.equal(nextSlotForChannel(schedule, now), Date.UTC(2026, 10, 10, 14, 0));
});

test("nextSlot returns the earliest slot across channels", () => {
  const ig: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5, 6, 7], times: ["10:00"] };
  const th: ChannelSchedule = { platform: "threads", timezone: "UTC", days: [1, 2, 3, 4, 5, 6, 7], times: ["08:00"] };
  const now = Date.UTC(2026, 10, 9, 12, 0);
  assert.equal(nextSlot([ig, th], now), Date.UTC(2026, 10, 10, 8, 0));
});

test("nextSlot returns null when no channel has a usable schedule", () => {
  assert.equal(nextSlot([], Date.now()), null);
  assert.equal(nextSlot([{ platform: "facebook", timezone: "UTC", days: [], times: [] }], Date.now()), null);
});

test("reassignQueueTimes keeps every time when the order did not change", () => {
  const t0 = Date.UTC(2026, 10, 9, 9, 0);
  const times = reassignQueueTimes(
    [
      { id: "a", scheduledAt: t0 + 3600_000 },
      { id: "b", scheduledAt: t0 + 7200_000 },
      { id: "c", scheduledAt: t0 + 10800_000 },
    ],
    t0,
  );
  assert.equal(times.get("a"), t0 + 3600_000);
  assert.equal(times.get("b"), t0 + 7200_000);
  assert.equal(times.get("c"), t0 + 10800_000);
});

test("reassignQueueTimes reorders publish times to match the new drag order", () => {
  const t0 = Date.UTC(2026, 10, 9, 9, 0);
  const times = reassignQueueTimes(
    [
      { id: "b", scheduledAt: t0 + 7200_000 }, // dragged to the top
      { id: "a", scheduledAt: t0 + 3600_000 },
      { id: "c", scheduledAt: t0 + 10800_000 },
    ],
    t0,
  );
  assert.equal(times.get("b"), t0 + 3600_000);
  assert.equal(times.get("a"), t0 + 7200_000);
  assert.equal(times.get("c"), t0 + 10800_000);
});

test("reassignQueueTimes: the last post dragged to the top goes out first and nothing leaves the schedule's times", () => {
  const now = Date.UTC(2027, 0, 4);
  const day = 86_400_000;
  const [a, b, c] = [now + day, now + 2 * day, now + 5 * day];
  const times = reassignQueueTimes([{ id: "C", scheduledAt: c }, { id: "A", scheduledAt: a }, { id: "B", scheduledAt: b }], now);
  assert.deepEqual([...times], [["C", a], ["A", b], ["B", c]]);
  // Two posts at the same time get a minute between them, so the new order holds; an undated draft extends the queue.
  const tied = reassignQueueTimes([{ id: "D", scheduledAt: null }, { id: "A", scheduledAt: a }, { id: "B", scheduledAt: a }], now);
  assert.deepEqual([...tied], [["D", a], ["A", a + 60_000], ["B", a + 120_000]]);
});

test("reassignQueueTimes moves a passed time to one minute from now and keeps the others", () => {
  const now = Date.UTC(2026, 10, 9, 9, 30);
  const times = reassignQueueTimes(
    [
      { id: "a", scheduledAt: Date.UTC(2026, 10, 9, 8, 0) },
      { id: "b", scheduledAt: Date.UTC(2026, 10, 9, 11, 0) },
    ],
    now,
  );
  assert.equal(times.get("a"), now + 60_000);
  assert.equal(times.get("b"), Date.UTC(2026, 10, 9, 11, 0));
});

test("reassignQueueTimes gives unscheduled drafts a one-minute cadence", () => {
  const now = Date.UTC(2026, 10, 9, 9, 30);
  const times = reassignQueueTimes([{ id: "a", scheduledAt: null }, { id: "b", scheduledAt: null }], now);
  assert.equal(times.get("a"), now + 60_000);
  assert.equal(times.get("b"), now + 120_000);
});

test("reassignQueueTimes handles an empty queue", () => {
  assert.deepEqual(reassignQueueTimes([], Date.now()), new Map());
});

test("upcomingSlots lists the next slots across channels, earliest first, with each channel's timezone", async () => {
  const { upcomingSlots } = await import("./postingSchedule.ts");
  const ig: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5], times: ["09:00", "17:00"] };
  const fb: ChannelSchedule = { platform: "facebook", timezone: "America/New_York", days: [1], times: ["09:00"] };
  const now = Date.UTC(2026, 10, 9, 8, 0); // Mon 08:00 UTC
  assert.deepEqual(upcomingSlots([ig, fb], now, 3), [
    { ms: Date.UTC(2026, 10, 9, 9, 0), timezone: "UTC" },
    { ms: Date.UTC(2026, 10, 9, 14, 0), timezone: "America/New_York" },
    { ms: Date.UTC(2026, 10, 9, 17, 0), timezone: "UTC" },
  ]);
});

test("upcomingSlots skips slots already taken by scheduled posts and stops when there are none", async () => {
  const { upcomingSlots } = await import("./postingSchedule.ts");
  const ig: ChannelSchedule = { platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5], times: ["09:00"] };
  const now = Date.UTC(2026, 10, 9, 8, 0);
  const taken = [Date.UTC(2026, 10, 9, 9, 0) + 20_000];
  assert.deepEqual(upcomingSlots([ig], now, 2, taken).map((s) => s.ms), [Date.UTC(2026, 10, 10, 9, 0), Date.UTC(2026, 10, 11, 9, 0)]);
  assert.deepEqual(upcomingSlots([{ ...ig, times: [] }], now, 3), []);
});

test("defaultSchedulesToSeed: Mon-Fri 9/12/18 for each connected schedulable channel, in the browser zone", async () => {
  const { defaultSchedulesToSeed, nextSlot } = await import("./postingSchedule.ts");
  const seeded = defaultSchedulesToSeed(["threads", "instagram", "instagram", "youtube"], [], "Asia/Tokyo");
  assert.deepEqual(seeded.map((s) => s.platform), ["instagram", "threads"]);
  for (const s of seeded) {
    assert.equal(s.timezone, "Asia/Tokyo");
    assert.deepEqual(s.days, [1, 2, 3, 4, 5]);
    assert.deepEqual(s.times, ["09:00", "12:00", "18:00"]);
  }
  // Wed 2026-11-11 10:00 Tokyo (UTC+9, no DST) -> next slot is 12:00 the same day = 03:00 UTC.
  assert.equal(new Date(nextSlot(seeded, Date.UTC(2026, 10, 11, 1, 0)) ?? 0).toISOString(), "2026-11-11T03:00:00.000Z");
});

test("defaultSchedulesToSeed: never seeds over an existing schedule; bad zones fall back to UTC", async () => {
  const { defaultSchedulesToSeed, isValidTimeZone } = await import("./postingSchedule.ts");
  assert.deepEqual(defaultSchedulesToSeed(["instagram", "threads"], ["instagram"], "UTC"), []);
  assert.deepEqual(defaultSchedulesToSeed([], [], "UTC"), []);
  assert.equal(defaultSchedulesToSeed(["instagram"], [], "Not/AZone")[0].timezone, "UTC");
  assert.equal(isValidTimeZone("Europe/Paris"), true);
  assert.equal(isValidTimeZone(""), false);
});

test("per-account slots: an account's own schedule wins, others fall back to the platform schedule", async () => {
  const { nextSlotForAccounts, schedulesForAccounts, splitScheduleRows } = await import("./postingSchedule.ts");
  const { platform, accounts } = splitScheduleRows([
    { platform: "instagram", timezone: "UTC", days: [1], times: ["12:00"], social_account_id: null },
    { platform: "instagram", timezone: "UTC", days: [1], times: ["10:00"], social_account_id: "acc-a" },
    { platform: "threads", timezone: "UTC", days: [1], times: ["11:00"] },
  ]);
  assert.equal(platform.length, 2);
  assert.deepEqual(accounts.map((a) => a.accountId), ["acc-a"]);
  const at = (h: number) => Date.UTC(2026, 10, 9, h, 0);
  const now = Date.UTC(2026, 10, 9, 8, 0); // Mon 08:00 UTC
  // Account A has its own 10:00 slot.
  assert.equal(nextSlotForAccounts({ instagram: ["acc-a"] }, platform, accounts, now), at(10));
  // Account B has none: the Instagram schedule (12:00).
  assert.equal(nextSlotForAccounts({ instagram: ["acc-b"] }, platform, accounts, now), at(12));
  // No account picked = the default account = the platform schedule.
  assert.equal(nextSlotForAccounts({ instagram: [] }, platform, accounts, now), at(12));
  // Several networks: the earliest of them.
  assert.equal(nextSlotForAccounts({ instagram: ["acc-b"], threads: [] }, platform, accounts, now), at(11));
  // A platform schedule shared by two accounts counts once; no schedule at all = null.
  assert.equal(schedulesForAccounts({ instagram: ["acc-b", "acc-c"] }, platform, accounts).length, 1);
  assert.equal(nextSlotForAccounts({ x: ["acc-x"] }, platform, accounts, now), null);
  // An account's slots on another platform do not leak (Facebook Page through the same Instagram login).
  assert.equal(nextSlotForAccounts({ facebook: ["acc-a"] }, platform, accounts, now), null);
});
