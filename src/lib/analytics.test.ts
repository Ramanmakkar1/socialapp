import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildGrowthSeries,
  formatChange,
  growthSpan,
  parseRangeDays,
  performanceCsvRows,
  summarizeGrowth,
  toCsv,
  type PostPerformanceRow,
} from "./analytics.ts";

test("parseRangeDays accepts 7/30/90 and falls back to 30", () => {
  assert.equal(parseRangeDays("7"), 7);
  assert.equal(parseRangeDays("30"), 30);
  assert.equal(parseRangeDays("90"), 90);
  assert.equal(parseRangeDays(null), 30);
  assert.equal(parseRangeDays(undefined), 30);
  assert.equal(parseRangeDays(""), 30);
  assert.equal(parseRangeDays("abc"), 30);
  assert.equal(parseRangeDays("15"), 30);
  assert.equal(parseRangeDays("0"), 30);
  assert.equal(parseRangeDays("7.5"), 30);
});

test("toCsv writes headers, rows and CRLF endings", () => {
  const csv = toCsv(["A", "B"], [[1, "x"], [2, "y"]]);
  assert.equal(csv, "A,B\r\n1,x\r\n2,y");
});

test("toCsv escapes commas, quotes and newlines", () => {
  const csv = toCsv(["Post"], [["hello, world"], ['say "hi"'], ["line1\nline2"]]);
  assert.equal(csv, 'Post\r\n"hello, world"\r\n"say ""hi"""\r\n"line1\nline2"');
});

test("toCsv renders null as empty cell", () => {
  const csv = toCsv(["A", "B"], [[null, 5]]);
  assert.equal(csv, "A,B\r\n,5");
});

test("performanceCsvRows maps post rows in column order", () => {
  const row: PostPerformanceRow = {
    id: "p1",
    caption: "Hello",
    publishedAt: "2026-11-01T10:00:00.000Z",
    platforms: ["instagram", "facebook"],
    reach: 100,
    impressions: 150,
    likes: 10,
    comments: 2,
    saved: 3,
    shares: 5,
    linkClicks: 4,
  };
  assert.deepEqual(performanceCsvRows([row]), [
    ["Hello", "2026-11-01T10:00:00.000Z", "Instagram, Facebook", 100, 150, 10, 2, 3, 5, 4],
  ]);
  assert.deepEqual(performanceCsvRows([{ ...row, shares: undefined }])[0]![8], null, "rows without shares export an empty cell");
});

test("buildGrowthSeries sums accounts and forward-fills missing days", () => {
  const rows = [
    { day: "2026-11-05", account: "a", followers: 100 },
    { day: "2026-11-05", account: "b", followers: 50 },
    { day: "2026-11-07", account: "a", followers: 110 },
  ];
  const series = buildGrowthSeries("2026-11-08", 4, rows);
  assert.deepEqual(series, [
    { day: "2026-11-05", followers: 150 },
    { day: "2026-11-06", followers: 150 },
    { day: "2026-11-07", followers: 160 },
    { day: "2026-11-08", followers: 160 },
  ]);
});

test("buildGrowthSeries: days before the first snapshot are unknown, not zero", () => {
  const rows = [
    { day: "2026-11-07", account: "a", followers: 5000 },
    { day: "2026-11-08", account: "a", followers: 5010 },
  ];
  const series = buildGrowthSeries("2026-11-08", 3, rows);
  assert.deepEqual(series.map((d) => d.followers), [null, 5000, 5010]);
  const summary = summarizeGrowth(series, rows);
  assert.deepEqual(summary, { startDay: "2026-11-07", start: 5000, end: 5010, change: 10, partial: true });
  assert.equal(growthSpan(summary!, "last 3 days"), "since Nov 7");
});

test("buildGrowthSeries keeps a real zero", () => {
  const rows = [
    { day: "2026-11-07", account: "a", followers: 0 },
    { day: "2026-11-08", account: "a", followers: 5 },
  ];
  const series = buildGrowthSeries("2026-11-08", 2, rows);
  assert.deepEqual(series.map((d) => d.followers), [0, 5]);
  const summary = summarizeGrowth(series, rows);
  assert.equal(summary?.change, 5);
  assert.equal(growthSpan(summary!, "last 2 days"), "last 2 days");

  const flat = rows.map((r) => ({ ...r, followers: 0 }));
  assert.equal(summarizeGrowth(buildGrowthSeries("2026-11-08", 2, flat), flat)?.change, 0);
});

