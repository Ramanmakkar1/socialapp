// Regression tests for the 2026-12-26 publishing audit: queue slots, accounts, media references,
// retries and error classification, each through the function the app calls.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { json, mockFetch, noSleep } from "../test-utils/mockFetch.ts";
import { heldPicks, pickedCaptionMax } from "./accountChoices.ts";
import { canToggleNetwork, threadsImageWarning } from "./composerDraft.ts";
import { publishToFacebookPage } from "./facebookPublish.ts";
import { deleteAssets } from "./mediaLibrary.ts";
import { releasePostMedia } from "./mediaLifecycle.ts";
import type { NetAccount } from "./networks/common.ts";
import { publishToLinkedIn } from "./networks/linkedin.ts";
import { DUPLICATE_POST_SQL, sharePostNow } from "./postMutations.ts";
import { classifyPublishError } from "./publishErrors.ts";
import { parseYtMetadata, publishToInstagram, publishToYouTube, recoverStuckPublishing } from "./publisher.ts";
import { nextRetryDelayMs } from "./publishRetry.ts";
import { scheduleNextOccurrence } from "./repeatPostsDb.ts";
import { savePostForUser, type SavePostInput } from "./savePost.ts";
import { threadPartLimit, threadPartsError } from "./threadParts.ts";
import { publishToThreads } from "./threadsPublish.ts";

const U = "11111111-1111-4111-8111-111111111111";
const POST = "33333333-3333-4333-8333-333333333333";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const DAY = 86_400_000;

async function withPool<T>(handlers: FakeHandler[], run: (calls: { sql: string; params: unknown[] }[]) => Promise<T>): Promise<T> {
  const { pool, calls } = createFakePool(handlers);
  const restore = installFakePool(pool);
  try {
    return await run(calls);
  } finally {
    restore();
  }
}

