// Replies (thread parts / comments) and per-post stats for X, LinkedIn, Pinterest, Threads, Facebook
// and YouTube: request shape against mocked fetch, plus parse tests on recorded-style answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyJson, json, mockFetch } from "../../test-utils/mockFetch.ts";
import { commentOnFacebookPost, fetchFacebookPostInsights, parseFacebookPostInsights } from "../facebookPublish.ts";
import { buildThreadsContainerParams, fetchThreadsInsights, parseThreadsInsights, publishToThreads } from "../threadsPublish.ts";
import { fetchYouTubeVideoStats, parseYouTubeVideoStats, youtubeVideoId } from "../youtubeAuth.ts";
import { classifyPublishError } from "../publishErrors.ts";
import type { NetAccount, NetworkId, PublishInput } from "./common.ts";
import { InsightsHttpError } from "./http.ts";
import { commentOnLinkedIn, linkedinInsights, linkedinPostUrn, parseLinkedInShareStats, parseLinkedInSocialActions } from "./linkedin.ts";
import { parsePinterestAnalytics, pinterestInsights, pinterestPinId } from "./pinterest.ts";
import { parseXMetrics, publishToX, replyOnX, xInsights, xPostId, xResetNote } from "./x.ts";

const TOKEN = "TOKEN-SECRET-123";

function account(platform: NetworkId, over: Partial<NetAccount> = {}): NetAccount {
  return { id: "a1", platform, externalId: "42", username: "me", accessToken: TOKEN, refreshToken: "", tokenExpiresAt: null, meta: {}, secret: {}, ...over };
}

function input(platform: NetworkId, over: Partial<PublishInput> = {}): PublishInput {
  return { account: account(platform), text: "part two", media: [], options: {}, ...over };
}

// ---- X ---------------------------------------------------------------------------------------------

test("X reply posts with reply.in_reply_to_tweet_id = the previous part", async () => {
  const m = mockFetch([{ match: /POST https:\/\/api\.x\.com\/2\/tweets/, reply: () => json({ data: { id: "222" } }, 201) }]);
  const out = await replyOnX(input("x", { reply: { parentId: "111", rootId: "100" }, fetchImpl: m.fetchImpl }));
  assert.deepEqual(out, { ok: true, id: "222", url: "https://x.com/me/status/222" });
  assert.deepEqual(bodyJson(m.calls[0]), { text: "part two", reply: { in_reply_to_tweet_id: "111" } });
});

test("X reply without a parent never calls X; a root post has no reply field", async () => {
  const none = mockFetch([]);
  const out = await replyOnX(input("x", { fetchImpl: none.fetchImpl }));
  assert.equal(out.ok, false);
  assert.equal(none.calls.length, 0);
  const m = mockFetch([{ match: /2\/tweets/, reply: () => json({ data: { id: "1" } }, 201) }]);
  await publishToX(input("x", { fetchImpl: m.fetchImpl }));
  assert.equal(bodyJson(m.calls[0]).reply, undefined);
});

test("X post failures carry the HTTP status; 429 keeps the reset time from X's headers", async () => {
  const reset = Math.floor(Date.UTC(2026, 11, 18, 10, 15) / 1000);
  const m = mockFetch([{ match: /2\/tweets/, reply: () => json({ title: "Too Many Requests" }, 429, { "x-rate-limit-reset": String(reset) }) }]);
  const out = await publishToX(input("x", { fetchImpl: m.fetchImpl }));
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.status, 429);
  const c = classifyPublishError("x", out.error, out);
  assert.equal(c.kind, "rate_limit");
  assert.equal(c.retryAt?.getTime(), reset * 1000);
  // The daily user cap wins over the 15-minute window.
  assert.match(xResetNote(new Headers({ "x-rate-limit-reset": "100", "x-user-limit-24hour-reset": String(reset) })), /2026-12-18T10:15/);
  // ...but only when it is the one used up: with daily posts left, wait for the 15-minute window.
  assert.match(
    xResetNote(new Headers({ "x-rate-limit-reset": String(reset), "x-rate-limit-remaining": "0", "x-user-limit-24hour-reset": String(reset + 80_000), "x-user-limit-24hour-remaining": "12" })),
    /2026-12-18T10:15/,
  );
  assert.equal(xResetNote(new Headers()), "");

  const dup = mockFetch([{ match: /2\/tweets/, reply: () => json({ detail: "You are not allowed to create a Tweet with duplicate content." }, 403) }]);
  const d = await publishToX(input("x", { fetchImpl: dup.fetchImpl }));
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(classifyPublishError("x", d.error, d).kind, "bad_body");

  const boom = mockFetch([{ match: /2\/tweets/, reply: () => json({ title: "Internal Error" }, 500) }]);
  const b = await publishToX(input("x", { fetchImpl: boom.fetchImpl }));
  assert.equal(b.ok, false);
  // A 500 after the post call may have published: never retried automatically.
  if (!b.ok) assert.equal(classifyPublishError("x", b.error, b).kind, "ambiguous");
});

