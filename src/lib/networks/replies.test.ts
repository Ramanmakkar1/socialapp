// WP2: thread parts / replies and per-post insights for the token and fediverse networks.
// Mocked fetch only (no network); every reply proves the parent reference the platform needs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bodyForm, bodyJson, json, mockFetch } from "../../test-utils/mockFetch.ts";
import type { NetAccount, NetworkId } from "./common.ts";
import { blueskyInsights, parseAtUri, publishToBluesky, replyToBluesky } from "./bluesky.ts";
import { mastodonInsights, publishToMastodon, replyToMastodon } from "./mastodon.ts";
import { misskeyInsights, publishToPixelfed, replyToMisskey, replyToPixelfed } from "./fediverse.ts";
import { publishToTelegram, replyToMatrix, replyToTelegram, telegramMessageId } from "./chat.ts";
import { noteTemplate, publicKeyOf, publishToNostr, replyToNostr, verifyEvent, type NostrEvent, type WsFactory, type WsLike } from "./nostr.ts";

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

// ---- Bluesky -----------------------------------------------------------------------------------

const PDS = "https://pds.example.com";
const DID = "did:plc:abc123";
const ROOT = `at://${DID}/app.bsky.feed.post/root1`;
const MID = `at://${DID}/app.bsky.feed.post/mid2`;
const bsky = acct("bluesky", { externalId: DID, username: "me.bsky.social", accessToken: "access-jwt-xyz", meta: { service: PDS } });

test("Bluesky: at:// URIs parse; anything else is refused", () => {
  assert.deepEqual(parseAtUri(ROOT), { repo: DID, collection: "app.bsky.feed.post", rkey: "root1" });
  assert.equal(parseAtUri("https://bsky.app/profile/x/post/1"), null);
});

test("Bluesky: a post returns its cid in meta; a reply to the root reuses that cid with no lookup", async () => {
  const { fetchImpl, calls } = mockFetch([
    { match: /createRecord/, reply: (_c, n) => json({ uri: n === 0 ? ROOT : MID, cid: n === 0 ? "cid-root" : "cid-mid" }) },
  ]);
  const root = await publishToBluesky({ account: bsky, text: "part one", media: [], options: {}, fetchImpl });
  assert.ok(root.ok);
  assert.equal(root.meta?.cid, "cid-root");
  const part = await replyToBluesky({ account: bsky, text: "part two", media: [], options: {}, fetchImpl, reply: { parentId: ROOT, rootId: ROOT, parentMeta: root.meta } });
  assert.ok(part.ok, !part.ok ? part.error : "");
  const record = obj(bodyJson(calls[1]).record);
  assert.deepEqual(record.reply, { root: { uri: ROOT, cid: "cid-root" }, parent: { uri: ROOT, cid: "cid-root" } });
  // The next part learns the root cid from this part's meta.
  assert.deepEqual(part.meta, { cid: "cid-mid", rootCid: "cid-root" });
  assert.equal(calls.filter((c) => /getRecord/.test(c.url)).length, 0);
});

test("Bluesky: missing cids are read with getRecord (root and parent), then the reply is created", async () => {
  const { fetchImpl, calls } = mockFetch([
    { match: /getRecord.*rkey=mid2/, reply: () => json({ uri: MID, cid: "cid-mid" }) },
    { match: /getRecord.*rkey=root1/, reply: () => json({ uri: ROOT, cid: "cid-root" }) },
    { match: /createRecord/, reply: () => json({ uri: `at://${DID}/app.bsky.feed.post/p3`, cid: "cid-3" }) },
  ]);
  const out = await replyToBluesky({ account: bsky, text: "three", media: [], options: {}, fetchImpl, reply: { parentId: MID, rootId: ROOT } });
  assert.ok(out.ok);
  const record = obj(bodyJson(calls.find((c) => /createRecord/.test(c.url))!).record);
  assert.deepEqual(record.reply, { root: { uri: ROOT, cid: "cid-root" }, parent: { uri: MID, cid: "cid-mid" } });
  assert.match(calls[0].headers.authorization ?? "", /^Bearer /);
});

