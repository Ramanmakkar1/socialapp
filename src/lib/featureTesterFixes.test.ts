// Regressions found by clicking through the app (2026-12-26).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { nextQueueSlotForAccounts, withDefaultAccounts } from "./channelPrefs.ts";
import { validateFormInput, type RuleFormInput } from "./dmRuleCreate.ts";
import { getPeriodCounts } from "./stats.ts";
import { todayInZone } from "./todayInZone.ts";

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACC = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});
function useFake(handlers: FakeHandler[]) {
  const fake = createFakePool(handlers);
  restore = installFakePool(fake.pool);
  return fake;
}

const rule = (over: Partial<RuleFormInput>): RuleFormInput => ({
  name: "Guide", keywords: ["link"], matchType: "contains", dmText: "Here you go", linkUrl: "", emailGate: false, followGate: false,
  triggers: ["comment"], socialAccountId: ACC, publicReply: "", mediaIds: [], ...over,
});

test("an Auto-DM for specific posts with none picked is refused, never saved as 'every post'", () => {
  assert.match(validateFormInput(rule({ postScope: "specific" })).join(" "), /Pick at least one post or reel/);
  assert.deepEqual(validateFormInput(rule({ postScope: "specific", mediaIds: ["1"] })), []);
  assert.deepEqual(validateFormInput(rule({ postScope: "any" })), []);
  assert.deepEqual(validateFormInput(rule({ postScope: "specific", triggers: ["dm"] })), [], "posts do not matter without the comment trigger");
});

test("a single channel's own time slots decide the queue, although the composer sends no account", async () => {
  useFake([
    { match: /select distinct on \(n\.platform\)/, reply: () => [{ platform: "mastodon", id: ACC }] },
    {
      match: /from socialapp\.posting_schedules/,
      reply: () => [
        { platform: "mastodon", timezone: "UTC", days: [1, 2, 3, 4, 5], times: ["09:00"], social_account_id: null },
        { platform: "mastodon", timezone: "UTC", days: [5], times: ["18:00"], social_account_id: ACC },
      ],
    },
    { match: /select scheduled_at from socialapp\.scheduled_posts/, reply: () => [] },
  ]);
  const sunday = Date.UTC(2026, 11, 27, 12);
  assert.equal((await nextQueueSlotForAccounts(USER, { mastodon: [] }, sunday))?.toISOString(), "2027-01-01T18:00:00.000Z");
  assert.deepEqual(await withDefaultAccounts(USER, { mastodon: ["x"], bluesky: [] }), { mastodon: ["x"], bluesky: [] });
});

test("today is the visitor's day, not the UTC day", () => {
  const at = new Date("2026-12-27T03:30:00Z");
  assert.equal(todayInZone("America/Vancouver", at), "2026-12-26");
  assert.equal(todayInZone("Asia/Kolkata", at), "2026-12-27");
  assert.equal(todayInZone(null, at), "2026-12-27");
  assert.equal(todayInZone("Not/AZone", at), "2026-12-27");
});

test("Insights counts DMs and leads inside the selected period", async () => {
  const fake = useFake([{ match: /"dmsSent"/, reply: () => [{ dmsSent: 3, leads: 1 }] }]);
  const range = { from: new Date("2026-11-01T00:00:00Z"), to: new Date("2026-12-01T00:00:00Z") };
  assert.deepEqual(await getPeriodCounts(USER, range), { dmsSent: 3, leads: 1 });
  const call = fake.calls.find((c) => /"dmsSent"/.test(c.sql))!;
  assert.deepEqual(call.params, [USER, range.from, range.to]);
  assert.match(call.sql, /sent_at >= \$2 and sent_at < \$3/);
  assert.match(call.sql, /created_at >= \$2 and created_at < \$3/);
});
