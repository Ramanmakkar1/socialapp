// Double-post guard for the networks that publish in steps (Instagram, Facebook, Threads): an
// unclear answer (500 / 502 / 504 or none) to the request that CREATES the post is never sent
// again automatically; the same answer on an earlier step (container, unpublished album photo)
// still retries. Plus: GBP / TikTok keep the HTTP status, Threads 429 is a rate limit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { json, mockFetch, noSleep } from "../test-utils/mockFetch.ts";
import { publishToFacebookPage } from "./facebookPublish.ts";
import type { NetAccount } from "./networks/common.ts";
import { publishToGbp } from "./networks/gbp.ts";
import { publishToTikTok } from "./networks/tiktok.ts";
import { classifyPublishError, isUnconfirmedStatus } from "./publishErrors.ts";
import { publishToInstagram } from "./publisher.ts";
import { nextRetryDelayMs } from "./publishRetry.ts";
import { publishToThreads } from "./threadsPublish.ts";

const TOKEN = "TOKEN-SECRET-9";
const IG = "https://graph.facebook.com/v23.0";
const IMG = [{ type: "image", url: "https://cdn.example/a.jpg" }];
const metaErr = (status: number, message = "An unknown error occurred", code = 1) => json({ error: { message, code } }, status);
const drop = () => {
  throw new TypeError("fetch failed");
};
const isRetried = (platform: string, error: string, hints: Parameters<typeof classifyPublishError>[2]) =>
  nextRetryDelayMs(classifyPublishError(platform, error, hints).kind, 0) !== null;

test("which statuses leave the post-creating call unconfirmed", () => {
  for (const s of [0, 500, 502, 504, 520]) assert.equal(isUnconfirmedStatus(s), true, String(s));
  for (const s of [200, 400, 401, 429, 503]) assert.equal(isUnconfirmedStatus(s), false, String(s));
});