test("Bluesky: a deleted parent fails the reply with its status and never creates a post", async () => {
  const { fetchImpl, calls } = mockFetch([{ match: /getRecord/, reply: () => json({ error: "RecordNotFound", message: "Could not locate record" }, 400) }]);
  const out = await replyToBluesky({ account: bsky, text: "x", media: [], options: {}, fetchImpl, reply: { parentId: MID, rootId: ROOT } });
  assert.ok(!out.ok);
  assert.equal(out.status, 400);
  assert.match(out.error, /reply failed: RecordNotFound/);
  assert.equal(calls.filter((c) => /createRecord/.test(c.url)).length, 0);
  const none = await replyToBluesky({ account: bsky, text: "x", media: [], options: {}, fetchImpl });
  assert.ok(!none.ok && /no parent/.test(none.error));
});

test("Bluesky insights: likes, replies, reposts + quotes from the public AppView; gone = null; errors throw redacted", async () => {
  const { fetchImpl, calls } = mockFetch([
    { match: /getPosts/, reply: () => json({ posts: [{ uri: ROOT, likeCount: 7, replyCount: 2, repostCount: 3, quoteCount: 1 }] }) },
  ]);
  assert.deepEqual(await blueskyInsights(bsky, ROOT, fetchImpl), { likes: 7, comments: 2, shares: 4 });
  assert.match(calls[0].url, /^https:\/\/public\.api\.bsky\.app\/xrpc\/app\.bsky\.feed\.getPosts\?uris=at%3A/);
  assert.equal(calls[0].headers.authorization, undefined);
  const empty = mockFetch([{ match: /getPosts/, reply: () => json({ posts: [] }) }]);
  assert.equal(await blueskyInsights(bsky, ROOT, empty.fetchImpl), null);
  const down = mockFetch([{ match: /getPosts/, reply: () => json({ error: "InternalServerError", message: "access-jwt-xyz broke" }, 502) }]);
  await assert.rejects(blueskyInsights(bsky, ROOT, down.fetchImpl), (err: Error) => /502/.test(err.message) && !err.message.includes("access-jwt-xyz"));
});

// ---- Mastodon / Pixelfed -----------------------------------------------------------------------

const masto = acct("mastodon", { meta: { instance: "mastodon.example" } });

test("Mastodon: a reply posts in_reply_to_id with the parent status id", async () => {
  const { fetchImpl, calls } = mockFetch([{ match: /statuses$/, reply: () => json({ id: "202", url: "https://mastodon.example/@me/202" }) }]);
  const out = await replyToMastodon({ account: masto, text: "part two", media: [], options: {}, idempotencyKey: "t1:1", fetchImpl, reply: { parentId: "101", rootId: "101" } });
  assert.ok(out.ok);
  const form = bodyForm(calls[0]);
  assert.equal(form.get("in_reply_to_id"), "101");
  assert.equal(form.get("status"), "part two");
  assert.equal(calls[0].headers["idempotency-key"], "t1:1");
  // A plain post has no in_reply_to_id.
  await publishToMastodon({ account: masto, text: "root", media: [], options: {}, fetchImpl });
  assert.equal(bodyForm(calls[1]).get("in_reply_to_id"), null);
});

test("Pixelfed: a root post needs an image, a reply (comment) may be text only", async () => {
  const pix = acct("pixelfed", { meta: { instance: "pixelfed.example" } });
  const { fetchImpl, calls } = mockFetch([{ match: /statuses$/, reply: () => json({ id: "9", url: "https://pixelfed.example/p/me/9" }) }]);
  const root = await publishToPixelfed({ account: pix, text: "no image", media: [], options: {}, fetchImpl });
  assert.ok(!root.ok && /at least one image/.test(root.error));
  const reply = await replyToPixelfed({ account: pix, text: "comment", media: [], options: {}, fetchImpl, reply: { parentId: "8", rootId: "8" } });
  assert.ok(reply.ok);
  assert.equal(bodyForm(calls[0]).get("in_reply_to_id"), "8");
  assert.match(calls[0].url, /^https:\/\/pixelfed\.example\/api\/v1\/statuses$/);
});