test("X insights: public_metrics map to the common shape", async () => {
  assert.deepEqual(parseXMetrics({ data: { public_metrics: { impression_count: 900, like_count: 12, reply_count: 3, retweet_count: 2, quote_count: 1, bookmark_count: 4 } } }), {
    impressions: 900,
    likes: 12,
    comments: 3,
    shares: 3,
    saves: 4,
  });
  assert.equal(parseXMetrics({ data: {} }), null);
  const m = mockFetch([{ match: /GET https:\/\/api\.x\.com\/2\/tweets\/555\?tweet\.fields=public_metrics/, reply: () => json({ data: { public_metrics: { like_count: 1 } } }) }]);
  assert.deepEqual(await xInsights(account("x"), "555", m.fetchImpl), { likes: 1 });
  assert.equal(m.calls[0].headers.authorization, `Bearer ${TOKEN}`);
  const gone = mockFetch([{ match: () => true, reply: () => json({}, 404) }]);
  assert.equal(await xInsights(account("x"), "555", gone.fetchImpl), null);
  const limited = mockFetch([{ match: () => true, reply: () => json({ title: `Too Many Requests ${TOKEN}` }, 429) }]);
  await assert.rejects(xInsights(account("x"), "555", limited.fetchImpl), (e: unknown) => e instanceof InsightsHttpError && e.status === 429 && !e.message.includes(TOKEN));
});

// ---- LinkedIn ----------------------------------------------------------------------------------------

test("LinkedIn follow-up = a comment under the root post, as the member", async () => {
  const m = mockFetch([{ match: /POST https:\/\/api\.linkedin\.com\/rest\/socialActions\/urn%3Ali%3Ashare%3A9\/comments/, reply: () => new Response("{}", { status: 201, headers: { "x-restli-id": "urn:li:comment:(urn:li:share:9,77)" } }) }]);
  const out = await commentOnLinkedIn(input("linkedin", { reply: { parentId: "urn:li:comment:1", rootId: "urn:li:share:9" }, fetchImpl: m.fetchImpl }));
  assert.equal(out.ok, true);
  if (out.ok) assert.equal(out.id, "urn:li:comment:(urn:li:share:9,77)");
  assert.deepEqual(bodyJson(m.calls[0]), { actor: "urn:li:person:42", object: "urn:li:share:9", message: { text: "part two" } });
  assert.equal(m.calls[0].headers["x-restli-protocol-version"], "2.0.0");
});

test("LinkedIn comment: media, an empty text or a missing root fail before any call; errors redact the token", async () => {
  const none = mockFetch([]);
  for (const bad of [
    input("linkedin", { reply: { parentId: "", rootId: "" }, fetchImpl: none.fetchImpl }),
    input("linkedin", { reply: { parentId: "urn:li:share:1", rootId: "urn:li:share:1" }, media: [{ type: "image", url: "https://x/y.jpg" }], fetchImpl: none.fetchImpl }),
    input("linkedin", { reply: { parentId: "urn:li:share:1", rootId: "urn:li:share:1" }, text: "  ", fetchImpl: none.fetchImpl }),
  ]) {
    assert.equal((await commentOnLinkedIn(bad)).ok, false);
  }
  assert.equal(none.calls.length, 0);
  const m = mockFetch([{ match: () => true, reply: () => json({ message: `Invalid access token ${TOKEN}` }, 401) }]);
  const out = await commentOnLinkedIn(input("linkedin", { reply: { parentId: "urn:li:share:1", rootId: "urn:li:share:1" }, fetchImpl: m.fetchImpl }));
  assert.equal(out.ok, false);
  if (!out.ok) {
    assert.equal(out.tokenDead, true);
    assert.equal(out.status, 401);
    assert.ok(!out.error.includes(TOKEN));
  }
});