test("classifier: unconfirmed wins over every text rule and is never auto-retried", () => {
  // Without the flag these texts are a safe "retry" (Meta's temporary-error rules).
  for (const p of ["instagram", "facebook", "threads"]) {
    for (const raw of ["HTTP 500: An unknown error occurred", "(#2) Service temporarily unavailable", "(#1) Sorry, something went wrong", "network: fetch failed"]) {
      const c = classifyPublishError(p, raw, { unconfirmed: true });
      assert.equal(c.kind, "ambiguous", `${p}: ${raw}`);
      assert.equal(nextRetryDelayMs(c.kind, 0), null);
      assert.match(c.message, /may or may not be live.*Retry only if the post isn't there/);
      assert.equal(c.raw, raw);
    }
    assert.equal(classifyPublishError(p, "HTTP 500: An unknown error occurred").kind, "retry", p);
  }
  assert.match(classifyPublishError("facebook", "x", { unconfirmed: true }).message, /^Facebook did not confirm/);
});

test("Instagram: 5xx / no answer on media_publish is unconfirmed; on the container it retries", async () => {
  const container = { match: /POST .*\/17890\/media$/, reply: () => json({ id: "c1" }) };
  const ready = { match: /GET .*\/c1\?fields=status_code$/, reply: () => json({ status_code: "FINISHED" }) };
  for (const reply of [() => metaErr(500), () => metaErr(502), () => metaErr(504), drop]) {
    const m = mockFetch([container, ready, { match: /media_publish/, reply }]);
    const out = await publishToInstagram(IG, "17890", TOKEN, IMG, "hi", "feed", m.fetchImpl, noSleep);
    assert.equal(out.ok, false);
    if (out.ok) continue;
    assert.equal(out.unconfirmed, true);
    assert.equal(isRetried("instagram", out.error, { unconfirmed: out.unconfirmed }), false);
    // Sent once: the publish call is never repeated inside the run either.
    assert.equal(m.calls.filter((c) => c.url.includes("media_publish")).length, 1);
    assert.ok(!out.error.includes(TOKEN));
  }
  // 503 = refused before doing anything, 4xx = refused: both are clear answers.
  for (const [status, retried] of [[503, true], [400, false]] as const) {
    const m = mockFetch([container, ready, { match: /media_publish/, reply: () => metaErr(status, status === 503 ? "Service Unavailable" : "Invalid parameter", 100) }]);
    const out = await publishToInstagram(IG, "17890", TOKEN, IMG, "hi", "feed", m.fetchImpl, noSleep);
    assert.equal(out.ok, false);
    if (out.ok) continue;
    assert.equal(out.unconfirmed, undefined);
    assert.equal(isRetried("instagram", out.error, { unconfirmed: out.unconfirmed }), retried, String(status));
  }
  // The container step posts nothing: a 500 there may retry.
  const early = mockFetch([{ match: /\/17890\/media$/, reply: () => metaErr(500) }]);
  const out = await publishToInstagram(IG, "17890", TOKEN, IMG, "hi", "feed", early.fetchImpl, noSleep);
  assert.equal(out.ok, false);
  if (!out.ok) {
    assert.equal(out.unconfirmed, undefined);
    assert.equal(isRetried("instagram", out.error, { unconfirmed: out.unconfirmed }), true);
  }
});

test("Instagram: every container (image, image story, carousel slides and parent) is FINISHED before media_publish", async () => {
  const two = [...IMG, { type: "image", url: "https://cdn.example/b.jpg" }];
  const cases: [string, unknown, "feed" | "story", string[]][] = [
    ["image", IMG, "feed", ["c0"]],
    ["image story", IMG, "story", ["c0"]],
    ["carousel", two, "feed", ["c0", "c1", "c2"]],
  ];
  for (const [name, media, format, containers] of cases) {
    const polls = new Map<string, number>();
    const m = mockFetch([
      { match: /POST .*\/17890\/media$/, reply: (_c, n) => json({ id: `c${n}` }) },
      {
        match: /GET .*fields=status_code$/,
        reply: (c) => {
          const id = new URL(c.url).pathname.split("/").pop()!;
          const n = polls.get(id) ?? 0;
          polls.set(id, n + 1);
          // Not ready, then a dropped status check, then ready.
          if (n === 1) return drop();
          return json({ status_code: n === 0 ? "IN_PROGRESS" : "FINISHED" });
        },
      },
      { match: /media_publish/, reply: () => json({ id: "post-1" }) },
    ]);
    const out = await publishToInstagram(IG, "17890", TOKEN, media, "hi", format, m.fetchImpl, noSleep);
    assert.deepEqual(out, { ok: true, externalPostId: "post-1" }, name);
    assert.deepEqual([...polls.keys()], containers, name);
    assert.ok([...polls.values()].every((n) => n === 3), name);
    assert.match(m.calls.at(-1)!.url, /media_publish$/, name);
  }
});

test("Instagram: a container that never gets ready is not published, says so neutrally and retries", async () => {
  const two = [...IMG, { type: "image", url: "https://cdn.example/b.jpg" }];
  for (const media of [IMG, two]) {
    let waits = 0;
    const m = mockFetch([
      { match: /\/17890\/media$/, reply: (_c, n) => json({ id: `c${n}` }) },
      { match: /status_code/, reply: () => json({ status_code: "IN_PROGRESS" }) },
    ]);
    const out = await publishToInstagram(IG, "17890", TOKEN, media, "hi", "feed", m.fetchImpl, async () => void (waits += 1));
    assert.equal(waits, 23);
    assert.equal(m.calls.some((c) => c.url.includes("media_publish")), false);
    assert.equal(out.ok, false);
    if (out.ok) continue;
    assert.match(out.error, /still processing the media/);
    assert.equal(isRetried("instagram", out.error, { unconfirmed: out.unconfirmed }), true);
  }
});

test("Instagram: 'Media ID is not available' published nothing, so it retries; an unclear answer with that text never does", async () => {
  const run = (status: number) =>
    publishToInstagram(IG, "17890", TOKEN, IMG, "hi", "feed", mockFetch([
      { match: /\/17890\/media$/, reply: () => json({ id: "c1" }) },
      { match: /status_code/, reply: () => json({ status_code: "FINISHED" }) },
      { match: /media_publish/, reply: () => metaErr(status, "Media ID is not available", 9007) },
    ]).fetchImpl, noSleep);
  for (const [status, retried] of [[400, true], [500, false]] as const) {
    const out = await run(status);
    assert.equal(out.ok, false);
    if (out.ok) continue;
    assert.equal(out.error, `HTTP ${status}: Media ID is not available`);
    assert.equal(isRetried("instagram", out.error, { unconfirmed: out.unconfirmed }), retried, String(status));
  }
});

test("Facebook: every call that creates the Page post is guarded (feed, photo, album feed, video)", async () => {
  const cases: [string, unknown, RegExp][] = [
    ["text", [], /\/feed$/],
    ["photo", IMG, /\/photos$/],
    ["video", [{ type: "video", url: "https://cdn.example/v.mp4" }], /\/videos$/],
  ];
  for (const [name, media, final] of cases) {
    for (const reply of [() => metaErr(500), drop]) {
      const m = mockFetch([{ match: (url) => final.test(url), reply }]);
      const out = await publishToFacebookPage("page1", TOKEN, "hello", media, m.fetchImpl);
      assert.equal(out.ok, false, name);
      if (out.ok) continue;
      assert.equal(out.unconfirmed, true, name);
      assert.equal(isRetried("facebook", out.error, out), false, name);
      assert.equal(m.calls.length, 1);
    }
    const refused = mockFetch([{ match: (url) => final.test(url), reply: () => metaErr(503, "Service Unavailable", 2) }]);
    const out = await publishToFacebookPage("page1", TOKEN, "hello", media, refused.fetchImpl);
    assert.equal(out.ok, false);
    if (!out.ok) {
      assert.equal(out.unconfirmed, undefined, name);
      assert.equal(out.status, 503);
      assert.equal(isRetried("facebook", out.error, { tokenDead: out.tokenDead, unconfirmed: out.unconfirmed }), true, name);
    }
  }
});

test("Facebook album: a 500 on an unpublished photo retries, on the final feed post it is unconfirmed", async () => {
  const two = [...IMG, { type: "image", url: "https://cdn.example/b.jpg" }];
  const early = mockFetch([{ match: /\/photos$/, reply: () => metaErr(500) }]);
  const a = await publishToFacebookPage("page1", TOKEN, "hello", two, early.fetchImpl);
  assert.equal(a.ok, false);
  if (!a.ok) {
    assert.equal(a.unconfirmed, undefined);
    assert.equal(isRetried("facebook", a.error, { tokenDead: a.tokenDead, unconfirmed: a.unconfirmed }), true);
  }
  const dropped = mockFetch([{ match: /\/photos$/, reply: drop }]);
  const d = await publishToFacebookPage("page1", TOKEN, "hello", two, dropped.fetchImpl);
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.unconfirmed, undefined);

  const late = mockFetch([
    { match: /\/photos$/, reply: (_c, n) => json({ id: `ph${n}` }) },
    { match: /\/feed$/, reply: () => metaErr(502) },
  ]);
  const b = await publishToFacebookPage("page1", TOKEN, "hello", two, late.fetchImpl);
  assert.equal(b.ok, false);
  if (!b.ok) {
    assert.equal(b.unconfirmed, true);
    assert.equal(isRetried("facebook", b.error, b), false);
  }
  assert.equal(late.calls.filter((c) => c.url.endsWith("/feed")).length, 1);
});

