import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "@/test-utils/fakePool";
import { POST } from "./route.ts";

function req(secret?: string) {
  return new Request("http://localhost/api/jobs/refresh-insights", { method: "POST", headers: secret ? { "x-cron-secret": secret } : {} });
}

test("refresh-insights: wrong secret is refused", async () => {
  process.env.CRON_SECRET = "s3cret-value";
  const res = await POST(req("nope"));
  assert.equal(res.status, 401);
});

test("refresh-insights: Instagram, follower snapshots and the other networks all run; one failing step does not hide the rest", async () => {
  process.env.CRON_SECRET = "s3cret-value";
  const seen: string[] = [];
  const { pool } = createFakePool([
    { match: /where t\.platform = 'instagram'/, reply: () => { seen.push("ig"); throw new Error("ig query broke"); } },
    { match: /from socialapp\.social_accounts a\s+where a\.platform = 'instagram'/, reply: () => { seen.push("snap"); return []; } },
    { match: /where t\.platform = any\(\$1::text\[\]\)/, reply: () => { seen.push("networks"); return []; } },
    { match: /where t\.platform = 'youtube'/, reply: () => { seen.push("youtube"); return []; } },
  ]);
  const restore = installFakePool(pool);
  const prev = console.error;
  console.error = () => {};
  try {
    const res = await POST(req("s3cret-value"));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; updated: number; snapshotted: number; youtube: unknown };
    assert.equal(body.status, "ok");
    assert.equal(body.updated, 0);
    assert.ok(seen.includes("ig") && seen.includes("snap") && seen.includes("networks") && seen.includes("youtube"));
    assert.deepEqual(body.youtube, { updated: 0, failed: 0, backedOff: [] });
  } finally {
    console.error = prev;
    restore();
  }
});