test("LinkedIn insights: social actions for member posts, share statistics for Pages", async () => {
  assert.deepEqual(parseLinkedInSocialActions({ likesSummary: { totalLikes: 7 }, commentsSummary: { aggregatedTotalComments: 2, totalFirstLevelComments: 1 } }), { likes: 7, comments: 2 });
  assert.deepEqual(parseLinkedInShareStats({ elements: [{ totalShareStatistics: { impressionCount: 500, likeCount: 9, commentCount: 1, shareCount: 2, clickCount: 30 } }] }), {
    impressions: 500,
    likes: 9,
    comments: 1,
    shares: 2,
    clicks: 30,
  });
  assert.equal(parseLinkedInShareStats({ elements: [] }), null);
  const m = mockFetch([{ match: /socialActions\/urn%3Ali%3Ashare%3A9$/, reply: () => json({ likesSummary: { totalLikes: 3 }, commentsSummary: { aggregatedTotalComments: 0 } }) }]);
  assert.deepEqual(await linkedinInsights(account("linkedin"), "urn:li:share:9", m.fetchImpl), { likes: 3, comments: 0 });
});

// ---- Pinterest ---------------------------------------------------------------------------------------

test("Pinterest insights: summary metrics over the last 90 days", async () => {
  assert.deepEqual(parsePinterestAnalytics({ all: { summary_metrics: { IMPRESSION: 1000, SAVE: 12, PIN_CLICK: 40, OUTBOUND_CLICK: 8, TOTAL_COMMENTS: 1 } } }), {
    impressions: 1000,
    saves: 12,
    clicks: 8,
    comments: 1,
  });
  assert.equal(parsePinterestAnalytics({}), null);
  const m = mockFetch([{ match: /GET https:\/\/api\.pinterest\.com\/v5\/pins\/909\/analytics\?/, reply: () => json({ all: { summary_metrics: { IMPRESSION: 5 } } }) }]);
  assert.deepEqual(await pinterestInsights(account("pinterest"), "909", m.fetchImpl, new Date("2026-12-18T00:00:00Z")), { impressions: 5 });
  const q = new URL(m.calls[0].url).searchParams;
  assert.equal(q.get("end_date"), "2026-12-18");
  assert.equal(q.get("start_date"), "2026-09-20");
  const denied = mockFetch([{ match: () => true, reply: () => json({ message: "Not authorized: pins:read" }, 403) }]);
  await assert.rejects(pinterestInsights(account("pinterest"), "909", denied.fetchImpl), (e: unknown) => e instanceof InsightsHttpError && e.status === 403);
});

// ---- Threads -----------------------------------------------------------------------------------------

test("Threads reply: the container carries reply_to_id, then threads_publish as usual", async () => {
  assert.equal(buildThreadsContainerParams({ text: "hi", replyToId: "900" }).get("reply_to_id"), "900");
  assert.equal(buildThreadsContainerParams({ text: "hi" }).get("reply_to_id"), null);
  const m = mockFetch([
    { match: /POST https:\/\/graph\.threads\.net\/v1\.0\/7\/threads$/, reply: () => json({ id: "c1" }) },
    { match: /POST https:\/\/graph\.threads\.net\/v1\.0\/7\/threads_publish/, reply: () => json({ id: "t2" }) },
  ]);
  const out = await publishToThreads({ threadsUserId: "7", accessToken: TOKEN, text: "part two", replyToId: "900", fetchImpl: m.fetchImpl, sleep: async () => {} });
  assert.deepEqual(out, { ok: true, id: "t2" });
  assert.equal(new URLSearchParams(String(m.calls[0].body)).get("reply_to_id"), "900");
});