test("Threads: threads_publish 5xx / no answer is unconfirmed; the container step stays retryable", async () => {
  const container = { match: /\/tuser\/threads$/, reply: () => json({ id: "c1" }) };
  for (const reply of [() => metaErr(500), drop]) {
    const m = mockFetch([container, { match: /threads_publish/, reply }]);
    const out = await publishToThreads({ threadsUserId: "tuser", accessToken: TOKEN, text: "hi", fetchImpl: m.fetchImpl, sleep: noSleep });
    assert.equal(out.ok, false);
    if (out.ok) continue;
    assert.equal(out.unconfirmed, true);
    assert.equal(out.retryable, false);
    assert.equal(isRetried("threads", out.error, { unconfirmed: out.unconfirmed }), false);
    assert.equal(m.calls.filter((c) => c.url.includes("threads_publish")).length, 1);
  }
  const refused = mockFetch([container, { match: /threads_publish/, reply: () => metaErr(503, "Service Unavailable", 2) }]);
  const r = await publishToThreads({ threadsUserId: "tuser", accessToken: TOKEN, text: "hi", fetchImpl: refused.fetchImpl, sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.unconfirmed, undefined);
    assert.equal(r.retryable, true);
  }
  const early = mockFetch([{ match: /\/tuser\/threads$/, reply: () => metaErr(500) }]);
  const e = await publishToThreads({ threadsUserId: "tuser", accessToken: TOKEN, text: "hi", fetchImpl: early.fetchImpl, sleep: noSleep });
  assert.equal(e.ok, false);
  if (!e.ok) {
    assert.equal(e.unconfirmed, undefined);
    assert.equal(e.retryable, true);
  }
  const noAnswer = mockFetch([{ match: /\/tuser\/threads$/, reply: drop }]);
  const n = await publishToThreads({ threadsUserId: "tuser", accessToken: TOKEN, text: "hi", fetchImpl: noAnswer.fetchImpl, sleep: noSleep });
  assert.equal(n.ok, false);
  if (!n.ok) assert.equal(n.unconfirmed, undefined);
});

