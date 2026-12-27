// The two Retry server actions (owner: calendar, admin: Admin -> Posts) on a post that may already be
// live. Request-scoped modules are replaced at load time; retryFailedPost and its SQL are the real ones.
import assert from "node:assert/strict";
import Module from "node:module";
import { after, test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";

const POST = "7b494478-a7c8-4871-a22e-55af6d313158";
const OWNER = "3230f748-f38f-46ea-b7f0-1e11e21b1487";
const VERSION = "1700000000.123456";

const audits: { action: string; details: Record<string, unknown> }[] = [];
const stubs: [RegExp, unknown][] = [
  [/^next\/cache$/, { revalidatePath: () => undefined }],
  [/lib\/workspace(\.ts)?$/, { requireWorkspace: async () => ({}), asOwnerUser: () => ({ id: OWNER }) }],
  [/lib\/team(\.ts)?$/, { approvalBlock: () => null }],
  [/lib\/admin(\.ts)?$/, { requireAdmin: async () => ({ id: "admin" }), adminAudit: async (_a: unknown, action: string, x: { details: Record<string, unknown> }) => void audits.push({ action, details: x.details }) }],
];
type Load = (request: string, ...rest: unknown[]) => unknown;
const loader = Module as unknown as { _load: Load };
const realLoad = loader._load;
loader._load = function (this: unknown, request, ...rest) {
  const stub = stubs.find(([re]) => re.test(request));
  return stub ? stub[1] : realLoad.call(this, request, ...rest);
};
after(() => {
  loader._load = realLoad;
});

/** A failed post whose only failed target is an unconfirmed Threads one. `version` = its current updated_at. */
function db(version = VERSION) {
  const handlers: FakeHandler[] = [
    { match: /^select p\.user_id, u\.email, p\.status/, reply: () => [{ user_id: OWNER, email: "owner@example.test", status: "failed" }] },
    { match: /array_agg\(distinct t\.platform/, reply: () => [{ version, networks: ["threads"] }] },
    { match: /^update scheduled_posts/, reply: (p) => (p[1] === OWNER && (p.length === 2 || p[2] === version) ? [{ id: POST }] : []) },
    { match: /^update post_targets/, reply: (_p, sql) => (sql.includes("is distinct from 'ambiguous'") ? [] : [{ id: "t" }]) },
    { match: /^update socialapp\.post_targets t set next_retry_at/, reply: () => [] },
    { match: /count\(\*\)/, reply: () => [{ n: 0 }] },
    { match: /^select/, reply: () => [] },
  ];
  const fake = createFakePool(handlers);
  return { ...fake, restore: installFakePool(fake.pool), queued: () => fake.calls.some((c) => c.sql === "commit") };
}

test("owner Retry: warns first, and only the shown confirmation re-sends the post", async () => {
  const { retryPost } = await import("./app/publish/retryActions.ts");
  const d = db();
  try {
    const first = await retryPost(POST);
    assert.equal(first.ok, false);
    assert.match(first.error ?? "", /may already be live on Threads/);
    assert.equal(first.unconfirmed, VERSION);
    assert.equal(d.queued(), false);
    assert.deepEqual(await retryPost(POST, first.unconfirmed), { ok: true });
    assert.equal(d.queued(), true);
  } finally {
    d.restore();
  }
});

test("owner Retry: a confirmation from a stale tab, or a malformed one, sends nothing", async () => {
  const { retryPost } = await import("./app/publish/retryActions.ts");
  const d = db("1700009999.000001");
  try {
    const stale = await retryPost(POST, VERSION);
    assert.equal(stale.ok, false);
    assert.match(stale.error ?? "", /changed in the meantime/);
    for (const bad of ["", true, {}]) assert.equal((await retryPost(POST, bad as string)).ok, false);
    assert.equal(d.queued(), false);
  } finally {
    d.restore();
  }
});

test("admin Retry: rejects forged confirmation for an uncertain post", async () => {
  const { retryPostAdminAction } = await import("./admin/posts/actions.ts");
  const d = db();
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };
  try {
    const first = await retryPostAdminAction(null, form({ postId: POST }));
    assert.equal(first?.ok, false);
    assert.match(first?.message ?? "", /may already be live on Threads/);
    assert.match(first?.message ?? "", /Ask the owner to verify and retry/);
    assert.equal("again" in (first ?? {}), false);
    assert.equal(d.queued(), false);
    const stale = await retryPostAdminAction(first, form({ postId: POST, confirm: "1.0" }));
    assert.equal(stale?.ok, false);
    assert.equal(d.queued(), false);
    const forged = await retryPostAdminAction(first, form({ postId: POST, confirm: VERSION }));
    assert.equal(forged?.ok, false);
    assert.equal(d.queued(), false);
    assert.deepEqual(audits.map((a) => [a.action, a.details.ok, a.details.confirmedUnconfirmed]), [["post.retry", false, false], ["post.retry", false, false], ["post.retry", false, false]]);
  } finally {
    d.restore();
  }
});
