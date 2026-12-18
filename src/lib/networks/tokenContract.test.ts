// WP2: connect checks, missing publish tests and the error contract for every token / fediverse
// network. Contract: 401/403 = tokenDead (reconnect), 429 / 5xx keep the HTTP status and never kill
// the token, no response = status 0, secrets never appear in an error, disallowed media is refused
// before any request. Mocked fetch only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyJson, bytes, json, mockFetch, type MockRoute } from "../../test-utils/mockFetch.ts";
import type { MediaItem, NetAccount, NetworkId, PublishInput, PublishOutcome } from "./common.ts";
import { publishToBluesky } from "./bluesky.ts";
import { connectDiscourse, connectDevto, connectGhost, connectWordPress, publishToDevto, publishToDiscourse, publishToGhost, publishToHashnode, publishToListmonk, publishToWordPress } from "./blogs.ts";
import { connectMattermost, publishToDiscord, publishToMatrix, publishToMattermost, publishToSlack, publishToTelegram } from "./chat.ts";
import { connectMisskey, connectPixelfed, publishToMisskey, publishToPeerTube, publishToPixelfed } from "./fediverse.ts";
import { publishToMastodon } from "./mastodon.ts";
import { publishToLemmy, publishToMedium, publishToMoltbook } from "./moreTokens.ts";
import { publishToNostr } from "./nostr.ts";
import { connectTokenNetwork } from "./tokenConnect.ts";

const acct = (platform: NetworkId, over: Partial<NetAccount> = {}): NetAccount => ({
  id: "a1",
  platform,
  externalId: "ext",
  username: null,
  accessToken: "secret-token-1",
  refreshToken: "",
  tokenExpiresAt: null,
  meta: {},
  secret: {},
  ...over,
});

const BOT = "123456789:AAH-abcdefghijklmnopqrstuvwxyz012345";
const DISCORD = "https://discord.com/api/webhooks/123456789/abcdefghijklmnopqrstuvwxyz";
const SLACK = "https://hooks.slack.com/services/T0001/B0001/abcdefghijklmnop";
const MATTERMOST = "https://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz";
const GHOST_KEY = `${"a".repeat(24)}:${"b".repeat(64)}`;
const IMG: MediaItem = { type: "image", url: "https://cdn.example/a.jpg" };
const VID: MediaItem = { type: "video", url: "https://cdn.example/v.mp4" };
const cdn: MockRoute = { match: /cdn\.example/, reply: (c) => bytes(64, /\.mp4$/.test(c.url) ? "video/mp4" : "image/jpeg") };

// ---- connect / verify ----------------------------------------------------------------------------

test("Mattermost connect: webhook URL is checked by shape only and is the stored secret", async () => {
  const saved = await connectMattermost({ webhook: `${MATTERMOST}/`, name: "Team news" });
  assert.equal(saved.tokens.accessToken, MATTERMOST);
  assert.equal(saved.externalId, "chat.example.com/abcdefghijklmnopqrstuvwxyz");
  assert.equal(saved.username, "Team news");
  await assert.rejects(connectMattermost({ webhook: "http://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz" }), /whole incoming webhook/);
  await assert.rejects(connectMattermost({ webhook: "https://localhost/hooks/abcdefghijklmnopqrstuvwxyz" }), /whole incoming webhook/);
});