test("Threads errors keep Meta's code and the HTTP status for the classifier", async () => {
  const m = mockFetch([{ match: () => true, reply: () => json({ error: { message: "Application request limit reached", code: 4 } }, 400) }]);
  const out = await publishToThreads({ threadsUserId: "7", accessToken: TOKEN, text: "x", fetchImpl: m.fetchImpl, sleep: async () => {} });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.error, "(#4) Application request limit reached");
  assert.equal(out.status, 400);
  assert.equal(classifyPublishError("threads", out.error).kind, "rate_limit");
});

test("Threads insights: views, likes, replies and reposts+quotes+shares", async () => {
  const body = {
    data: [
      { name: "views", period: "lifetime", values: [{ value: 340 }] },
      { name: "likes", total_value: { value: 20 } },
      { name: "replies", values: [{ value: 4 }] },
      { name: "reposts", values: [{ value: 2 }] },
      { name: "quotes", values: [{ value: 1 }] },
    ],
  };
  assert.deepEqual(parseThreadsInsights(body), { views: 340, likes: 20, comments: 4, shares: 3 });
  assert.equal(parseThreadsInsights({ data: [] }), null);
  const m = mockFetch([{ match: /GET https:\/\/graph\.threads\.net\/v1\.0\/t9\/insights\?metric=views,likes,replies,reposts,quotes,shares/, reply: () => json(body) }]);
  assert.deepEqual(await fetchThreadsInsights(TOKEN, "t9", m.fetchImpl), { views: 340, likes: 20, comments: 4, shares: 3 });
  assert.ok(!m.calls[0].url.includes(TOKEN), "token goes in the header, not the URL");
  const down = mockFetch([{ match: () => true, reply: () => json({ error: { message: "oops" } }, 503) }]);
  await assert.rejects(fetchThreadsInsights(TOKEN, "t9", down.fetchImpl), (e: unknown) => (e as { status?: number }).status === 503);
});

// ---- Facebook ----------------------------------------------------------------------------------------

test("Facebook follow-up = a comment on the Page post with the Page token in the body", async () => {
  const m = mockFetch([{ match: /POST https:\/\/graph\.facebook\.com\/v[\d.]+\/111_222\/comments/, reply: () => json({ id: "111_222_333" }) }]);
  const out = await commentOnFacebookPost("111_222", TOKEN, " part two ", undefined, m.fetchImpl);
  assert.deepEqual(out, { ok: true, postId: "111_222_333" });
  const body = new URLSearchParams(String(m.calls[0].body));
  assert.equal(body.get("message"), "part two");
  assert.equal(body.get("access_token"), TOKEN);
  assert.ok(!m.calls[0].url.includes(TOKEN));

  const dup = mockFetch([{ match: () => true, reply: () => json({ error: { message: "Duplicate status message", code: 506 } }, 400) }]);
  const d = await commentOnFacebookPost("111_222", TOKEN, "same", undefined, dup.fetchImpl);
  assert.equal(d.ok, false);
  if (!d.ok) {
    assert.equal(d.error, "(#506) Duplicate status message");
    assert.equal(classifyPublishError("facebook", d.error).kind, "bad_body");
  }
  const none = mockFetch([]);
  assert.equal((await commentOnFacebookPost("", TOKEN, "x", undefined, none.fetchImpl)).ok, false);
  assert.equal((await commentOnFacebookPost("1_2", TOKEN, "  ", undefined, none.fetchImpl)).ok, false);
  assert.equal(none.calls.length, 0);
});

