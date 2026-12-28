// Instagram reconnect ownership: an account in use by another Poskoo account is only taken over when the person chose to
// (Instagram Login and Facebook Login for Business paths).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { INSTAGRAM_TAKEN_PATH, instagramTakenPath, isInstagramTakenByOther, resubscribeInstagramAccount, saveFacebookLoginAccount, saveInstagramLoginAccount } from "./metaAccounts.ts";

const realFetch = globalThis.fetch;
let restore: (() => void) | null = null;
afterEach(() => {
  globalThis.fetch = realFetch;
  restore?.();
  restore = null;
});

/** Fake DB with one existing owner (or none); `upsertRows` = rows the guarded upsert returns. */
function setup(owner: string | null, upsertRows: unknown[] = [{ id: "acc-1" }]) {
  const handlers: FakeHandler[] = [
    { match: /^select user_id from socialapp\.social_accounts where platform=\$1/, reply: () => (owner ? [{ user_id: owner }] : []) },
    { match: /^with moved as|starts_with\(external_id/, reply: () => [] }, // nothing to move (accountMove.pg.test.ts covers it)
    { match: /^insert into socialapp\.social_accounts/, reply: () => upsertRows },
    { match: /^update socialapp\.social_accounts set app_user_id/, reply: () => [] },
    { match: /^update socialapp\.social_accounts set meta = meta/, reply: () => [] },
  ];
  const { pool, calls } = createFakePool(handlers);
  restore = installFakePool(pool);
  globalThis.fetch = (async () => Response.json({ success: true })) as typeof fetch;
  return calls;
}

const page = { pageId: "page-1", pageName: "Shop", pageToken: "page-token", igUserId: "ig-1", igUsername: "shop", igPicture: null };
const DM_SCOPES = ["instagram_basic", "instagram_manage_comments", "instagram_manage_messages"];
const igInput = { igUserId: "ig-1", username: "shop", accessToken: "tok", expiresIn: 5_184_000, scopes: ["instagram_business_basic"], appUserId: "app-1" };

test("isInstagramTakenByOther: only another user's row counts as taken", async () => {
  setup("user-b");
  assert.equal(await isInstagramTakenByOther("user-a", "ig-1"), true);
  assert.equal(await isInstagramTakenByOther("user-b", "ig-1"), false);
});

test("Instagram Login: another user's account is refused and nothing is written", async () => {
  const calls = setup("user-b");
  assert.equal(await saveInstagramLoginAccount("user-a", igInput), "taken");
  assert.ok(!calls.some((c) => /^insert|^update/.test(c.sql)), "no write when the account belongs to someone else");
});

test("Instagram Login: reconnecting your own account updates it; the upsert never reassigns user_id", async () => {
  const calls = setup("user-a");
  assert.equal(await saveInstagramLoginAccount("user-a", igInput), "ok");
  const upsert = calls.find((c) => /^insert into socialapp\.social_accounts/.test(c.sql));
  assert.ok(upsert);
  assert.match(upsert.sql, /where social_accounts\.user_id = excluded\.user_id/);
  assert.doesNotMatch(upsert.sql, /set user_id=excluded\.user_id/);
  const appId = calls.find((c) => /set app_user_id/.test(c.sql));
  assert.ok(appId && /and user_id=\$2/.test(appId.sql), "the app-scoped id update is scoped to the owner");
});

test("Instagram Login: a race where another user wins the row (upsert updates nothing) is 'taken'", async () => {
  setup(null, []);
  assert.equal(await saveInstagramLoginAccount("user-a", igInput), "taken");
});

test("Instagram Login: a brand-new account is saved", async () => {
  setup(null);
  assert.equal(await saveInstagramLoginAccount("user-a", igInput), "ok");
});

test("Facebook Login: another user's account is refused, no write and no Page subscription", async () => {
  const calls = setup("user-b");
  let fetched = false;
  globalThis.fetch = (async () => {
    fetched = true;
    return Response.json({ success: true });
  }) as typeof fetch;
  const saved = await saveFacebookLoginAccount("user-a", page, ["instagram_basic"], "meta-1");
  assert.deepEqual(saved, { taken: true });
  assert.equal(fetched, false);
  assert.ok(!calls.some((c) => /^insert|^update/.test(c.sql)));
});

test("Facebook Login: own reconnect saves with the ownership-guarded upsert and subscribes the Page", async () => {
  const calls = setup("user-a");
  const saved = await saveFacebookLoginAccount("user-a", page, DM_SCOPES, "meta-1");
  assert.deepEqual(saved, { subscribed: true });
  const upsert = calls.find((c) => /^insert into socialapp\.social_accounts/.test(c.sql));
  assert.ok(upsert);
  assert.match(upsert.sql, /where social_accounts\.user_id = excluded\.user_id/);
  assert.doesNotMatch(upsert.sql, /set user_id=excluded\.user_id/);
});

test("Facebook Login: race lost on the guarded upsert is 'taken'", async () => {
  setup(null, []);
  assert.deepEqual(await saveFacebookLoginAccount("user-a", page, [], null), { taken: true });
});

test("taken redirect reuses the Connect dialog's 'already connected to another Poskoo account' message", () => {
  assert.equal(INSTAGRAM_TAKEN_PATH, "/app/publish?net=instagram&connect_error=taken");
  assert.equal(instagramTakenPath("ra•••@x.com", "facebook"), `${INSTAGRAM_TAKEN_PATH}&via=facebook&by=${encodeURIComponent("ra•••@x.com")}`);
});

test("Facebook Login: a failed Page subscription without pages_manage_metadata is stored as missing_permission", async () => {
  const calls = setup("user-a");
  globalThis.fetch = (async () => Response.json({ error: { code: 200 } }, { status: 403 })) as typeof fetch;
  const saved = await saveFacebookLoginAccount("user-a", page, DM_SCOPES, "meta-1");
  assert.deepEqual(saved, { subscribed: false });
  const write = calls.find((c) => /set meta = meta \|\| jsonb_build_object\('webhook_error'/.test(c.sql));
  assert.ok(write, "the webhook error is saved on the account");
  assert.deepEqual(write.params, ["acc-1", "missing_permission"]);
});

test("Facebook Login: a failed subscription with the permission granted is subscribe_failed", async () => {
  const calls = setup("user-a");
  globalThis.fetch = (async () => Response.json({ error: { code: 2 } }, { status: 500 })) as typeof fetch;
  await saveFacebookLoginAccount("user-a", page, [...DM_SCOPES, "pages_manage_metadata"], "meta-1");
  const write = calls.find((c) => /jsonb_build_object\('webhook_error'/.test(c.sql));
  assert.deepEqual(write?.params, ["acc-1", "subscribe_failed"]);
});

test("Facebook Login: a successful subscription clears an earlier webhook error", async () => {
  const calls = setup("user-a");
  await saveFacebookLoginAccount("user-a", page, [...DM_SCOPES, "pages_manage_metadata"], "meta-1");
  assert.ok(calls.some((c) => /set meta = meta - 'webhook_error'/.test(c.sql)));
});

test("Facebook Login: without comment / message permissions the account is saved and marked 'Auto-DM unavailable'", async () => {
  const calls = setup("user-a");
  const saved = await saveFacebookLoginAccount("user-a", page, ["instagram_basic", "instagram_content_publish", "pages_manage_metadata"], "meta-1");
  assert.deepEqual(saved, { subscribed: false });
  assert.ok(calls.some((c) => /^insert into socialapp\.social_accounts/.test(c.sql)));
  const write = calls.find((c) => /jsonb_build_object\('webhook_error'/.test(c.sql));
  assert.deepEqual(write?.params, ["acc-1", "auto_dm_unavailable"]);
});

test("Instagram Login: webhooks are switched on after the save, and an earlier webhook error is cleared", async () => {
  const calls = setup("user-a");
  let savedFirst = false;
  const urls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    savedFirst = calls.some((c) => /^insert into socialapp\.social_accounts/.test(c.sql));
    urls.push(String(input));
    return Response.json({ success: true });
  }) as typeof fetch;
  assert.equal(await saveInstagramLoginAccount("user-a", igInput), "ok");
  assert.equal(savedFirst, true);
  assert.deepEqual(urls, ["https://graph.instagram.com/v23.0/ig-1/subscribed_apps"]);
  assert.ok(calls.some((c) => /set meta = meta - 'webhook_error'/.test(c.sql)));
});

test("Instagram Login: a failed webhook subscription keeps the connection and is stored on the account", async () => {
  const calls = setup("user-a");
  globalThis.fetch = (async () => Response.json({ error: { code: 10 } }, { status: 403 })) as typeof fetch;
  assert.equal(await saveInstagramLoginAccount("user-a", igInput), "no_webhooks");
  const write = calls.find((c) => /jsonb_build_object\('webhook_error'/.test(c.sql));
  assert.deepEqual(write?.params, ["acc-1", "ig_subscribe_failed"]);
});

test("token job re-subscription: a refusal is stored, an outage is not, success clears", async () => {
  for (const [status, expected] of [[403, /jsonb_build_object/], [500, null], [200, /meta - 'webhook_error'/]] as const) {
    const calls = setup("user-a");
    globalThis.fetch = (async () => Response.json(status === 200 ? { success: true } : { error: { code: 10 } }, { status })) as typeof fetch;
    await resubscribeInstagramAccount("acc-1", "ig-1", "tok");
    if (expected) assert.match(calls[0]?.sql ?? "", expected, String(status));
    else assert.equal(calls.length, 0);
    restore?.();
  }
});
