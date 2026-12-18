import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { NetAccount } from "@/lib/networks/common";
import { normalizeInsights, refreshNetworkInsights, resetInsightsBackoff, type InsightsFn } from "./networkInsights.ts";

function account(id: string, platform = "bluesky"): NetAccount {
  return { id, platform: platform as NetAccount["platform"], externalId: "ext", username: null, accessToken: "tok", refreshToken: "", tokenExpiresAt: null, meta: {}, secret: {} };
}

type Row = { id: string; platform: string; external_post_id: string; social_account_id: string };

function harness(rows: Row[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = async <T,>(sql: string, params: unknown[]): Promise<T[]> => {
    calls.push({ sql, params });
    if (/^\s*select/i.test(sql)) return rows.filter((r) => (params[0] as string[]).includes(r.platform)) as T[];
    return [];
  };
  const saved = () => calls.filter((c) => /set insights=\$2/.test(c.sql)).map((c) => [c.params[0], JSON.parse(c.params[1] as string)]);
  const touched = () => calls.filter((c) => /set insights_at=now\(\) where id=\$1/.test(c.sql) && !/insights=\$2/.test(c.sql)).map((c) => c.params[0]);
  return { query, calls, saved, touched };
}

const base = {
  loadAccount: async (id: string) => account(id),
  ensureFresh: async (a: NetAccount) => a,
};

beforeEach(() => resetInsightsBackoff());

test("normalizeInsights keeps known, finite, non-negative metrics only", () => {
  assert.deepEqual(normalizeInsights({ likes: 3, views: "12", comments: -1, reach: 5, shares: Number.NaN, saves: 2.6 }), { likes: 3, views: 12, saves: 3 });
  assert.deepEqual(normalizeInsights(null), {});
});

test("refreshNetworkInsights stores normalized stats per target and skips Instagram / networks without insights", async () => {
  const h = harness([
    { id: "t1", platform: "bluesky", external_post_id: "at://1", social_account_id: "a1" },
    { id: "t2", platform: "mastodon", external_post_id: "99", social_account_id: "a2" },
  ]);
  const fns: Record<string, InsightsFn> = {
    bluesky: async () => ({ likes: 4, comments: 1, shares: 2, quotes: 9 }),
    mastodon: async () => ({ likes: 7 }),
    instagram: async () => ({ likes: 1 }),
  };
  const res = await refreshNetworkInsights(50, { ...base, query: h.query, platforms: ["bluesky", "mastodon", "instagram", "telegram"], insightsFor: (p) => fns[p] });
  assert.deepEqual(res, { updated: 2, failed: 0, backedOff: [] });
  assert.deepEqual(h.calls[0]!.params[0], ["bluesky", "mastodon"]);
  assert.match(h.calls[0]!.sql, /published_at > now\(\) - interval '30 days'/);
  assert.deepEqual(h.saved(), [["t1", { likes: 4, comments: 1, shares: 2 }], ["t2", { likes: 7 }]]);
});

test("one failing target never aborts the others; a 429 backs off only that network", async () => {
  const prev = console.error;
  console.error = () => {};
  try {
    const h = harness([
      { id: "x1", platform: "x", external_post_id: "1", social_account_id: "ax" },
      { id: "x2", platform: "x", external_post_id: "2", social_account_id: "ax" },
      { id: "b1", platform: "bluesky", external_post_id: "bad", social_account_id: "ab" },
      { id: "b2", platform: "bluesky", external_post_id: "ok", social_account_id: "ab" },
    ]);
    let xCalls = 0;
    const fns: Record<string, InsightsFn> = {
      x: async () => {
        xCalls += 1;
        throw Object.assign(new Error("rate limited"), { status: 429 });
      },
      bluesky: async (_a, id) => {
        if (id === "bad") throw Object.assign(new Error("not found"), { status: 404 });
        return { likes: 1 };
      },
    };
    let t = 1_000_000;
    const deps = { ...base, query: h.query, platforms: ["x", "bluesky"], insightsFor: (p: string) => fns[p], now: () => t };
    const res = await refreshNetworkInsights(50, deps);
    assert.equal(xCalls, 1, "after a 429 the rest of the network waits");
    assert.deepEqual(res, { updated: 1, failed: 2, backedOff: ["x"] });
    assert.deepEqual(h.saved(), [["b2", { likes: 1 }]]);
    assert.deepEqual(h.touched(), ["b1"], "a 404 defers that post 6 h; the 429 target is left for the retry");

    const again = await refreshNetworkInsights(50, deps);
    assert.equal(xCalls, 1, "still cooling down on the next run");
    assert.deepEqual(again.backedOff, ["x"]);

    t += 16 * 60_000;
    await refreshNetworkInsights(50, deps);
    assert.equal(xCalls, 2, "tried again after the cool-down");
  } finally {
    console.error = prev;
  }
});

test("missing / unrefreshable accounts and null stats only push insights_at", async () => {
  const prev = console.error;
  console.error = () => {};
  try {
    const h = harness([
      { id: "t1", platform: "bluesky", external_post_id: "1", social_account_id: "gone" },
      { id: "t2", platform: "bluesky", external_post_id: "2", social_account_id: "dead" },
      { id: "t3", platform: "bluesky", external_post_id: "3", social_account_id: "dead" },
      { id: "t4", platform: "bluesky", external_post_id: "4", social_account_id: "ok" },
    ]);
    let refreshes = 0;
    const res = await refreshNetworkInsights(50, {
      query: h.query,
      platforms: ["bluesky"],
      insightsFor: () => async () => null,
      loadAccount: async (id) => (id === "gone" ? null : account(id)),
      ensureFresh: async (a) => {
        if (a.id === "dead") {
          refreshes += 1;
          throw new Error("reconnect");
        }
        return a;
      },
    });
    assert.equal(refreshes, 1, "a dead account is refreshed once per run");
    assert.deepEqual(res, { updated: 0, failed: 1, backedOff: [] });
    assert.deepEqual(h.touched(), ["t1", "t2", "t3", "t4"]);
  } finally {
    console.error = prev;
  }
});