test("Threads 429 is a rate limit (1 h, doubling), not a 10-minute retry", async () => {
  for (const reply of [() => json({ error: { message: "Too many calls" } }, 429), () => new Response("slow down", { status: 429 })]) {
    const m = mockFetch([{ match: /\/tuser\/threads$/, reply }]);
    const out = await publishToThreads({ threadsUserId: "tuser", accessToken: TOKEN, text: "hi", fetchImpl: m.fetchImpl, sleep: noSleep });
    assert.equal(out.ok, false);
    if (out.ok) continue;
    assert.equal(out.status, 429);
    // What the Threads loop in publisher.ts passes on.
    const c = classifyPublishError("threads", out.error, { status: out.status === 429 ? 429 : undefined });
    assert.equal(c.kind, "rate_limit");
    assert.equal(nextRetryDelayMs(c.kind, 0), 60 * 60 * 1000);
  }
});

const gbpAccount: NetAccount = { id: "a1", platform: "gbp", externalId: "locations/9", username: "Cafe", accessToken: TOKEN, refreshToken: "", tokenExpiresAt: null, meta: { account: "accounts/123" }, secret: {} };

test("Google Business Profile keeps the HTTP status: 503 retries, 500 and a dropped connection never do", async () => {
  const run = async (reply: () => Response) => publishToGbp({ account: gbpAccount, text: "x", media: [], options: {}, fetchImpl: mockFetch([{ match: /localPosts/, reply }]).fetchImpl });
  const busy = await run(() => new Response("", { status: 503 }));
  assert.equal(busy.ok, false);
  if (!busy.ok) {
    assert.equal(busy.status, 503);
    assert.equal(classifyPublishError("gbp", busy.error, busy).kind, "retry");
  }
  const boom = await run(() => new Response("", { status: 500 }));
  assert.equal(boom.ok, false);
  if (!boom.ok) assert.equal(classifyPublishError("gbp", boom.error, boom).kind, "ambiguous");
  const gone = await run(drop);
  assert.equal(gone.ok, false);
  if (!gone.ok) {
    assert.equal(gone.status, 0);
    assert.equal(classifyPublishError("gbp", gone.error, gone).kind, "ambiguous");
  }
  const quota = await run(() => json({ error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } }, 429));
  assert.equal(quota.ok, false);
  if (!quota.ok) assert.equal(classifyPublishError("gbp", quota.error, quota).kind, "rate_limit");
});

const ttAccount: NetAccount = { id: "t1", platform: "tiktok", externalId: "open1", username: "brew", accessToken: TOKEN, refreshToken: "r", tokenExpiresAt: null, meta: {}, secret: {} };
const ttOptions = { privacyLevel: "SELF_ONLY", allowComment: true, allowDuet: false, allowStitch: false, commercial: false, consent: true };
const ttVideo = [{ type: "video" as const, url: "https://poskoo.com/api/media/u/v.mp4" }];
const creator = { data: { creator_nickname: "Brew", creator_username: "brew", privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"], max_video_post_duration_sec: 600 }, error: { code: "ok" } };

test("TikTok keeps the HTTP status of a bare 5xx: 503 retries, 500 never; its own codes still classify by name", async () => {
  const run = (routes: Parameters<typeof mockFetch>[0]) => publishToTikTok({ account: ttAccount, text: "x", media: ttVideo, options: ttOptions, fetchImpl: mockFetch(routes).fetchImpl, sleep: noSleep });
  const busy = await run([{ match: /creator_info/, reply: () => new Response("", { status: 503 }) }]);
  assert.equal(busy.ok, false);
  if (!busy.ok) {
    assert.equal(busy.status, 503);
    assert.equal(classifyPublishError("tiktok", busy.error, busy).kind, "retry");
  }
  // The init call creates the post job: 503 retries, 500 does not.
  for (const [status, kind] of [[503, "retry"], [500, "ambiguous"]] as const) {
    const out = await run([
      { match: /creator_info/, reply: () => json(creator) },
      { match: /video\/init/, reply: () => new Response("", { status }) },
    ]);
    assert.equal(out.ok, false);
    if (!out.ok) assert.equal(classifyPublishError("tiktok", out.error, out).kind, kind, String(status));
  }
  const limited = await run([
    { match: /creator_info/, reply: () => json(creator) },
    { match: /video\/init/, reply: () => json({ error: { code: "spam_risk_too_many_posts", message: "cap" } }, 403) },
  ]);
  assert.equal(limited.ok, false);
  if (!limited.ok) {
    assert.equal(limited.status, undefined);
    assert.equal(classifyPublishError("tiktok", limited.error, limited).kind, "rate_limit");
  }
});