test("buildGrowthSeries uses a pre-period snapshot as the baseline", () => {
  const rows = [
    { day: "2026-10-01", account: "a", followers: 100 },
    { day: "2026-11-08", account: "a", followers: 120 },
  ];
  const series = buildGrowthSeries("2026-11-08", 3, rows);
  assert.deepEqual(series.map((d) => d.followers), [100, 100, 120]);
  const summary = summarizeGrowth(series, rows);
  assert.equal(summary?.change, 20);
  assert.equal(summary?.partial, false);
});

test("buildGrowthSeries: the total is unknown until every account is known", () => {
  const rows = [
    { day: "2026-11-05", account: "a", followers: 100 },
    { day: "2026-11-08", account: "a", followers: 103 },
    { day: "2026-11-07", account: "b", followers: 9000 },
  ];
  const series = buildGrowthSeries("2026-11-08", 4, rows);
  assert.deepEqual(series.map((d) => d.followers), [null, null, 9100, 9103]);
  assert.equal(summarizeGrowth(series, rows)?.change, 3);
});

test("growth carries gaps forward and reports a decline", () => {
  const rows = [
    { day: "2026-11-05", account: "a", followers: 1200 },
    { day: "2026-11-08", account: "a", followers: 190 },
  ];
  const series = buildGrowthSeries("2026-11-08", 4, rows);
  assert.deepEqual(series.map((d) => d.followers), [1200, 1200, 1200, 190]);
  assert.equal(summarizeGrowth(series, rows)?.change, -1010);
  assert.equal(formatChange(-1010), "-1,010");
  assert.equal(formatChange(0), "+0");
});

test("summarizeGrowth: a single reading has no change", () => {
  for (const day of ["2026-11-07", "2026-10-01"]) {
    const rows = [{ day, account: "a", followers: 42 }];
    const summary = summarizeGrowth(buildGrowthSeries("2026-11-08", 3, rows), rows);
    assert.equal(summary?.end, 42);
    assert.equal(summary?.change, null);
  }
});

test("growth with no snapshots is unknown; a bad end day gives no series", () => {
  const series = buildGrowthSeries("2026-11-08", 2, []);
  assert.deepEqual(series, [
    { day: "2026-11-07", followers: null },
    { day: "2026-11-08", followers: null },
  ]);
  assert.equal(summarizeGrowth(series, []), null);
  assert.deepEqual(buildGrowthSeries("not-a-date", 3, []), []);
  assert.equal(summarizeGrowth([], []), null);
});