/** savePostForUser against an in-memory workspace: connected default account A, three slots a day. */
function workspace() {
  const posts: { scheduled_at: Date }[] = [];
  const targets: unknown[][] = [];
  const handlers: FakeHandler[] = [
    { match: /posting_schedules/, reply: () => ["instagram", "youtube", "mastodon"].map((platform) => ({ platform, timezone: "UTC", days: [1, 2, 3, 4, 5, 6, 7], times: ["09:00", "12:00", "18:00"] })) },
    { match: /^select scheduled_at from socialapp\.scheduled_posts/, reply: () => posts },
    { match: /maxChars/, reply: (p) => [{ id: A, max: 500 }, { id: B, max: 5000 }].filter((r) => !p[1] || (p[1] as string[]).includes(r.id)) },
    { match: /count\(\*\)::int as n from socialapp\.scheduled_posts/, reply: () => [{ n: 0 }] },
    { match: /^select id from socialapp\.(social_accounts|youtube_channels) .*= any\(/, reply: (p) => (p.find(Array.isArray) as string[]).map((id) => ({ id })) },
    { match: /^select id from socialapp\.(social_accounts|youtube_channels) .* limit 1$/, reply: () => [{ id: A }] },
    { match: /information_schema/, reply: () => [{ exists: true }] },
    { match: /^insert into scheduled_posts/, reply: (p) => { posts.push({ scheduled_at: p[2] as Date }); return [{ id: POST }]; } },
    { match: /^insert into post_targets/, reply: (p) => { targets.push(p); return [{ id: "t" }]; } },
  ];
  return { posts, targets, handlers };
}

const input = (over: Partial<SavePostInput>): SavePostInput => ({ caption: "Hello", platforms: ["instagram"], overrides: {}, scheduledAt: null, mode: "queue", mediaUrls: ["https://ex.com/a.jpg"], ...over });

test("Add to queue: each post gets its own slot", async () => {
  const w = workspace();
  await withPool(w.handlers, async () => {
    for (let i = 0; i < 4; i += 1) assert.equal((await savePostForUser(U, input({}))).ok, true);
  });
  const times = w.posts.map((p) => p.scheduled_at.getTime());
  assert.equal(new Set(times).size, 4);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test("Add to queue: more posts than three weeks of slots still find a free one", async () => {
  const w = workspace();
  await withPool(w.handlers, async () => {
    for (let i = 0; i < 70; i += 1) assert.equal((await savePostForUser(U, input({}))).ok, true, String(i));
  });
  assert.equal(new Set(w.posts.map((p) => p.scheduled_at.getTime())).size, 70);
});

test("Add to queue checks media like scheduling does (Instagram image, Story file, YouTube video)", async () => {
  const w = workspace();
  await withPool(w.handlers, async () => {
    const noMedia = await savePostForUser(U, input({ mediaUrls: [] }));
    assert.match(noMedia.ok ? "" : noMedia.error, /Instagram posts need an image or video/);
    const story = await savePostForUser(U, input({ mediaUrls: [], igFormat: "story" }));
    assert.match(story.ok ? "" : story.error, /need an image or video/);
    const yt = await savePostForUser(U, input({ platforms: ["youtube"], ytTitle: "T", ytMadeForKids: false }));
    assert.match(yt.ok ? "" : yt.error, /YouTube posts need a video/);
  });
  assert.equal(w.posts.length, 0);
});

test("scheduling without a picked account stores the default account, so a later connection can't get the post; a draft leaves it open", async () => {
  const w = workspace();
  await withPool(w.handlers, async () => {
    await savePostForUser(U, input({ mode: "schedule", scheduledAt: new Date(Date.now() + DAY).toISOString() }));
    await savePostForUser(U, input({ mode: "schedule", scheduledAt: new Date(Date.now() + DAY).toISOString(), platforms: ["youtube"], ytTitle: "T", ytMadeForKids: false, mediaUrls: ["https://ex.com/a.mp4"] }));
    await savePostForUser(U, input({ mode: "draft" }));
  });
  assert.deepEqual(w.targets.map((t) => t.slice(-3)), [[A, null, true], [null, A, true], [null, null, false]]);
});

test("Mastodon's character limit comes from the picked account, the strictest one when several are picked", async () => {
  const w = workspace();
  const save = (accounts?: Record<string, string[]>) => savePostForUser(U, input({ platforms: ["mastodon"], mediaUrls: [], caption: "a".repeat(2000), ...(accounts ? { accounts } : {}) }));
  await withPool(w.handlers, async () => {
    assert.equal((await save({ mastodon: [B] })).ok, true);
    assert.equal((await save({ mastodon: [A, B] })).ok, false);
    assert.equal((await save()).ok, false, "none picked = the default (oldest) account");
  });
  assert.equal(pickedCaptionMax([A, B], { [A]: 500, [B]: 5000 }), 500);
  assert.equal(pickedCaptionMax(undefined, { [A]: 500 }), undefined);
});

test("editing keeps an account that is not connected any more instead of moving the post to another one", () => {
  assert.deepEqual(heldPicks({}, { x: [B] }), { x: [B] }, "one account left: no picker, the saved one is sent back");
  const two = { x: [{ id: A, name: "@a" }, { id: "c", name: "@c" }] };
  assert.deepEqual(heldPicks(two, { x: [B] }), { x: [B] });
  assert.deepEqual(heldPicks(two, { x: [A] }), {}, "a connected pick is shown by the picker as usual");
  assert.deepEqual(heldPicks(two, undefined), {});
  assert.equal(canToggleNetwork(false, true), true, "a network that is not connected any more can be unticked");
  assert.equal(canToggleNetwork(false, false), false);
});

test("the composer and its page use the saved YouTube fields and accounts", () => {
  const read = (f: string) => readFileSync(path.join(process.cwd(), "src/app/app/publish", f), "utf8");
  assert.match(read("page.tsx"), /select yt_metadata from post_targets where post_id = p\.id and platform = 'youtube'/);
  assert.match(read("page.tsx"), /youtube: row\.youtube/);
  const composer = read("Composer.tsx");
  assert.match(composer, /youtubeFieldsFromDraft\(initialDraft\?\.youtube\)/);
  for (const field of ["title", "tags", "privacy", "shorts", "madeForKids"]) assert.ok(composer.includes(`(initYouTube.${field})`), field);
  assert.match(composer, /held\[p\] \? held\[p\]/);
});

test("Threads: a post with several images warns that only the first goes out", () => {
  assert.match(threadsImageWarning(true, 3) ?? "", /only the first image/);
  assert.equal(threadsImageWarning(true, 1), null);
  assert.equal(threadsImageWarning(false, 3), null);
});

test("LinkedIn thread parts are comments: 1,250 characters, not the 3,000 of a post", () => {
  const part = (n: number) => [{ text: "a".repeat(n), media: [], delayMinutes: 0 }];
  assert.match(threadPartsError(["linkedin"], part(1251)) ?? "", /1,250/);
  assert.equal(threadPartsError(["linkedin"], part(1250)), null);
  assert.deepEqual(threadPartLimit(["linkedin"]), { max: 1250, platform: "linkedin" });
});

test("YouTube: quota and upload-limit refusals keep their reason and are retried later", async () => {
  for (const reason of ["quotaExceeded", "uploadLimitExceeded"]) {
    const m = mockFetch([
      { match: /cdn\.example/, reply: () => new Response("bytes") },
      { match: /upload\/youtube/, reply: () => json({ error: { code: 403, message: "You have reached a limit.", errors: [{ reason }] } }, 403) },
    ]);
    const out = await publishToYouTube({ channelId: "c", refreshToken: "r", videoUrl: "https://cdn.example/a.mp4", meta: parseYtMetadata({ title: "T" }), fetchImpl: m.fetchImpl, refreshAccessToken: async () => "tok" });
    assert.ok(!out.ok && !out.tokenDead);
    const c = classifyPublishError("youtube", out.ok ? "" : out.error);
    assert.equal(c.kind, "rate_limit", reason);
    assert.notEqual(nextRetryDelayMs(c.kind, 0), null);
  }
});

test("Meta's error_subcode reaches the classifier (Instagram, Facebook, Threads)", async () => {
  const refuse = (error_subcode: number) => mockFetch([{ match: /./, reply: () => json({ error: { message: "Request refused", code: 9, error_subcode } }, 400) }]).fetchImpl;
  const img = [{ type: "image", url: "https://cdn.example/a.jpg" }];
  const ig = await publishToInstagram("https://graph.example", "1", "tok-1", img, "hi", "feed", refuse(2207042), noSleep);
  assert.equal(classifyPublishError("instagram", ig.ok ? "" : ig.error).kind, "rate_limit");
  const fb = await publishToFacebookPage("1", "tok-1", "hi", [], refuse(1390008));
  assert.equal(classifyPublishError("facebook", fb.ok ? "" : fb.error).kind, "rate_limit");
  const th = await publishToThreads({ threadsUserId: "1", accessToken: "tok-1", text: "hi", fetchImpl: refuse(4279009), sleep: noSleep });
  assert.equal(classifyPublishError("threads", th.ok ? "" : th.error).kind, "retry");
});

test("LinkedIn: a rate limit or outage on the image upload is retried", async () => {
  const account = { id: "a", platform: "linkedin", externalId: "p", username: null, accessToken: "tok-1", refreshToken: "", tokenExpiresAt: null, meta: {}, secret: {} } as NetAccount;
  for (const [status, kind] of [[429, "rate_limit"], [503, "retry"]] as const) {
    const m = mockFetch([
      { match: /cdn\.example/, reply: () => new Response("img", { headers: { "content-type": "image/jpeg" } }) },
      { match: /initializeUpload/, reply: () => json({ message: "Resource level throttle" }, status) },
    ]);
    const out = await publishToLinkedIn({ account, text: "hi", media: [{ type: "image", url: "https://cdn.example/a.jpg" }], options: {}, fetchImpl: m.fetchImpl });
    assert.ok(!out.ok);
    assert.equal(classifyPublishError("linkedin", out.error, out).kind, kind);
  }
});

test("Share now on a repeating post: the series keeps its planned day and time", async () => {
  // Planned for a Monday 09:00, shared the Thursday before.
  const planned = new Date(Date.UTC(2099, 0, 5, 9, 0));
  const shared = new Date(Date.UTC(2099, 0, 1, 15, 43));
  let nextAt: Date | null = null;
  let copySql = "";
  await withPool([
    { match: /select p\.user_id, p\.scheduled_at, p\.repeat_rule/, reply: () => [{ user_id: U, scheduled_at: shared, series_at: planned.toISOString(), repeat_rule: { every: "week", seriesAt: planned.toISOString() }, root_id: POST, timezone: null }] },
    { match: /as done/, reply: () => [{ done: 1, first_at: planned }] },
    { match: /count\(\*\)::int as n/, reply: () => [{ n: 0 }] },
    { match: /set repeat_spawned_at/, reply: () => [{ id: POST }] },
    { match: /insert into socialapp\.scheduled_posts/, reply: (p, sql) => { nextAt = p[1] as Date; copySql = sql; return [{ id: "next" }]; } },
    { match: /insert into socialapp\.post_targets/, reply: () => [] },
  ], () => scheduleNextOccurrence(POST));
  assert.equal((nextAt as Date | null)?.toISOString(), "2099-01-12T09:00:00.000Z");
  assert.match(copySql, /repeat_rule - 'seriesAt'/, "the next post does not inherit the remembered time");

  await withPool([
    { match: /^select p\.status/, reply: () => [{ status: "scheduled", scheduled_at: planned, publishing: false, published: false, started: false }] },
    { match: /^update socialapp\.scheduled_posts p set scheduled_at = now\(\)/, reply: () => [{ id: POST }] },
  ], async (calls) => {
    assert.deepEqual(await sharePostNow(POST, U), { ok: true });
    assert.match(calls.at(-1)!.sql, /jsonb_build_object\('seriesAt', p\.scheduled_at\) \|\| p\.repeat_rule/);
  });
});

test("Duplicate copies the thread, tags and link shortening, not the time or the repeat", () => {
  for (const column of ["tags", "thread", "shorten_links"]) assert.equal(DUPLICATE_POST_SQL.split(column).length - 1, 2, column);
  assert.doesNotMatch(DUPLICATE_POST_SQL, /repeat_rule/);
});

test("an interrupted publish names no particular network, and a PeerTube upload gets longer than its 30-minute limit", async () => {
  await withPool([{ match: /set status='failed'/, reply: () => [] }], async (calls) => {
    await recoverStuckPublishing();
    const [message, staleMs, peertubeMs] = calls[0].params as [string, number, number];
    assert.doesNotMatch(message, /Instagram/);
    assert.equal(staleMs, 20 * 60_000);
    assert.ok(peertubeMs > 30 * 60_000);
    assert.match(calls[0].sql, /when t\.platform='peertube' then greatest\(\$2::int, \$3::int\)/);
  });
});

test("a published YouTube video without its own poster shows YouTube's thumbnail", async () => {
  let media: { thumb?: string }[] = [];
  await withPool([
    { match: /^select user_id, status, media, media_released_at/, reply: () => [{ user_id: U, status: "published", media: [{ type: "video", url: `https://poskoo.com/api/media/${U}/${A}.mp4?exp=1&sig=x` }], media_released_at: null }] },
    { match: /^select platform, status, published_at/, reply: () => [{ platform: "youtube", status: "published", published_at: new Date(), media_hold_until: null, external_post_id: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }] },
    { match: /^update socialapp\.scheduled_posts set media=/, reply: (p) => { media = JSON.parse(String(p[1])); return []; } },
    { match: /media_assets/, reply: () => [] },
  ], () => releasePostMedia(POST));
  assert.equal(media[0]?.thumb, "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
});

test("deleting a library file keeps it on disk while a thread part still needs it", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "poskoo-media-"));
  const previous = process.env.MEDIA_STORAGE_DIR;
  process.env.MEDIA_STORAGE_DIR = dir;
  try {
    const key = `${U}/${A}.jpg`;
    const file = path.join(dir, U, `${A}.jpg`);
    const asset = { id: B, storage_key: key, thumb_key: null, kind: "image", mime: "image/jpeg", bytes: 3, original_name: "a.jpg", created_at: new Date().toISOString() };
    const part = JSON.stringify([{ type: "image", url: `https://poskoo.com/api/media/${key}?exp=1&sig=x` }]);
    const run = (needed: RegExp | null) => withPool([
      { match: /^select \* from socialapp\.media_assets/, reply: () => [asset] },
      { match: /^update socialapp\.media_assets set deleted_at/, reply: () => [{ storage_key: key, thumb_key: null }] },
      { match: (sql) => needed !== null && needed.test(sql), reply: () => [{ t: part }] },
      { match: /./, reply: () => [] },
    ], () => deleteAssets(U, [B], () => true, "https://poskoo.com"));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "img");
    await run(/post_target_followups f .* f\.status in \('pending','publishing'\)/);
    assert.ok(existsSync(file), "a part still to be sent, also after the main post went out");
    await run(/sp\.thread::text as t .* sp\.status <> 'published'/);
    assert.ok(existsSync(file), "a part kept on a draft");
    await run(null);
    assert.ok(!existsSync(file));
  } finally {
    if (previous === undefined) delete process.env.MEDIA_STORAGE_DIR;
    else process.env.MEDIA_STORAGE_DIR = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