test("Mastodon insights: favourites, replies, boosts; 404 = null; other errors throw redacted", async () => {
  const { fetchImpl, calls } = mockFetch([{ match: /statuses\/101$/, reply: () => json({ id: "101", favourites_count: 5, replies_count: 1, reblogs_count: 2 }) }]);
  assert.deepEqual(await mastodonInsights(masto, "101", fetchImpl), { likes: 5, comments: 1, shares: 2 });
  assert.equal(calls[0].headers.authorization, "Bearer secret-token-1");
  const gone = mockFetch([{ match: /statuses/, reply: () => json({ error: "Record not found" }, 404) }]);
  assert.equal(await mastodonInsights(masto, "101", gone.fetchImpl), null);
  const bad = mockFetch([{ match: /statuses/, reply: () => json({ error: "token secret-token-1 revoked" }, 401) }]);
  await assert.rejects(mastodonInsights(masto, "101", bad.fetchImpl), (err: Error) => /401/.test(err.message) && !err.message.includes("secret-token-1"));
  assert.equal(await mastodonInsights(acct("mastodon"), "101", fetchImpl), null);
  // No read:statuses: 403 with the token, so the public status is read without it.
  const auths: (string | null)[] = [];
  const scoped = async (_url: unknown, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get("authorization");
    auths.push(auth);
    return auth
      ? Response.json({ error: "This action is outside the authorized scopes" }, { status: 403 })
      : Response.json({ favourites_count: 3, replies_count: 0, reblogs_count: 1 });
  };
  assert.deepEqual(await mastodonInsights(masto, "101", scoped as typeof fetch), { likes: 3, comments: 0, shares: 1 });
  assert.deepEqual(auths, ["Bearer secret-token-1", null]);
  await assert.rejects(mastodonInsights(masto, "101", (async () => Response.json({}, { status: 403 })) as typeof fetch), /403/);
});

// ---- Misskey ------------------------------------------------------------------------------------

const misskey = acct("misskey", { meta: { base: "https://misskey.example" } });

test("Misskey: a reply sends replyId; insights sum the reactions", async () => {
  const { fetchImpl, calls } = mockFetch([
    { match: /notes\/create$/, reply: () => json({ createdNote: { id: "n2" } }) },
    { match: /notes\/show$/, reply: () => json({ id: "n1", reactions: { "👍": 3, ":heart@.:": 2 }, repliesCount: 4, renoteCount: 1 }) },
  ]);
  const out = await replyToMisskey({ account: misskey, text: "two", media: [], options: {}, fetchImpl, reply: { parentId: "n1", rootId: "n1" } });
  assert.ok(out.ok);
  assert.equal(bodyJson(calls[0]).replyId, "n1");
  assert.deepEqual(await misskeyInsights(misskey, "n1", fetchImpl), { likes: 5, comments: 4, shares: 1 });
  assert.deepEqual(bodyJson(calls[1]), { i: "secret-token-1", noteId: "n1" });
  const gone = mockFetch([{ match: /notes\/show$/, reply: () => json({ error: { code: "NO_SUCH_NOTE", message: "No such note." } }, 400) }]);
  assert.equal(await misskeyInsights(misskey, "n1", gone.fetchImpl), null);
  const down = mockFetch([{ match: /notes\/show$/, reply: () => json({ error: { code: "INTERNAL_ERROR", message: "boom" } }, 500) }]);
  await assert.rejects(misskeyInsights(misskey, "n1", down.fetchImpl), /500/);
});

// ---- Telegram / Matrix --------------------------------------------------------------------------

const BOT = "123456789:AAH-abcdefghijklmnopqrstuvwxyz012345";
const tgAcct = acct("telegram", { accessToken: BOT, meta: { chatId: "-1001", chatUsername: "news" } });

test("Telegram: message ids come from our chatId/messageId; a reply sets reply_parameters", async () => {
  assert.equal(telegramMessageId("-1001/42"), 42);
  assert.equal(telegramMessageId("42"), 42);
  assert.equal(telegramMessageId("-1001/x"), null);
  const { fetchImpl, calls } = mockFetch([{ match: /sendMessage/, reply: () => json({ ok: true, result: { message_id: 43 } }) }]);
  const out = await replyToTelegram({ account: tgAcct, text: "part two", media: [], options: {}, fetchImpl, reply: { parentId: "-1001/42", rootId: "-1001/42" } });
  assert.ok(out.ok);
  assert.equal(out.id, "-1001/43");
  assert.deepEqual(bodyJson(calls[0]).reply_parameters, { message_id: 42, allow_sending_without_reply: true });
  // A plain post has none.
  await publishToTelegram({ account: tgAcct, text: "root", media: [], options: {}, fetchImpl });
  assert.equal(bodyJson(calls[1]).reply_parameters, undefined);
  const badParent = await replyToTelegram({ account: tgAcct, text: "x", media: [], options: {}, fetchImpl, reply: { parentId: "nope", rootId: "nope" } });
  assert.ok(!badParent.ok);
  assert.equal(calls.length, 2);
});

