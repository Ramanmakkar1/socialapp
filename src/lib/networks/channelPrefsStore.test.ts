// Channel preferences (migration 080) seen from the network store and the connect flow:
// a switched-off channel is never the account a post goes out with, and a newly connected channel
// still gets its default schedule now that posting_schedules also holds per-account rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../../test-utils/fakePool.ts";
import { encryptToken } from "../crypto.ts";
import { seedChannelSchedule } from "./routes.ts";
import { loadActiveAccount, loadUserAccount, turnedOffReason } from "./store.ts";

async function withPool<T>(handlers: FakeHandler[], run: (calls: { sql: string; params: unknown[] }[]) => Promise<T>): Promise<T> {
  const { pool, calls } = createFakePool(handlers);
  const restore = installFakePool(pool);
  try {
    return await run(calls);
  } finally {
    restore();
  }
}

const row = () => ({ id: "acc-1", platform: "bluesky", external_id: "did:1", username: "u", access_token_enc: encryptToken("AT"), refresh_token_enc: null, token_expires_at: null, meta: {}, secret_enc: null });
const missingColumn = () => {
  throw Object.assign(new Error('column "disabled_at" does not exist'), { code: "42703" });
};

test("default and picked accounts skip channels that are switched off", async () => {
  await withPool([{ match: /from socialapp\.social_accounts/, reply: () => [row()] }], async (calls) => {
    assert.equal((await loadActiveAccount("user-1", "bluesky"))?.id, "acc-1");
    assert.equal((await loadUserAccount("user-1", "bluesky", "acc-1"))?.id, "acc-1");
    assert.equal(calls.length, 2);
    for (const c of calls) assert.match(c.sql, /status='active' and disabled_at is null/);
    assert.match(calls[0].sql, /user_id=\$1 and platform=\$2 .* order by created_at limit 1$/);
    assert.deepEqual(calls[1].params, ["acc-1", "user-1", "bluesky"]);
  });
  // The database answers nothing for a disabled account: no account, so nothing is published with it.
  await withPool([{ match: /disabled_at is null/, reply: () => [] }], async () => {
    assert.equal(await loadActiveAccount("user-1", "bluesky"), null);
    assert.equal(await loadUserAccount("user-1", "bluesky", "acc-1"), null);
  });
});

test("before migration 080 (no disabled_at column) accounts still load; other DB errors are not hidden", async () => {
  await withPool(
    [
      { match: /disabled_at/, reply: missingColumn },
      { match: /from socialapp\.social_accounts/, reply: () => [row()] },
    ],
    async (calls) => {
      assert.equal((await loadActiveAccount("user-1", "bluesky"))?.id, "acc-1");
      assert.equal(calls.length, 2);
      assert.doesNotMatch(calls[1].sql, /disabled_at/);
      assert.match(calls[1].sql, /status='active' order by created_at limit 1$/);
    },
  );
  await withPool(
    [
      {
        match: /from socialapp\.social_accounts/,
        reply: () => {
          throw Object.assign(new Error("connection lost"), { code: "08006" });
        },
      },
    ],
    async (calls) => {
      await assert.rejects(loadActiveAccount("user-1", "bluesky"), /connection lost/);
      assert.equal(calls.length, 1);
    },
  );
});

test("a new channel is seeded from the platform-wide schedules, with the partial conflict target of 080", async () => {
  await withPool(
    [
      { match: /^select platform, timezone from socialapp\.posting_schedules/, reply: () => [{ platform: "instagram", timezone: "Asia/Kolkata" }] },
      { match: /^insert into socialapp\.posting_schedules/, reply: () => [] },
    ],
    async (calls) => {
      await seedChannelSchedule("user-1", "x");
      assert.equal(calls.length, 2);
      assert.match(calls[0].sql, /where user_id=\$1 and social_account_id is null order by updated_at desc$/);
      assert.match(calls[1].sql, /on conflict \(user_id, platform\) where social_account_id is null do nothing$/);
      assert.deepEqual(calls[1].params.slice(0, 3), ["user-1", "x", "Asia/Kolkata"]);
    },
  );
});

test("seeding does nothing when the channel already has a schedule or the workspace has none", async () => {
  for (const existing of [[{ platform: "x", timezone: "UTC" }], []]) {
    await withPool([{ match: /^select platform, timezone/, reply: () => existing }], async (calls) => {
      await seedChannelSchedule("user-1", "x");
      assert.equal(calls.length, 1);
    });
  }
});

test("seeding still works before migration 080 and never throws into the connect flow", async () => {
  await withPool(
    [
      { match: /social_account_id/, reply: missingColumn },
      { match: /^select platform, timezone/, reply: () => [{ platform: "instagram", timezone: "UTC" }] },
      { match: /^insert into socialapp\.posting_schedules/, reply: () => [] },
    ],
    async (calls) => {
      await seedChannelSchedule("user-1", "x");
      assert.equal(calls.length, 3);
      assert.match(calls[2].sql, /on conflict \(user_id, platform\) do nothing$/);
    },
  );
  await withPool(
    [
      {
        match: /posting_schedules/,
        reply: () => {
          throw new Error("boom");
        },
      },
    ],
    async (calls) => {
      await seedChannelSchedule("user-1", "x");
      assert.equal(calls.length, 1);
    },
  );
});

test("a switched-off channel is named as the reason, not 'No account connected'", async () => {
  await withPool([{ match: /disabled_at is not null/, reply: () => [{ id: "acc-1" }] }], async (calls) => {
    const reason = await turnedOffReason("The Bluesky channel", "user-1", { platform: "bluesky", accountId: null });
    assert.match(reason ?? "", /^The Bluesky channel is turned off, so nothing was posted\. Turn the channel on/);
    assert.match(calls[0].sql, /from socialapp\.social_accounts where user_id=\$1 and platform=\$2 and status='active' and disabled_at is not null/);
    assert.deepEqual(calls[0].params, ["user-1", "bluesky", null]);
    assert.ok(await turnedOffReason("The YouTube channel", "user-1", { youtubeChannelId: "ch-1" }));
    assert.match(calls[1].sql, /from socialapp\.youtube_channels/);
  });
  // No such channel (really not connected), or a database without the column: the old reason stays.
  await withPool([{ match: /disabled_at is not null/, reply: () => [] }], async () => {
    assert.equal(await turnedOffReason("The X channel", "user-1", { platform: "x" }), null);
  });
  await withPool([{ match: /disabled_at/, reply: missingColumn }], async () => {
    assert.equal(await turnedOffReason("The X channel", "user-1", { platform: "x" }), null);
  });
});
