import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { failPublish, markTargetFailed } from "./publisher.ts";

test("markTargetFailed: a rate-limited target waits at least until the network's reset time", async () => {
  const seen: { sql: string; params: unknown[] }[] = [];
  const { pool } = createFakePool([
    {
      match: /update socialapp\.post_targets set status='retrying'/,
      reply: (params, sql) => {
        seen.push({ sql, params });
        return [];
      },
    },
    { match: /update socialapp\.scheduled_posts p set status/, reply: () => [{ status: "scheduled", repeats: false }] },
  ]);
  const restore = installFakePool(pool);
  try {
    const retryAt = new Date(Date.now() + 3 * 3600_000);
    assert.equal(await markTargetFailed("t1", "p1", "Too many posts", "tok", { kind: "rate_limit", attempts: 0, retryAt }), "retrying");
    assert.match(seen[0].sql, /next_retry_at=greatest\(now\(\) \+ \(\$5::bigint \* interval '1 millisecond'\), \$6::timestamptz\)/);
    assert.equal(seen[0].params[5], retryAt);
    // No reset time: null, so greatest() leaves the plain backoff.
    await markTargetFailed("t1", "p1", "Too many posts", "tok", { kind: "rate_limit", attempts: 0 });
    assert.equal(seen[1].params[5], null);
    // failPublish passes the reset time X sends ("(resets <ISO>)") through from the classifier.
    const reset = new Date(Date.now() + 2 * 3600_000).toISOString();
    const r = await failPublish({ id: "t1", post_id: "p1", attempt_count: 0 }, "x", `HTTP 429: Too Many Requests (resets ${reset})`, "tok", { status: 429 });
    assert.equal(r.kind, "rate_limit");
    assert.equal((seen[2].params[5] as Date).toISOString(), reset);
  } finally {
    restore();
  }
});