test("Misskey connect: /api/i with the token; a refused token never echoes it", async () => {
  const { fetchImpl, calls } = mockFetch([{ match: /\/api\/i$/, reply: () => json({ id: "u1", username: "me" }) }]);
  const saved = await connectMisskey({ instance: "misskey.example", token: " tok-123456 " }, fetchImpl);
  assert.equal(saved.externalId, "u1@misskey.example");
  assert.equal(saved.username, "me@misskey.example");
  assert.deepEqual(saved.meta, { base: "https://misskey.example" });
  assert.deepEqual(bodyJson(calls[0]), { i: "tok-123456" });
  const bad = mockFetch([{ match: /\/api\/i$/, reply: () => json({ error: { message: "tok-123456 invalid" } }, 401) }]);
  await assert.rejects(connectMisskey({ instance: "misskey.example", token: "tok-123456" }, bad.fetchImpl), (e: Error) => /didn't accept/.test(e.message) && !e.message.includes("tok-123456"));
  const down = mockFetch([{ match: /\/api\/i$/, reply: () => json({ error: "tok-123456 boom" }, 500) }]);
  await assert.rejects(connectMisskey({ instance: "misskey.example", token: "tok-123456" }, down.fetchImpl), (e: Error) => !e.message.includes("tok-123456"));
  await assert.rejects(connectMisskey({ instance: "10.0.0.1", token: "x" }), /server address/);
});

test("Pixelfed connect: Mastodon-compatible verify_credentials plus instance limits", async () => {
  const { fetchImpl } = mockFetch([
    { match: /verify_credentials/, reply: () => json({ id: "77", username: "pics", acct: "pics", url: "https://pixelfed.example/pics" }) },
    { match: /\/api\/v2\/instance/, reply: () => json({ configuration: { statuses: { max_characters: 2000, max_media_attachments: 10 } } }) },
  ]);
  const saved = await connectPixelfed({ instance: "https://pixelfed.example/", token: "pat-1" }, fetchImpl);
  assert.equal(saved.externalId, "77@pixelfed.example");
  assert.deepEqual(saved.meta, { instance: "pixelfed.example", profileUrl: "https://pixelfed.example/pics", maxChars: 2000, maxMedia: 10 });
  const bad = mockFetch([{ match: /verify_credentials/, reply: () => json({ error: "The access token is invalid" }, 401) }]);
  await assert.rejects(connectPixelfed({ instance: "pixelfed.example", token: "pat-1" }, bad.fetchImpl), /didn't accept the token/);
});

test("DEV connect: /users/me with the api-key header; 401 is a clear login error", async () => {
  const { fetchImpl, calls } = mockFetch([{ match: /users\/me/, reply: () => json({ id: 5, username: "writer" }) }]);
  const saved = await connectDevto({ token: "devkey-1" }, fetchImpl);
  assert.equal(saved.externalId, "5");
  assert.equal(calls[0].headers["api-key"], "devkey-1");
  const bad = mockFetch([{ match: /users\/me/, reply: () => json({ error: "unauthorized" }, 401) }]);
  await assert.rejects(connectDevto({ token: "devkey-1" }, bad.fetchImpl), /didn't accept/);
});

test("Ghost connect: a malformed Admin key fails before any request; a good one reads the site title", async () => {
  const none = mockFetch([]);
  await assert.rejects(connectGhost({ instance: "blog.example.com", token: "nope" }, none.fetchImpl), /Admin API key/);
  assert.equal(none.calls.length, 0);
  const { fetchImpl, calls } = mockFetch([
    { match: /admin\/posts/, reply: () => json({ posts: [] }) },
    { match: /admin\/site/, reply: () => json({ site: { title: "My Blog" } }) },
  ]);
  const saved = await connectGhost({ instance: "blog.example.com", token: GHOST_KEY }, fetchImpl);
  assert.equal(saved.username, "My Blog");
  assert.equal(saved.externalId, "blog.example.com");
  assert.match(calls[0].headers.authorization ?? "", /^Ghost [\w-]+\.[\w-]+\.[\w-]+$/);
  const bad = mockFetch([{ match: /admin\/posts/, reply: () => json({ errors: [{ message: "Unknown Admin API Key" }] }, 401) }]);
  await assert.rejects(connectGhost({ instance: "blog.example.com", token: GHOST_KEY }, bad.fetchImpl), /didn't accept/);
});

test("WordPress connect: users/me with Basic auth; a user without publish_posts is refused", async () => {
  const { fetchImpl, calls } = mockFetch([
    { match: /users\/me/, reply: () => json({ id: 3, capabilities: { publish_posts: true } }) },
    { match: /wp-json\/$/, reply: () => json({ name: "Shop Blog" }) },
  ]);
  const saved = await connectWordPress({ instance: "shop.example.com", username: "ed", token: "abcd efgh ijkl" }, fetchImpl);
  assert.equal(saved.username, "Shop Blog");
  assert.equal(saved.externalId, "shop.example.com/#3");
  assert.equal(calls[0].headers.authorization, `Basic ${Buffer.from("ed:abcd efgh ijkl").toString("base64")}`);
  const sub = mockFetch([{ match: /users\/me/, reply: () => json({ id: 4, capabilities: { read: true } }) }]);
  await assert.rejects(connectWordPress({ instance: "shop.example.com", username: "sub", token: "x" }, sub.fetchImpl), /can't publish/);
});

test("Discourse connect: session/current.json with Api-Key + Api-Username; category must be a number", async () => {
  await assert.rejects(connectDiscourse({ instance: "forum.example.com", token: "k", username: "u", category: "news" }), /category ID is a number/);
  const { fetchImpl, calls } = mockFetch([
    { match: /session\/current/, reply: () => json({ current_user: { id: 9, username: "mod" } }) },
    { match: /basic-info/, reply: () => json({ title: "Forum" }) },
  ]);
  const saved = await connectDiscourse({ instance: "forum.example.com", token: "dkey", username: "mod", category: "4" }, fetchImpl);
  assert.equal(saved.externalId, "forum.example.com#9#4");
  assert.deepEqual(saved.meta, { base: "https://forum.example.com", user: "mod", category: 4 });
  assert.equal(calls[0].headers["api-key"], "dkey");
  assert.equal(calls[0].headers["api-username"], "mod");
});

test("tokenConnect routes each token network to its own connect function", async () => {
  const saved = await connectTokenNetwork("mattermost", { webhook: MATTERMOST, name: "" });
  assert.equal(saved.tokens.accessToken, MATTERMOST);
  const { fetchImpl } = mockFetch([{ match: /\/api\/i$/, reply: () => json({ id: "u1", username: "me" }) }]);
  assert.equal((await connectTokenNetwork("misskey", { instance: "misskey.example", token: "t" }, fetchImpl)).externalId, "u1@misskey.example");
});

// ---- publish (networks that had no publish test) ---------------------------------------------------

test("Mattermost publish: posts the text to the webhook; media is refused; an invalid webhook needs a reconnect", async () => {
  const account = acct("mattermost", { accessToken: MATTERMOST });
  const { fetchImpl, calls } = mockFetch([{ match: /hooks/, reply: () => new Response("ok", { status: 200 }) }]);
  const out = await publishToMattermost({ account, text: " hello team ", media: [], options: {}, fetchImpl });
  assert.ok(out.ok);
  assert.deepEqual(bodyJson(calls[0]), { text: "hello team" });
  const media = await publishToMattermost({ account, text: "x", media: [IMG], options: {}, fetchImpl });
  assert.ok(!media.ok && /text only/.test(media.error));
  const gone = mockFetch([{ match: /hooks/, reply: () => json({ message: "Invalid webhook" }, 400) }]);
  const dead = await publishToMattermost({ account, text: "x", media: [], options: {}, fetchImpl: gone.fetchImpl });
  assert.ok(!dead.ok && dead.tokenDead === true && dead.status === 400);
});

test("Pixelfed publish: uploads the image through the Mastodon API and names Pixelfed in errors", async () => {
  const account = acct("pixelfed", { meta: { instance: "pixelfed.example", maxMedia: 10 } });
  const { fetchImpl, calls } = mockFetch([
    cdn,
    { match: /\/api\/v2\/media/, reply: () => json({ id: "m1", url: "https://pixelfed.example/m1.jpg" }) },
    { match: /\/api\/v1\/statuses/, reply: () => json({ id: "s1", url: "https://pixelfed.example/p/pics/s1" }) },
  ]);
  const out = await publishToPixelfed({ account, text: "sunset", media: [{ ...IMG, alt: "orange sky" }], options: {}, fetchImpl });
  assert.ok(out.ok);
  assert.equal(out.url, "https://pixelfed.example/p/pics/s1");
  const upload = calls.find((c) => /v2\/media/.test(c.url))!.body as FormData;
  assert.equal(upload.get("description"), "orange sky");
  const status = new URLSearchParams(String(calls.find((c) => /statuses/.test(c.url))!.body));
  assert.deepEqual(status.getAll("media_ids[]"), ["m1"]);
  const bad = mockFetch([cdn, { match: /\/api\/v2\/media/, reply: () => json({ error: "Mastodon-style failure" }, 422) }]);
  const failed = await publishToPixelfed({ account, text: "x", media: [IMG], options: {}, fetchImpl: bad.fetchImpl });
  assert.ok(!failed.ok && /^Pixelfed media upload failed/.test(failed.error) && !/Mastodon/.test(failed.error));
});

test("Ghost publish: uploads images, first is the feature image, the rest go into the HTML", async () => {
  const account = acct("ghost", { accessToken: GHOST_KEY, meta: { base: "https://blog.example.com" } });
  let n = 0;
  const { fetchImpl, calls } = mockFetch([
    cdn,
    { match: /images\/upload/, reply: () => json({ images: [{ url: `https://blog.example.com/content/images/${++n}.jpg` }] }) },
    { match: /admin\/posts/, reply: () => json({ posts: [{ id: "p1", url: "https://blog.example.com/hello/" }] }) },
  ]);
  const out = await publishToGhost({ account, text: "Hello world\nFirst paragraph & more", media: [IMG, { ...IMG, url: "https://cdn.example/b.jpg" }], options: {}, fetchImpl });
  assert.ok(out.ok);
  assert.equal(out.url, "https://blog.example.com/hello/");
  const post = (bodyJson(calls.find((c) => /admin\/posts/.test(c.url))!).posts as Record<string, unknown>[])[0];
  assert.equal(post.title, "Hello world");
  assert.equal(post.status, "published");
  assert.equal(post.feature_image, "https://blog.example.com/content/images/1.jpg");
  assert.match(String(post.html), /First paragraph &amp; more/);
  assert.match(String(post.html), /content\/images\/2\.jpg/);
  const badKey = await publishToGhost({ account: acct("ghost", { accessToken: "broken", meta: { base: "https://blog.example.com" } }), text: "x", media: [], options: {}, fetchImpl });
  assert.ok(!badKey.ok && badKey.tokenDead === true);
});

test("Discourse publish: a topic in the stored category with uploaded images as Markdown", async () => {
  const account = acct("discourse", { accessToken: "dkey", meta: { base: "https://forum.example.com", user: "mod", category: 4 } });
  const { fetchImpl, calls } = mockFetch([
    cdn,
    { match: /uploads\.json/, reply: () => json({ short_url: "upload://abc.jpeg" }) },
    { match: /posts\.json/, reply: () => json({ id: 31, topic_id: 12, topic_slug: "launch-day" }) },
  ]);
  const out = await publishToDiscourse({ account, text: "Launch day\nWe shipped.", media: [IMG], options: {}, fetchImpl });
  assert.ok(out.ok);
  assert.equal(out.id, "31");
  assert.equal(out.url, "https://forum.example.com/t/launch-day/12");
  const body = bodyJson(calls.find((c) => /posts\.json/.test(c.url))!);
  assert.equal(body.title, "Launch day");
  assert.equal(body.category, 4);
  assert.equal(body.raw, "We shipped.\n\n![poskoo-1.jpg](upload://abc.jpeg)");
  assert.equal(calls.find((c) => /posts\.json/.test(c.url))!.headers["api-username"], "mod");
  const missing = await publishToDiscourse({ account: acct("discourse"), text: "x", media: [], options: {}, fetchImpl });
  assert.ok(!missing.ok && missing.tokenDead === true);
});

// ---- error contract (table-driven) ------------------------------------------------------------------

type Row = {
  name: string;
  publish: (input: PublishInput) => Promise<PublishOutcome>;
  account: NetAccount;
  media?: MediaItem[];
  /** The request that fails. */
  fails: RegExp;
  /** The secret that must never show up in an error. */
  secret: string;
  /** Statuses that mean "reconnect". */
  dead: number[];
  /** Routes that succeed before the failing one. */
  before?: MockRoute[];
};

const SECRET = "secret-token-1";
const ROWS: Row[] = [
  { name: "Bluesky", publish: publishToBluesky, account: acct("bluesky", { externalId: "did:plc:x", meta: { service: "https://pds.example.com" } }), fails: /createRecord/, secret: SECRET, dead: [401, 403] },
  { name: "Mastodon", publish: publishToMastodon, account: acct("mastodon", { meta: { instance: "mastodon.example" } }), fails: /api\/v1\/statuses/, secret: SECRET, dead: [401, 403] },
  { name: "Pixelfed", publish: publishToPixelfed, account: acct("pixelfed", { meta: { instance: "pixelfed.example" } }), media: [IMG], fails: /api\/v2\/media/, secret: SECRET, dead: [401, 403], before: [cdn] },
  { name: "Misskey", publish: publishToMisskey, account: acct("misskey", { meta: { base: "https://misskey.example" } }), fails: /notes\/create/, secret: SECRET, dead: [401, 403] },
  // PeerTube 403 is a quota / upload-rights refusal, not a dead token: only 401 asks for a reconnect.
  { name: "PeerTube", publish: publishToPeerTube, account: acct("peertube", { meta: { base: "https://tube.example", channelId: "3" } }), media: [VID], fails: /videos\/upload/, secret: SECRET, dead: [401], before: [cdn] },
  { name: "Telegram", publish: publishToTelegram, account: acct("telegram", { accessToken: BOT, meta: { chatId: "-1001" } }), fails: /sendMessage/, secret: BOT, dead: [401, 403] },
  { name: "Discord", publish: publishToDiscord, account: acct("discord", { accessToken: DISCORD }), fails: /discord\.com\/api\/webhooks/, secret: DISCORD, dead: [401, 403, 404] },
  { name: "Slack", publish: publishToSlack, account: acct("slack", { accessToken: SLACK }), fails: /hooks\.slack\.com/, secret: SLACK, dead: [401, 403, 404, 410] },
  { name: "Mattermost", publish: publishToMattermost, account: acct("mattermost", { accessToken: MATTERMOST }), fails: /chat\.example\.com\/hooks/, secret: MATTERMOST, dead: [401, 403] },
  { name: "Matrix", publish: publishToMatrix, account: acct("matrix", { meta: { base: "https://matrix.example", roomId: "!r:example" } }), fails: /m\.room\.message/, secret: SECRET, dead: [401, 403] },
  { name: "DEV", publish: publishToDevto, account: acct("devto"), fails: /dev\.to\/api\/articles/, secret: SECRET, dead: [401, 403] },
  { name: "Hashnode", publish: publishToHashnode, account: acct("hashnode", { meta: { publicationId: "p" } }), fails: /gql\.hashnode\.com/, secret: SECRET, dead: [401, 403] },
  { name: "Ghost", publish: publishToGhost, account: acct("ghost", { accessToken: GHOST_KEY, meta: { base: "https://blog.example.com" } }), fails: /admin\/posts/, secret: GHOST_KEY, dead: [401, 403] },
  { name: "WordPress", publish: publishToWordPress, account: acct("wordpress", { meta: { base: "https://wp.example.com", user: "ed" } }), fails: /wp\/v2\/posts/, secret: SECRET, dead: [401, 403] },
  { name: "Discourse", publish: publishToDiscourse, account: acct("discourse", { meta: { base: "https://forum.example.com", user: "mod" } }), fails: /posts\.json/, secret: SECRET, dead: [401, 403] },
  { name: "Listmonk", publish: publishToListmonk, account: acct("listmonk", { meta: { base: "https://mail.example.com", user: "api", lists: [1] } }), fails: /api\/campaigns$/, secret: SECRET, dead: [401, 403] },
  { name: "Medium", publish: publishToMedium, account: acct("medium", { meta: { userId: "u1" } }), fails: /api\.medium\.com/, secret: SECRET, dead: [401, 403] },
  { name: "Lemmy", publish: publishToLemmy, account: acct("lemmy", { meta: { instance: "https://lemmy.example", communityId: 7 } }), fails: /api\/v3\/post/, secret: SECRET, dead: [401, 403] },
  { name: "Moltbook", publish: publishToMoltbook, account: acct("moltbook"), fails: /moltbook\.com\/api\/v1\/posts/, secret: SECRET, dead: [401, 403] },
];

for (const row of ROWS) {
  test(`error contract: ${row.name} (401/403/429/503/no response, secrets redacted)`, async () => {
    for (const status of [401, 403, 429, 503, 0]) {
      const { fetchImpl } = mockFetch([
        ...(row.before ?? []),
        {
          match: (url, method) => row.fails.test(url) && method !== "GET",
          reply: () => {
            if (status === 0) throw new Error(`socket hang up while sending ${row.secret}`);
            return json({ error: `refused ${row.secret}`, message: `refused ${row.secret}` }, status);
          },
        },
      ]);
      const out = await row.publish({ account: row.account, text: "Title line\nBody text", media: row.media ?? [], options: {}, fetchImpl });
      assert.ok(!out.ok, `${row.name} ${status} should fail`);
      assert.equal(out.status, status, `${row.name} ${status}: status`);
      assert.equal(out.tokenDead === true, row.dead.includes(status), `${row.name} ${status}: tokenDead`);
      assert.ok(!out.error.includes(row.secret), `${row.name} ${status}: leaked the secret: ${out.error}`);
      assert.ok(out.error.startsWith(row.name), `${row.name} ${status}: error names the network: ${out.error}`);
    }
  });
}

// ---- media rules: refused before any request ---------------------------------------------------------

const MEDIA_RULES: [string, (input: PublishInput) => Promise<PublishOutcome>, NetAccount, MediaItem[], RegExp][] = [
  ["Bluesky video", publishToBluesky, acct("bluesky", { meta: { service: "https://pds.example.com" } }), [VID], /images only/],
  ["Bluesky 5 images", publishToBluesky, acct("bluesky", { meta: { service: "https://pds.example.com" } }), [IMG, IMG, IMG, IMG, IMG], /up to 4/],
  ["Mastodon video + image", publishToMastodon, acct("mastodon", { meta: { instance: "m.example" } }), [VID, IMG], /one video/],
  ["Mastodon over the instance limit", publishToMastodon, acct("mastodon", { meta: { instance: "m.example", maxMedia: 2 } }), [IMG, IMG, IMG], /up to 2/],
  ["Pixelfed without image", publishToPixelfed, acct("pixelfed", { meta: { instance: "p.example" } }), [], /at least one image/],
  ["PeerTube image", publishToPeerTube, acct("peertube", { meta: { base: "https://t.example", channelId: "1" } }), [IMG], /one video/],
  ["Slack media", publishToSlack, acct("slack", { accessToken: SLACK }), [IMG], /text only/],
  ["Mattermost media", publishToMattermost, acct("mattermost", { accessToken: MATTERMOST }), [IMG], /text only/],
  ["DEV media", publishToDevto, acct("devto"), [IMG], /text \(Markdown\) only/],
  ["Hashnode media", publishToHashnode, acct("hashnode"), [IMG], /text \(Markdown\) only/],
  ["Listmonk media", publishToListmonk, acct("listmonk", { meta: { base: "https://l.example", user: "u", lists: [1] } }), [IMG], /text \(Markdown\) only/],
  ["Ghost video", publishToGhost, acct("ghost", { accessToken: GHOST_KEY, meta: { base: "https://b.example" } }), [VID], /images only/],
  ["WordPress video", publishToWordPress, acct("wordpress", { meta: { base: "https://w.example", user: "u" } }), [VID], /images only/],
  ["Discourse video", publishToDiscourse, acct("discourse", { meta: { base: "https://f.example", user: "u" } }), [VID], /images only/],
  ["Medium media", publishToMedium, acct("medium"), [IMG], /text \(Markdown\) only/],
  ["Lemmy media", publishToLemmy, acct("lemmy", { meta: { instance: "https://l.example", communityId: 1 } }), [IMG], /text only/],
  ["Moltbook media", publishToMoltbook, acct("moltbook"), [IMG], /text only/],
  ["Nostr media", (input) => publishToNostr(input), acct("nostr", { meta: { mode: "nsec" } }), [IMG], /text only/],
];

test("media rules: each network refuses media it can't take, before any request", async () => {
  for (const [name, publish, account, media, re] of MEDIA_RULES) {
    const { fetchImpl, calls } = mockFetch([]);
    const out = await publish({ account, text: "x", media, options: {}, fetchImpl });
    assert.ok(!out.ok && re.test(out.error), `${name}: ${out.ok ? "published" : out.error}`);
    assert.equal(out.tokenDead, undefined, `${name}: a media rule never kills the token`);
    assert.equal(calls.length, 0, `${name}: made a request`);
  }
});