test("Facebook insights: reactions / comments / shares, plus impressions and clicks when allowed", async () => {
  assert.deepEqual(
    parseFacebookPostInsights(
      { shares: { count: 3 }, reactions: { summary: { total_count: 40 } }, comments: { summary: { total_count: 5 } } },
      { data: [{ name: "post_impressions", values: [{ value: 1200 }] }, { name: "post_clicks", values: [{ value: 60 }] }] },
    ),
    { likes: 40, comments: 5, shares: 3, impressions: 1200, clicks: 60 },
  );
  // Nobody shared: Graph leaves "shares" out entirely; that is a real zero.
  assert.deepEqual(parseFacebookPostInsights({ reactions: { summary: { total_count: 1 } }, comments: { summary: { total_count: 0 } } }), { likes: 1, comments: 0, shares: 0 });
  assert.equal(parseFacebookPostInsights({}), null);

  const m = mockFetch([
    { match: /\/1_2\?fields=shares/, reply: () => json({ reactions: { summary: { total_count: 2 } }, comments: { summary: { total_count: 1 } } }) },
    { match: /\/1_2\/insights/, reply: () => json({ error: { message: "(#10) read_insights missing", code: 10 } }, 403) },
  ]);
  assert.deepEqual(await fetchFacebookPostInsights("1_2", TOKEN, m.fetchImpl), { likes: 2, comments: 1, shares: 0 });
  // Without pages_read_user_content only shares are readable; likes and comments stay unknown, not zero.
  const basic = mockFetch([
    { match: /\/1_2\?fields=shares,reactions/, reply: () => json({ error: { message: "(#10) pages_read_user_content missing", code: 10 } }, 403) },
    { match: /\/1_2\?fields=shares$/, reply: () => json({ id: "1_2" }) },
    { match: /\/1_2\/insights/, reply: () => json({ error: { message: "(#10) read_insights missing", code: 10 } }, 403) },
  ]);
  assert.deepEqual(await fetchFacebookPostInsights("1_2", TOKEN, basic.fetchImpl), { shares: 0 });
  // Graph refuses the whole request when one metric name is retired (post_impressions), so only live names may be asked for.
  const strict = mockFetch([
    { match: /\/1_2\?fields=shares/, reply: () => json({ shares: { count: 1 }, reactions: { summary: { total_count: 2 } }, comments: { summary: { total_count: 1 } } }) },
    {
      match: /\/1_2\/insights\?metric=post_media_view,post_clicks&period=lifetime$/,
      reply: () => json({ data: [{ name: "post_media_view", period: "lifetime", values: [{ value: 90 }] }, { name: "post_clicks", period: "lifetime", values: [{ value: 7 }] }] }),
    },
    { match: /\/1_2\/insights/, reply: () => json({ error: { message: "(#100) The value must be a valid insights metric", code: 100 } }, 400) },
  ]);
  assert.deepEqual(await fetchFacebookPostInsights("1_2", TOKEN, strict.fetchImpl), { likes: 2, comments: 1, shares: 1, impressions: 90, clicks: 7 });
  const gone = mockFetch([{ match: () => true, reply: () => json({}, 404) }]);
  assert.equal(await fetchFacebookPostInsights("1_2", TOKEN, gone.fetchImpl), null);
  const limited = mockFetch([{ match: () => true, reply: () => json({ error: { message: "limit", code: 4 } }, 429) }]);
  await assert.rejects(fetchFacebookPostInsights("1_2", TOKEN, limited.fetchImpl), (e: unknown) => (e as { status?: number }).status === 429);
});

// ---- YouTube -----------------------------------------------------------------------------------------