test("Telegram: a photo reply carries reply_parameters in the multipart form", async () => {
  const { fetchImpl, calls } = mockFetch([
    { match: /cdn\.example/, reply: () => new Response(new Uint8Array(10), { headers: { "content-type": "image/jpeg" } }) },
    { match: /sendPhoto/, reply: () => json({ ok: true, result: { message_id: 50 } }) },
  ]);
  const out = await replyToTelegram({ account: tgAcct, text: "pic", media: [{ type: "image", url: "https://cdn.example/a.jpg" }], options: {}, fetchImpl, reply: { parentId: "-1001/42", rootId: "-1001/42" } });
  assert.ok(out.ok);
  const form = calls.find((c) => /sendPhoto/.test(c.url))!.body as FormData;
  assert.deepEqual(JSON.parse(String(form.get("reply_parameters"))), { message_id: 42, allow_sending_without_reply: true });
});

test("Matrix: a reply joins the root's thread (m.thread) and answers the parent (m.in_reply_to)", async () => {
  const mx = acct("matrix", { meta: { base: "https://matrix.example", roomId: "!room:example" } });
  const { fetchImpl, calls } = mockFetch([{ match: /send\/m\.room\.message/, reply: () => json({ event_id: "$e3" }) }]);
  const out = await replyToMatrix({ account: mx, text: "three", media: [], options: {}, idempotencyKey: "t:2", fetchImpl, reply: { parentId: "$e2", rootId: "$e1" } });
  assert.ok(out.ok);
  assert.deepEqual(bodyJson(calls[0])["m.relates_to"], { rel_type: "m.thread", event_id: "$e1", is_falling_back: true, "m.in_reply_to": { event_id: "$e2" } });
  assert.equal(bodyJson(calls[0]).body, "three");
});

// ---- Nostr --------------------------------------------------------------------------------------

const SK = "0000000000000000000000000000000000000000000000000000000000000003";
const PUB = publicKeyOf(SK);
const E1 = "a".repeat(64);
const E2 = "b".repeat(64);

function acceptAll() {
  const published: NostrEvent[] = [];
  class Ws implements WsLike {
    private handlers: Record<string, ((ev: { data?: unknown }) => void)[]> = {};
    constructor() {
      setTimeout(() => this.emit("open", {}), 0);
    }
    addEventListener(type: string, fn: (ev: { data?: unknown }) => void) {
      (this.handlers[type] ??= []).push(fn);
    }
    emit(type: string, ev: { data?: unknown }) {
      for (const fn of this.handlers[type] ?? []) fn(ev);
    }
    close() {}
    send(data: string) {
      const msg = JSON.parse(data) as unknown[];
      if (msg[0] !== "EVENT") return;
      const ev = msg[1] as NostrEvent;
      published.push(ev);
      setTimeout(() => this.emit("message", { data: JSON.stringify(["OK", ev.id, true, ""]) }), 0);
    }
  }
  const wsf: WsFactory = () => new Ws();
  return { wsf, published };
}

test("Nostr: NIP-10 marked e-tags (root, reply) and a p-tag; meta returns the event id", () => {
  const first = noteTemplate("two", 1, { parentId: E1, rootId: E1, pubkey: PUB });
  assert.deepEqual(first.tags, [["e", E1, "", "root"], ["p", PUB]]);
  const later = noteTemplate("three #tag", 1, { parentId: E2, rootId: E1, pubkey: PUB });
  assert.deepEqual(later.tags, [["e", E1, "", "root"], ["e", E2, "", "reply"], ["p", PUB], ["t", "tag"]]);
});

test("Nostr: a signed reply goes to the relays with its thread tags", async () => {
  const net = acceptAll();
  const account = acct("nostr", { accessToken: SK, meta: { mode: "nsec", pubkey: PUB, relays: ["wss://r.example.com"] } });
  const out = await replyToNostr({ account, text: "three", media: [], options: {}, reply: { parentId: E2, rootId: E1 } }, net.wsf);
  assert.ok(out.ok, !out.ok ? out.error : "");
  assert.equal(out.meta?.eventId, out.id);
  assert.ok(verifyEvent(net.published[0]));
  assert.deepEqual(net.published[0].tags.slice(0, 2), [["e", E1, "", "root"], ["e", E2, "", "reply"]]);
  const bad = await publishToNostr({ account, text: "x", media: [], options: {}, reply: { parentId: "note1xyz", rootId: E1 } }, net.wsf);
  assert.ok(!bad.ok && /unreadable/.test(bad.error));
  assert.equal(net.published.length, 1);
});

function obj(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
}