test("parsePeriod: month to date and last month are UTC calendar ranges; day counts keep working", async () => {
  const { parsePeriod } = await import("./analytics.ts");
  const now = new Date("2026-11-11T15:30:00Z");
  const mtd = parsePeriod("mtd", now);
  assert.equal(mtd.range.from.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(mtd.range.to.toISOString(), now.toISOString());
  assert.equal(mtd.days, 11);
  assert.equal(mtd.lastDay, "2026-11-11");

  const last = parsePeriod("last_month", now);
  assert.equal(last.range.from.toISOString(), "2026-10-01T00:00:00.000Z");
  assert.equal(last.range.to.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(last.days, 31);
  assert.equal(last.lastDay, "2026-10-31");
  assert.equal(last.phrase, "October 2026");

  // January → December of the previous year.
  const jan = parsePeriod("last_month", new Date("2027-01-05T00:00:00Z"));
  assert.equal(jan.range.from.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(jan.days, 31);

  const seven = parsePeriod("7", now);
  assert.equal(seven.key, "7");
  assert.equal(seven.days, 7);
  assert.equal(seven.range.to.getTime() - seven.range.from.getTime(), 7 * 86_400_000);
  assert.equal(parsePeriod("bogus", now).key, "30");
});

test("growthDays: N days end today; a range covers the UTC days it touches", async () => {
  const { growthDays, resolveRange } = await import("./analytics.ts");
  const now = new Date("2026-11-11T15:30:00Z");
  assert.deepEqual(growthDays(7, now), { firstDay: "2026-11-05", lastDay: "2026-11-11" });
  assert.deepEqual(growthDays({ from: new Date("2026-10-01T00:00:00Z"), to: new Date("2026-11-01T00:00:00Z") }), { firstDay: "2026-10-01", lastDay: "2026-10-31" });
  const r = { from: new Date("2026-01-01T00:00:00Z"), to: new Date("2026-01-02T00:00:00Z") };
  assert.equal(resolveRange(r), r);
});

test("getPostPerformance / getGrowthSnapshots accept a day count or a range and an optional account", async () => {
  const { createFakePool, installFakePool } = await import("../test-utils/fakePool.ts");
  const { pool, calls } = createFakePool([{ match: () => true, reply: () => [] }]);
  const restore = installFakePool(pool);
  try {
    const { getGrowthSnapshots, getPostPerformance } = await import("./analytics.ts");
    const range = { from: new Date("2026-10-01T00:00:00Z"), to: new Date("2026-11-01T00:00:00Z") };
    await getPostPerformance("u1", range, "acc-1");
    await getPostPerformance("u1", 30);
    await getGrowthSnapshots("u1", range);
  } finally {
    restore();
  }
  assert.deepEqual(calls[0].params, ["u1", new Date("2026-10-01T00:00:00Z"), new Date("2026-11-01T00:00:00Z"), "acc-1", null]);
  assert.match(calls[0].sql, /t\.published_at >= \$2 and t\.published_at < \$3/);
  assert.equal(calls[1].params[3], null);
  assert.equal((calls[1].params[2] as Date).getTime() - (calls[1].params[1] as Date).getTime(), 30 * 86_400_000);
  assert.deepEqual(calls[2].params, ["u1", "2026-10-01", "2026-10-31", null]);
  // Latest (not highest) snapshot per account and day, plus one bucket for everything before the period.
  assert.match(calls[2].sql, /distinct on \(account_id, greatest\(.*\$2::date - 1\)\)/);
  assert.match(calls[2].sql, /taken_at desc$/);
  assert.doesNotMatch(calls[2].sql, /max\(/);
});

test("getPostPerformance sums every network's insights, filters by platform, counts caption link clicks", async () => {
  const { createFakePool, installFakePool } = await import("../test-utils/fakePool.ts");
  let attempt = 0;
  const { pool, calls } = createFakePool([
    {
      match: /with rp as/,
      reply: () => {
        attempt += 1;
        if (attempt === 1) throw new Error('column s.post_id does not exist');
        return [];
      },
    },
  ]);
  const restore = installFakePool(pool);
  try {
    const { getPostPerformance } = await import("./analytics.ts");
    await getPostPerformance("u1", 7, null, "bluesky");
  } finally {
    restore();
  }
  const [withCaption, fallback] = calls;
  assert.equal(withCaption!.params[4], "bluesky");
  assert.match(withCaption!.sql, /\$5::text is null or t\.platform = \$5::text/);
  // No Instagram-only filter any more: every published target's insights are summed.
  assert.doesNotMatch(withCaption!.sql, /platform = 'instagram'/);
  assert.match(withCaption!.sql, /sum\(case when jsonb_typeof\(t\.insights->'likes'\) = 'number'/);
  assert.match(withCaption!.sql, /t\.insights->'saves'/, "common shape 'saves' and Instagram 'saved' both count");
  assert.match(withCaption!.sql, /t\.insights->'views'.*t\.insights->'impressions'/);
  assert.match(withCaption!.sql, /where s\.post_id = rp\.id/);
  assert.doesNotMatch(fallback!.sql, /s\.post_id/, "retries without caption clicks before migration 085");
});

test("getPostPerformance returns a per-network breakdown (account name from the account or YouTube channel)", async () => {
  const { createFakePool, installFakePool } = await import("../test-utils/fakePool.ts");
  const { pool, calls } = createFakePool([{ match: /with rp as/, reply: () => [] }]);
  const restore = installFakePool(pool);
  try {
    const { getPostPerformance } = await import("./analytics.ts");
    await getPostPerformance("u1", 7);
  } finally {
    restore();
  }
  const sql = calls[0]!.sql;
  assert.match(sql, /jsonb_agg\(jsonb_build_object\(\s*'platform', t\.platform/);
  assert.match(sql, /left join socialapp\.social_accounts a on a\.id = t\.social_account_id/);
  assert.match(sql, /left join socialapp\.youtube_channels y on y\.id = t\.youtube_channel_id/);
  assert.match(sql, /rp\.networks/);
});

test("networkCsvRows: one line per post and network; posts without a breakdown are skipped", async () => {
  const { NETWORK_CSV_HEADERS, networkCsvRows } = await import("./analyticsCsv.ts");
  const base = { publishedAt: "2026-12-01T10:00:00Z", reach: null, impressions: 30, likes: 7, comments: 1, saved: null, linkClicks: 4 };
  const rows = networkCsvRows([
    {
      ...base, id: "p1", caption: "Launch day", platforms: ["bluesky", "linkedin"],
      networks: [
        { platform: "bluesky", account: "brand.bsky.social", reach: null, views: null, likes: 5, comments: 1, saved: null, shares: 2 },
        { platform: "linkedin", account: null, reach: null, views: 30, likes: 2, comments: 0, saved: null, shares: null },
      ],
    },
    { ...base, id: "p2", caption: "Old row", platforms: ["instagram"] },
  ]);
  assert.equal(NETWORK_CSV_HEADERS.length, 10);
  assert.deepEqual(rows, [
    ["Launch day", "2026-12-01T10:00:00Z", "Bluesky", "brand.bsky.social", null, null, 5, 1, null, 2],
    ["Launch day", "2026-12-01T10:00:00Z", "LinkedIn", "", null, 30, 2, 0, null, null],
  ]);
});

test("toCsv neutralises text a spreadsheet would run as a formula; numbers stay numbers", async () => {
  const { toCsv } = await import("./analyticsCsv.ts");
  assert.equal(toCsv(["Post", "N"], [["=HYPERLINK(1)", -5], ["@handle hi", 2], ["plain", 3]]), "Post,N\r\n'=HYPERLINK(1),-5\r\n'@handle hi,2\r\nplain,3");
});

test("sumMetric: null when no post reports the metric, otherwise the total", async () => {
  const { sumMetric } = await import("./analytics.ts");
  const row = (likes: number | null, shares?: number | null) => ({ id: "x", caption: "", publishedAt: null, platforms: [], reach: null, impressions: null, likes, comments: null, saved: null, shares, linkClicks: 0 });
  assert.equal(sumMetric([row(null), row(null)], "likes"), null);
  assert.equal(sumMetric([row(3), row(null), row(4)], "likes"), 7);
  assert.equal(sumMetric([row(1, 2), row(1)], "shares"), 2);
  assert.equal(sumMetric([], "reach"), null);
});

test("getInsightsFilters lists accounts plus YouTube channels and published platforms; a missing YouTube table is tolerated", async () => {
  const { createFakePool, installFakePool } = await import("../test-utils/fakePool.ts");
  let ytFails = false;
  const { pool } = createFakePool([
    { match: /from socialapp\.social_accounts/, reply: () => [{ id: "a1", platform: "bluesky", username: "brand.bsky.social" }] },
    { match: /from socialapp\.youtube_channels/, reply: () => { if (ytFails) throw new Error("relation does not exist"); return [{ id: "y1", platform: "youtube", username: "Brand TV" }]; } },
    { match: /select distinct t\.platform/, reply: () => [{ platform: "bluesky" }, { platform: "youtube" }] },
  ]);
  const restore = installFakePool(pool);
  try {
    const { getInsightsFilters } = await import("./analytics.ts");
    const all = await getInsightsFilters("u1");
    assert.deepEqual(all.channels.map((c) => c.id), ["a1", "y1"]);
    assert.deepEqual(all.platforms, ["bluesky", "youtube"]);
    ytFails = true;
    assert.deepEqual((await getInsightsFilters("u1")).channels.map((c) => c.id), ["a1"]);
  } finally {
    restore();
  }
});

test("getGrowthSnapshots leaves out disconnected accounts", async () => {
  const { createFakePool, installFakePool } = await import("../test-utils/fakePool.ts");
  const { pool, calls } = createFakePool([{ match: /account_snapshots/, reply: () => [] }]);
  const restore = installFakePool(pool);
  try {
    const { getGrowthSnapshots } = await import("./analytics.ts");
    await getGrowthSnapshots("u1", 7);
  } finally {
    restore();
  }
  assert.match(calls[0]!.sql, /exists \(select 1 from socialapp\.social_accounts a where a\.id = account_id and a\.status <> 'disconnected'\)/);
});

test("totalLinkClicks counts an Auto-DM shared by several posts once", async () => {
  const { totalLinkClicks } = await import("./analytics.ts");
  const row = (linkClicks: number, ruleId?: string, ruleClicks?: number) =>
    ({ id: "x", caption: "", publishedAt: null, platforms: [], reach: null, impressions: null, likes: null, comments: null, saved: null, linkClicks, ruleId, ruleClicks });
  assert.equal(totalLinkClicks([row(12, "r1", 10), row(7, "r1", 7), row(3, "r2", 3), row(4)]), 10 + 2 + 3 + 4);
});