test("YouTube insights: videos.list statistics (strings) to numbers", async () => {
  assert.deepEqual(parseYouTubeVideoStats({ items: [{ statistics: { viewCount: "1500", likeCount: "80", commentCount: "6", favoriteCount: "0" } }] }), {
    views: 1500,
    likes: 80,
    comments: 6,
    saves: 0,
  });
  assert.equal(parseYouTubeVideoStats({ items: [] }), null);
  const m = mockFetch([{ match: /GET https:\/\/www\.googleapis\.com\/youtube\/v3\/videos\?part=statistics&id=abcDEF_-123$/, reply: () => json({ items: [{ statistics: { viewCount: "3" } }] }) }]);
  assert.deepEqual(await fetchYouTubeVideoStats("yt-token", "abcDEF_-123", m.fetchImpl), { views: 3 });
  const quota = mockFetch([{ match: () => true, reply: () => json({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403) }]);
  await assert.rejects(fetchYouTubeVideoStats("yt-token", "abcDEF_-123", quota.fetchImpl), (e: unknown) => (e as { status?: number }).status === 403);
});

// ---- Stored ids ---------------------------------------------------------------------------------------

// post_targets.external_post_id holds the post URL when the network gives one (the id itself is in
// reply_ref.id since migration 070): every reader accepts either, and never calls out for junk.
test("insights readers take the stored post URL as well as the bare id", async () => {
  assert.equal(xPostId("1850000000000000001"), "1850000000000000001");
  assert.equal(xPostId("https://x.com/poskoo/status/1850000000000000001"), "1850000000000000001");
  assert.equal(xPostId("https://x.com/i/web/status/42?s=20"), "42");
  assert.equal(xPostId("https://x.com/poskoo"), "");
  assert.equal(linkedinPostUrn("urn:li:share:7001"), "urn:li:share:7001");
  assert.equal(linkedinPostUrn("https://www.linkedin.com/feed/update/urn:li:ugcPost:7002/"), "urn:li:ugcPost:7002");
  assert.equal(linkedinPostUrn("https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A7003/"), "urn:li:share:7003");
  assert.equal(linkedinPostUrn("linkedin-post"), "");
  assert.equal(pinterestPinId("991"), "991");
  assert.equal(pinterestPinId("https://www.pinterest.com/pin/991/"), "991");
  assert.equal(pinterestPinId("pin"), "");
  assert.equal(youtubeVideoId("abcDEF_-123"), "abcDEF_-123");
  assert.equal(youtubeVideoId("https://www.youtube.com/watch?v=abcDEF_-123&t=4s"), "abcDEF_-123");
  assert.equal(youtubeVideoId("https://youtu.be/abcDEF_-123"), "abcDEF_-123");
  assert.equal(youtubeVideoId("https://www.youtube.com/shorts/abcDEF_-123"), "abcDEF_-123");
  assert.equal(youtubeVideoId("https://www.youtube.com/"), "");

  const x = mockFetch([{ match: /GET https:\/\/api\.x\.com\/2\/tweets\/77\?/, reply: () => json({ data: { public_metrics: { like_count: 2 } } }) }]);
  assert.deepEqual(await xInsights(account("x"), "https://x.com/poskoo/status/77", x.fetchImpl), { likes: 2 });
  const li = mockFetch([{ match: /socialActions\/urn%3Ali%3Ashare%3A7001$/, reply: () => json({ likesSummary: { totalLikes: 5 } }) }]);
  assert.deepEqual(await linkedinInsights(account("linkedin"), "https://www.linkedin.com/feed/update/urn:li:share:7001/", li.fetchImpl), { likes: 5 });
  const pin = mockFetch([{ match: /\/pins\/991\/analytics\?/, reply: () => json({ all: { summary_metrics: { IMPRESSION: 9 } } }) }]);
  assert.deepEqual(await pinterestInsights(account("pinterest"), "https://www.pinterest.com/pin/991/", pin.fetchImpl), { impressions: 9 });
  const yt = mockFetch([{ match: /videos\?part=statistics&id=abcDEF_-123$/, reply: () => json({ items: [{ statistics: { viewCount: "7" } }] }) }]);
  assert.deepEqual(await fetchYouTubeVideoStats("yt-token", "https://www.youtube.com/watch?v=abcDEF_-123", yt.fetchImpl), { views: 7 });

  // An id that can't be read (placeholder ids such as "linkedin-post" / "pin"): no request, nothing to report.
  const none = mockFetch([]);
  assert.equal(await xInsights(account("x"), "https://x.com/poskoo", none.fetchImpl), null);
  assert.equal(await linkedinInsights(account("linkedin"), "linkedin-post", none.fetchImpl), null);
  assert.equal(await pinterestInsights(account("pinterest"), "pin", none.fetchImpl), null);
  assert.equal(await fetchYouTubeVideoStats("yt-token", "", none.fetchImpl), null);
  assert.equal(none.calls.length, 0);
});
