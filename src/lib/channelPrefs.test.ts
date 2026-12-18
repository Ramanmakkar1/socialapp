import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import {
  assignCustomer,
  cleanName,
  cleanSlots,
  createCustomer,
  parseChannelId,
  postIdsForCustomer,
  renameChannel,
  saveAccountSchedule,
  setChannelDisabled,
} from "./channelPrefs.ts";

const OWNER = "11111111-1111-1111-1111-111111111111";
const ACC = "22222222-2222-2222-2222-222222222222";
const YT = "33333333-3333-3333-3333-333333333333";
const CUST = "44444444-4444-4444-4444-444444444444";

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});
function fake(handlers: FakeHandler[]) {
  const { pool, calls } = createFakePool(handlers);
  restore = installFakePool(pool);
  return calls;
}

test("parseChannelId: social uuid, yt- uuid, rejects anything else", () => {
  assert.deepEqual(parseChannelId(ACC), { table: "social_accounts", id: ACC });
  assert.deepEqual(parseChannelId(`yt-${YT}`), { table: "youtube_channels", id: YT });
  assert.equal(parseChannelId("yt-nope"), null);
  assert.equal(parseChannelId("1; drop table"), null);
  assert.equal(parseChannelId(42), null);
});

test("cleanName: trims, collapses spaces, empty = reset, rejects long or control characters", () => {
  assert.deepEqual(cleanName("  Client   A  "), { ok: true, name: "Client A" });
  assert.deepEqual(cleanName("   "), { ok: true, name: null });
  assert.equal(cleanName("x".repeat(81)).ok, false);
  assert.equal(cleanName("bad\u0007name").ok, false);
});

test("cleanSlots: valid days and HH:MM times only, deduped and sorted", () => {
  assert.deepEqual(cleanSlots(["3", "1", "1", "9", "x"], ["18:00", "09:00", "09:00", "24:00", "9:00", "07:5"]), { days: [1, 3], times: ["09:00", "18:00"] });
});

test("renameChannel / setChannelDisabled are scoped to the workspace owner and pick the right table", async () => {
  const calls = fake([
    { match: /update socialapp\.social_accounts set display_name/, reply: (p) => (p[0] === OWNER && p[1] === ACC ? [{ id: ACC }] : []) },
    { match: /update socialapp\.youtube_channels set disabled_at=coalesce/, reply: (p) => (p[0] === OWNER && p[1] === YT ? [{ id: YT }] : []) },
    { match: /update socialapp\.social_accounts set disabled_at=null/, reply: () => [] },
  ]);
  assert.deepEqual(await renameChannel(OWNER, ACC, " Brand HQ "), { ok: true });
  assert.deepEqual(calls[0].params, [OWNER, ACC, "Brand HQ"]);
  // Another workspace's account matches no row.
  assert.deepEqual(await renameChannel("99999999-9999-9999-9999-999999999999", ACC, "x"), { ok: false, error: "Unknown channel." });
  assert.deepEqual(await setChannelDisabled(OWNER, `yt-${YT}`, true), { ok: true });
  assert.deepEqual(await setChannelDisabled(OWNER, ACC, false), { ok: false, error: "Unknown channel." });
  assert.deepEqual(await renameChannel(OWNER, "not-an-id", "x"), { ok: false, error: "Unknown channel." });
});

test("assignCustomer: the customer must belong to the workspace; null removes it; YouTube cannot be moved", async () => {
  const calls = fake([
    { match: /select id from socialapp\.customers where user_id=\$1 and id=\$2/, reply: (p) => (p[1] === CUST ? [{ id: CUST }] : []) },
    { match: /update socialapp\.social_accounts set customer_id/, reply: () => [{ id: ACC }] },
  ]);
  assert.deepEqual(await assignCustomer(OWNER, ACC, CUST), { ok: true });
  assert.deepEqual(await assignCustomer(OWNER, ACC, "55555555-5555-5555-5555-555555555555"), { ok: false, error: "Unknown customer." });
  assert.deepEqual(await assignCustomer(OWNER, ACC, null), { ok: true });
  assert.equal((await assignCustomer(OWNER, `yt-${YT}`, CUST)).ok, false);
  const updates = calls.filter((c) => c.sql.startsWith("update"));
  assert.deepEqual(updates.map((c) => c.params), [[OWNER, ACC, CUST], [OWNER, ACC, null]]);
});

test("createCustomer reuses an existing name (case-insensitive) and validates the name", async () => {
  fake([
    { match: /select id::text, name from socialapp\.customers where user_id=\$1 and lower\(name\)/, reply: (p) => (String(p[1]).toLowerCase() === "acme" ? [{ id: CUST, name: "Acme" }] : []) },
    { match: /select count\(\*\)/, reply: () => [{ n: 0 }] },
    { match: /insert into socialapp\.customers/, reply: (p) => [{ id: "66666666-6666-6666-6666-666666666666", name: p[1] }] },
  ]);
  assert.deepEqual(await createCustomer(OWNER, "ACME"), { ok: true, customer: { id: CUST, name: "Acme" } });
  assert.deepEqual(await createCustomer(OWNER, " Beta  Co "), { ok: true, customer: { id: "66666666-6666-6666-6666-666666666666", name: "Beta Co" } });
  assert.equal((await createCustomer(OWNER, "")).ok, false);
});

test("saveAccountSchedule: own account and platform only; empty clears; half a schedule is refused", async () => {
  const calls = fake([
    {
      match: /select platform, auth_type, page_id from socialapp\.social_accounts/,
      reply: (p) => (p[0] === OWNER && p[1] === ACC ? [{ platform: "instagram", auth_type: "facebook_login", page_id: "p1" }] : []),
    },
    { match: /insert into socialapp\.posting_schedules/, reply: () => [] },
    { match: /delete from socialapp\.posting_schedules/, reply: () => [] },
  ]);
  const ok = await saveAccountSchedule(OWNER, ACC, { platform: "instagram", timezone: "Asia/Kolkata", days: ["1", "3"], times: ["09:30"] });
  assert.deepEqual(ok, { ok: true });
  const insert = calls.find((c) => c.sql.startsWith("insert"))!;
  assert.match(insert.sql, /on conflict \(social_account_id, platform\) where social_account_id is not null/);
  assert.deepEqual(insert.params, [OWNER, "instagram", ACC, "Asia/Kolkata", [1, 3], ["09:30"]]);
  // The Facebook Page held by this Instagram login has its own slots too.
  assert.deepEqual(await saveAccountSchedule(OWNER, ACC, { platform: "facebook", timezone: "UTC", days: [1], times: ["10:00"] }), { ok: true });
  assert.deepEqual(await saveAccountSchedule(OWNER, ACC, { platform: "threads", timezone: "UTC", days: [1], times: ["10:00"] }), { ok: false, error: "Unknown channel." });
  assert.deepEqual(await saveAccountSchedule("99999999-9999-9999-9999-999999999999", ACC, { platform: "instagram", timezone: "UTC", days: [1], times: ["10:00"] }), { ok: false, error: "Unknown channel." });
  assert.deepEqual(await saveAccountSchedule(OWNER, ACC, { platform: "instagram", timezone: "Mars/Base", days: [1], times: ["10:00"] }), { ok: false, error: "Unknown time zone." });
  assert.deepEqual(await saveAccountSchedule(OWNER, ACC, { platform: "instagram", timezone: "UTC", days: [1], times: [] }), { ok: false, error: "Add at least one time." });
  assert.deepEqual(await saveAccountSchedule(OWNER, ACC, { platform: "instagram", timezone: "UTC", days: [], times: [] }), { ok: true });
  assert.deepEqual(calls.find((c) => c.sql.startsWith("delete"))!.params, [OWNER, ACC, "instagram"]);
});

test("postIdsForCustomer: owner-scoped, only the given posts, nothing for a bad id", async () => {
  const calls = fake([{ match: /with acc as/, reply: () => [{ id: "a" }, { id: "b" }] }]);
  const posts = ["77777777-7777-7777-7777-777777777777", "bad"];
  assert.deepEqual([...(await postIdsForCustomer(OWNER, CUST, posts))], ["a", "b"]);
  assert.deepEqual(calls[0].params, [OWNER, CUST, ["77777777-7777-7777-7777-777777777777"]]);
  assert.equal((await postIdsForCustomer(OWNER, "x", posts)).size, 0);
  assert.equal(calls.length, 1);
});

test("loadWorkspaceSchedules / nextQueueSlotForAccounts: account slots win, platform schedule is the fallback, missing table = null", async () => {
  const { loadWorkspaceSchedules, nextQueueSlotForAccounts } = await import("./channelPrefs.ts");
  const rows = [
    { platform: "instagram", timezone: "UTC", days: [1], times: ["12:00"], social_account_id: null },
    { platform: "instagram", timezone: "UTC", days: [1], times: ["10:00"], social_account_id: ACC },
  ];
  fake([{ match: /social_account_id::text from socialapp\.posting_schedules where user_id=\$1/, reply: (p) => (p[0] === OWNER ? rows : []) }]);
  const all = await loadWorkspaceSchedules(OWNER);
  assert.equal(all.platform.length, 1);
  assert.deepEqual(all.accounts.map((a) => a.accountId), [ACC]);
  const now = Date.UTC(2026, 10, 9, 8, 0); // Mon 08:00 UTC
  assert.equal((await nextQueueSlotForAccounts(OWNER, { instagram: [ACC] }, now))?.toISOString(), "2026-11-09T10:00:00.000Z");
  assert.equal((await nextQueueSlotForAccounts(OWNER, { instagram: [YT] }, now))?.toISOString(), "2026-11-09T12:00:00.000Z");
  assert.equal((await nextQueueSlotForAccounts(OWNER, { instagram: [] }, now))?.toISOString(), "2026-11-09T12:00:00.000Z");
  assert.equal(await nextQueueSlotForAccounts(OWNER, { threads: [] }, now), null);
  restore?.();
  // Before migration 080 the column is missing: every row is a platform schedule.
  fake([
    { match: /social_account_id::text/, reply: () => { throw new Error("column social_account_id does not exist"); } },
    { match: /select platform, timezone, days, times from socialapp\.posting_schedules/, reply: () => [rows[0]] },
  ]);
  assert.equal((await nextQueueSlotForAccounts(OWNER, { instagram: [ACC] }, now))?.toISOString(), "2026-11-09T12:00:00.000Z");
  restore?.();
  fake([{ match: /posting_schedules/, reply: () => { throw new Error("relation does not exist"); } }]);
  assert.equal(await nextQueueSlotForAccounts(OWNER, { instagram: [] }, now), null);
});
