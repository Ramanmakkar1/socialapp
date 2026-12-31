// Auto Post worker + fetcher against a fake pool and a fake fetch: no database, no network.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { mockFetch } from "../test-utils/mockFetch.ts";
import { AUTO_DISABLED_REASON, CHECK_INTERVAL_MS, DEFAULT_TEMPLATE, itemKey, parseFeed } from "./autoPost.ts";
import {
  createAutoPostFeed,
  fetchFeed,
  fetchPublicText,
  listAutoPostFeeds,
  loadFeedChannelOptions,
  previewFeed,
  runAutoPostFeeds,
  runFeedNow,
  updateAutoPostFeed,
  type AutoPostFeed,
} from "./autoPostFeeds.ts";
import { createSafeFetch, type Sender } from "./netGuard.ts";
import { checkCaption } from "./platforms.ts";
import type { SavePostInput } from "./savePost.ts";

const OWNER = "11111111-1111-4111-8111-111111111111";
const FEED_ID = "22222222-2222-4222-8222-222222222222";
const ACCOUNT_A = "33333333-3333-4333-8333-333333333333";
const ACCOUNT_B = "44444444-4444-4444-8444-444444444444";
const FEED_URL = "https://blog.example/feed.xml";

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

function rss(items: { title: string; link: string; guid?: string; date?: string; description?: string; extra?: string }[]): string {
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>Example Blog</title><link>https://blog.example/</link>${items
    .map(
      (i) =>
        `<item><title>${i.title}</title><link>${i.link}</link>${i.guid ? `<guid isPermaLink="false">${i.guid}</guid>` : ""}${i.date ? `<pubDate>${i.date}</pubDate>` : ""}${i.description ? `<description>${i.description}</description>` : ""}${i.extra ?? ""}</item>`,
    )
    .join("")}</channel></rss>`;
}

function xml(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "content-type": "application/rss+xml; charset=utf-8", ...headers } });
}

function feedRow(patch: Partial<AutoPostFeed> = {}): AutoPostFeed {
  return {
    id: FEED_ID,
    user_id: OWNER,
    title: "Blog",
    url: FEED_URL,
    platforms: ["bluesky", "linkedin"],
    accounts: {},
    template: DEFAULT_TEMPLATE,
    use_ai: false,
    attach_image: false,
    start_with_latest: false,
    action: "draft",
    enabled: true,
    baseline_done: true,
    watch_from: new Date("2026-12-10T00:00:00Z"),
    last_checked_at: null,
    last_item_title: null,
    last_item_url: null,
    last_item_at: null,
    last_error: null,
    consecutive_failures: 0,
    disabled_reason: null,
    created_at: new Date("2026-12-10T00:00:00Z"),
    ...patch,
  };
}

/**
 * A small in-memory stand-in for the two Auto Post tables. `known` = item hashes already recorded
 * for the feed (the unique index): the claim INSERT reports `inserted` only for new ones.
 */
function world(opts: { due?: AutoPostFeed[]; known?: string[]; extra?: FakeHandler[] } = {}) {
  const known = new Set(opts.known ?? []);
  const itemStatus = new Map<string, { status: string; note: unknown; postId?: unknown }>();
  const rowHash = new Map<string, string>();
  let due = opts.due ?? [];
  let seq = 0;
  const feedUpdates: { sql: string; params: unknown[] }[] = [];
  const handlers: FakeHandler[] = [
    ...(opts.extra ?? []),
    {
      // The worker's claim: each due feed is handed out once.
      match: /^update socialapp\.autopost_feeds f set next_check_at = now\(\) \+ interval '1 hour'/,
      reply: (params, sql) => {
        if (/for update skip locked/.test(sql)) {
          const out = due.slice(0, Number(params[0]));
          due = due.slice(out.length);
          return out;
        }
        return due.filter((f) => f.id === params[0] && f.user_id === params[1]);
      },
    },
    {
      match: /^insert into socialapp\.autopost_items/,
      reply: (params) =>
        (params[1] as string[]).map((hash) => {
          const inserted = !known.has(hash);
          known.add(hash);
          const id = String(++seq);
          rowHash.set(id, hash);
          if (inserted) itemStatus.set(hash, { status: "pending", note: null });
          return { id, item_hash: hash, inserted };
        }),
    },
    {
      match: /^update socialapp\.autopost_items set status = \$2, note = \$3 where id = any/,
      reply: (params) => {
        for (const id of params[0] as string[]) itemStatus.set(rowHash.get(id)!, { status: String(params[1]), note: params[2] });
        return [];
      },
    },
    {
      match: /^update socialapp\.autopost_items set status = 'posted'/,
      reply: (params) => {
        itemStatus.set(rowHash.get(String(params[0]))!, { status: "posted", note: params[2], postId: params[1] });
        return [];
      },
    },
    {
      match: /^update socialapp\.autopost_items set status = 'failed'/,
      reply: (params) => {
        itemStatus.set(rowHash.get(String(params[0]))!, { status: "failed", note: params[1] });
        return [];
      },
    },
    {
      match: /^delete from socialapp\.autopost_items where id = any/,
      reply: (params) => {
        for (const id of params[0] as string[]) {
          const hash = rowHash.get(id)!;
          known.delete(hash);
          itemStatus.delete(hash);
        }
        return [];
      },
    },
    { match: /^delete from socialapp\.autopost_items where id in/, reply: () => [] },
    {
      match: /^update socialapp\.autopost_feeds set last_checked_at/,
      reply: (params, sql) => {
        feedUpdates.push({ sql, params });
        // recordFailure: $4 = "switch off now".
        return /returning enabled/.test(sql) ? [{ enabled: params[3] !== true }] : [];
      },
    },
    { match: /^update socialapp\.scheduled_posts set created_via='autopost'/, reply: () => [] },
  ];
  const { pool, calls } = createFakePool(handlers);
  restore = installFakePool(pool);
  const saved: { userId: string; input: SavePostInput; saveAs: unknown }[] = [];
  const savePost = async (userId: string, input: SavePostInput, saveAs?: unknown) => {
    saved.push({ userId, input, saveAs });
    return { ok: true as const, id: `post-${saved.length}` };
  };
  return { calls, saved, savePost, itemStatus, feedUpdates, known };
}

const keyOf = (xmlText: string, index: number) => {
  const parsed = parseFeed(xmlText, FEED_URL);
  if (!parsed.ok) throw new Error(parsed.error);
  return itemKey(parsed.feed.items[index]);
};

describe("fetchPublicText / fetchFeed", () => {
  it("fetches with a plain GET, no credentials, and parses the feed", async () => {
    const { fetchImpl, calls } = mockFetch([{ match: /blog\.example/, reply: () => xml(rss([{ title: "Hello", link: "https://blog.example/hello" }])) }]);
    const r = await fetchFeed(` ${FEED_URL} `, { fetchImpl });
    assert.equal(r.ok && r.feed.items[0].title, "Hello");
    assert.equal(calls[0].method, "GET");
    assert.equal(calls[0].headers.cookie, undefined);
    assert.equal(calls[0].headers.authorization, undefined);
    assert.match(calls[0].headers["user-agent"], /PoskooFeedReader/);
  });

  it("refuses bad addresses without any request", async () => {
    const { fetchImpl, calls } = mockFetch([]);
    for (const bad of ["", "ftp://blog.example/feed", "https://u:p@blog.example/feed", "http://localhost:3000/feed", "file:///etc/passwd"]) {
      const r = await fetchFeed(bad, { fetchImpl });
      assert.equal(r.ok, false, bad);
    }
    assert.equal(calls.length, 0);
  });

  it("the default fetcher refuses internal IP addresses (no network is touched)", async () => {
    for (const url of ["http://127.0.0.1/feed", "http://169.254.169.254/latest/meta-data/", "http://[::1]/feed", "http://10.0.0.5/rss", "http://192.168.1.1/rss"]) {
      const r = await fetchFeed(url);
      assert.equal(r.ok, false, url);
      assert.match(r.ok ? "" : r.error, /private network/, url);
    }
  });

  it("a redirect to an internal host is refused, and the redirect limit holds", async () => {
    const sent: string[] = [];
    const resolver = async (host: string) => [{ address: host === "internal.example" ? "10.0.0.8" : "93.184.216.34", family: 4 as const }];
    const toInternal: Sender = async (url) => {
      sent.push(url.href);
      return new Response(null, { status: 302, headers: { location: "http://internal.example/admin" } });
    };
    const a = await fetchFeed(FEED_URL, { fetchImpl: createSafeFetch({ resolver, send: toInternal, maxRedirects: 3 }) });
    assert.match(a.ok ? "" : a.error, /private network/);
    assert.deepEqual(sent, [FEED_URL]);

    const toMetadata: Sender = async () => new Response(null, { status: 301, headers: { location: "http://169.254.169.254/latest/" } });
    const b = await fetchFeed(FEED_URL, { fetchImpl: createSafeFetch({ resolver, send: toMetadata, maxRedirects: 3 }) });
    assert.match(b.ok ? "" : b.error, /private network/);

    let hops = 0;
    const loop: Sender = async (url) => {
      hops += 1;
      return new Response(null, { status: 302, headers: { location: `${url.origin}/next${hops}` } });
    };
    const c = await fetchFeed(FEED_URL, { fetchImpl: createSafeFetch({ resolver, send: loop, maxRedirects: 3 }) });
    assert.match(c.ok ? "" : c.error, /redirects too many times/);
    assert.equal(hops, 4);
  });

  it("reports HTTP errors, oversize bodies (declared or streamed) and web pages", async () => {
    const run = async (reply: () => Response, maxBytes?: number) => {
      const { fetchImpl } = mockFetch([{ match: /./, reply }]);
      const r = await fetchPublicText(FEED_URL, { fetchImpl, maxBytes });
      return r.ok ? `ok:${r.text.length}` : r.error;
    };
    assert.match(await run(() => xml("gone", 404)), /HTTP 404/);
    assert.match(await run(() => xml("x", 200, { "content-length": String(50 * 1024 * 1024) })), /larger than 2 MB/);
    // No content-length: the stream is cut as soon as it passes the cap.
    let pulled = 0;
    const endless = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled += 1;
            controller.enqueue(new Uint8Array(64 * 1024));
          },
        }),
        { status: 200 },
      );
    assert.match(await run(endless, 256 * 1024), /larger than 1 MB/);
    assert.ok(pulled < 20, `read ${pulled} chunks`);
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => new Response("<!doctype html><html><body>Hi</body></html>", { status: 200, headers: { "content-type": "text/html" } }) }]);
    const page = await fetchFeed(FEED_URL, { fetchImpl });
    assert.match(page.ok ? "" : page.error, /web page, not an RSS or Atom feed/);
  });

  it("gives up on a server that never answers", async () => {
    let aborted = false;
    const hang = ((_: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new Error("aborted"));
        });
      })) as unknown as typeof fetch;
    const started = Date.now();
    const r = await fetchPublicText(FEED_URL, { fetchImpl: hang, timeoutMs: 30 });
    assert.match(r.ok ? "" : r.error, /took longer than/);
    assert.equal(aborted, true);
    assert.ok(Date.now() - started < 1000);
  });

  it("network failures become a friendly message, never an exception", async () => {
    const boom = (async () => {
      throw new TypeError("fetch failed: ECONNRESET 10.1.2.3:443");
    }) as unknown as typeof fetch;
    const r = await fetchFeed(FEED_URL, { fetchImpl: boom });
    assert.equal(r.ok ? "" : r.error, "We couldn't reach that feed. Check the address and try again.");
  });

  it("honours the charset of the header or the XML declaration", async () => {
    const latin = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><rss><channel><title>Caf\xe9</title></channel></rss>', "latin1");
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => new Response(latin, { status: 200, headers: { "content-type": "text/xml" } }) }]);
    const r = await fetchFeed(FEED_URL, { fetchImpl });
    assert.equal(r.ok && r.feed.title, "Café");
  });

  it("previewFeed returns the title and the latest three items", async () => {
    const body = rss([1, 2, 3, 4, 5].map((n) => ({ title: `Post ${n}`, link: `https://blog.example/${n}` })));
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    assert.deepEqual(await previewFeed(FEED_URL, { fetchImpl }), { ok: true, title: "Example Blog", itemCount: 5, latest: ["Post 1", "Post 2", "Post 3"] });
    assert.deepEqual(await previewFeed("nope", { fetchImpl }), { ok: false, error: "That is not a valid address. It should start with https://" });
  });
});

describe("runAutoPostFeeds", () => {
  const OLD = { title: "Old post", link: "https://blog.example/old", guid: "old", date: "Tue, 01 Dec 2026 10:00:00 GMT" };
  const NEW = { title: "New post", link: "https://blog.example/new", guid: "new", date: "Tue, 15 Dec 2026 10:00:00 GMT", description: "What is new." };

  it("does nothing when no feed is due", async () => {
    const w = world();
    const { fetchImpl, calls } = mockFetch([]);
    assert.deepEqual(await runAutoPostFeeds({ fetchImpl, savePost: w.savePost }), { checked: 0, created: 0, drafts: 0, failed: 0, disabled: 0 });
    assert.equal(calls.length, 0);
    assert.equal(w.calls.length, 1);
  });

  it("claims due feeds with skip locked, a bounded number per run, an hour apart", async () => {
    const w = world();
    await runAutoPostFeeds({ limit: 500 });
    const claim = w.calls[0];
    assert.match(claim.sql, /set next_check_at = now\(\) \+ interval '1 hour'/);
    assert.match(claim.sql, /where f2\.enabled and f2\.next_check_at <= now\(\)/);
    assert.match(claim.sql, /for update skip locked/);
    assert.deepEqual(claim.params, [20]);
  });

  it("first check of a new feed records the backlog and posts nothing", async () => {
    const body = rss([NEW, OLD].map((i) => ({ ...i, date: "Tue, 01 Dec 2026 10:00:00 GMT" })));
    const w = world({ due: [feedRow({ baseline_done: false })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.deepEqual(r, { checked: 1, created: 0, drafts: 0, failed: 0, disabled: 0 });
    assert.equal(w.saved.length, 0);
    assert.deepEqual([...w.itemStatus.values()].map((s) => s.status), ["seen", "seen"]);
    // Success: baseline done, failures reset, next check in an hour.
    assert.match(w.feedUpdates[0].sql, /baseline_done = true, consecutive_failures = 0/);
    assert.equal(w.feedUpdates[0].params[5], CHECK_INTERVAL_MS);
  });

  it("'start with the latest existing item' posts exactly one item on the first check", async () => {
    const body = rss([NEW, OLD].map((i) => ({ ...i, date: undefined })));
    const w = world({ due: [feedRow({ baseline_done: false, start_with_latest: true })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.equal(r.drafts, 1);
    assert.equal(w.saved.length, 1);
    assert.equal(w.saved[0].input.caption, "New post\n\nhttps://blog.example/new");
    assert.equal(w.itemStatus.get(keyOf(body, 1))?.status, "seen");
  });

  it("a new item becomes one post through savePost, tagged as created by Auto Post", async () => {
    const body = rss([NEW, OLD]);
    const w = world({ due: [feedRow({ accounts: { bluesky: [ACCOUNT_A], x: [ACCOUNT_B] } })], known: [keyOf(body, 1)] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.deepEqual(r, { checked: 1, created: 0, drafts: 1, failed: 0, disabled: 0 });
    assert.equal(w.saved.length, 1);
    const { userId, input, saveAs } = w.saved[0];
    assert.equal(userId, OWNER);
    assert.equal(saveAs, undefined);
    assert.deepEqual(input, {
      caption: "New post\n\nhttps://blog.example/new",
      platforms: ["bluesky", "linkedin"],
      overrides: {},
      accounts: { bluesky: [ACCOUNT_A] },
      mediaUrls: [],
      mode: "draft",
      scheduledAt: null,
    });
    assert.deepEqual(w.itemStatus.get(keyOf(body, 0)), { status: "posted", note: null, postId: "post-1" });
    assert.ok(w.calls.some((c) => /set created_via='autopost' where id=\$1/.test(c.sql) && c.params[0] === "post-1"));
    // last item + last error cleared.
    const done = w.feedUpdates[0].params;
    assert.deepEqual(done.slice(0, 5), [FEED_ID, null, "New post", "https://blog.example/new", true]);
  });

  it("a text-only network gets its own post without the picture; the others keep it", async () => {
    const item = { ...NEW, extra: '<enclosure url="https://cdn.example/new.jpg" type="image/jpeg"/>' };
    const body = rss([item, OLD]);
    const w = world({ due: [feedRow({ platforms: ["bluesky", "devto"], attach_image: true })], known: [keyOf(body, 1)] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.deepEqual(w.saved.map((s) => [s.input.platforms, s.input.mediaUrls]), [[["bluesky"], ["https://cdn.example/new.jpg"]], [["devto"], []]]);
  });

  it("never posts an item twice: a second run, and an overlapping run that lost the insert, post nothing", async () => {
    const body = rss([NEW, OLD]);
    const w = world({ due: [feedRow(), feedRow()], known: [keyOf(body, 1)] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    // Both "runs" claim the same feed row (as if next_check_at had been reset between them).
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.equal(r.checked, 2);
    assert.equal(w.saved.length, 1);
    const again = world({ due: [feedRow()], known: [...w.known] });
    await runAutoPostFeeds({ fetchImpl, savePost: again.savePost });
    assert.equal(again.saved.length, 0);
  });

  it("the claim is one INSERT ... ON CONFLICT per check and duplicate ids in a feed are sent once", async () => {
    const body = rss([NEW, { ...NEW, title: "Same guid again" }, OLD]);
    const w = world({ due: [feedRow()] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    const inserts = w.calls.filter((c) => c.sql.startsWith("insert into socialapp.autopost_items"));
    assert.equal(inserts.length, 1);
    assert.match(inserts[0].sql, /on conflict \(feed_id, item_hash\) do update set last_seen_at = now\(\) returning id, item_hash, \(xmax = 0\) as inserted/);
    assert.equal((inserts[0].params[1] as string[]).length, 2);
    assert.equal(w.saved.length, 1);
  });

  it("a site that re-issues every id posts none of its old articles, and a flood is capped at 3", async () => {
    const old = Array.from({ length: 20 }, (_, n) => ({ title: `Old ${n}`, link: `https://blog.example/o${n}`, guid: `v2-${n}`, date: "Tue, 01 Dec 2026 10:00:00 GMT" }));
    const w = world({ due: [feedRow()] });
    const a = mockFetch([{ match: /./, reply: () => xml(rss(old)) }]);
    await runAutoPostFeeds({ fetchImpl: a.fetchImpl, savePost: w.savePost });
    assert.equal(w.saved.length, 0);
    assert.ok([...w.itemStatus.values()].every((s) => s.status === "skipped"));

    const flood = Array.from({ length: 10 }, (_, n) => ({ title: `Fresh ${n}`, link: `https://blog.example/f${n}`, guid: `f-${n}`, date: `${11 + n} Dec 2026 10:00:00 GMT` }));
    const w2 = world({ due: [feedRow({ action: "now", platforms: ["bluesky"] })] });
    const b = mockFetch([{ match: /./, reply: () => xml(rss(flood)) }]);
    const now = new Date("2026-12-21T12:00:00Z");
    const r = await runAutoPostFeeds({ fetchImpl: b.fetchImpl, savePost: w2.savePost, now: () => now });
    assert.equal(r.created, 3);
    // Oldest of the newest three first, a few minutes apart, each more than a minute ahead.
    assert.deepEqual(w2.saved.map((s) => s.input.caption.split("\n")[0]), ["Fresh 7", "Fresh 8", "Fresh 9"]);
    assert.deepEqual(w2.saved.map((s) => s.input.mode), ["schedule", "schedule", "schedule"]);
    assert.deepEqual(w2.saved.map((s) => s.input.scheduledAt), ["2026-12-21T12:02:00.000Z", "2026-12-21T12:07:00.000Z", "2026-12-21T12:12:00.000Z"]);
    assert.equal([...w2.itemStatus.values()].filter((s) => s.status === "skipped").length, 7);
  });

  it("Pinterest, LinkedIn and Business Profile get a separate draft; the other networks follow the action", async () => {
    const w = world({ due: [feedRow({ action: "queue", platforms: ["bluesky", "linkedin", "pinterest", "gbp"] })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([NEW])) }]);
    await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.equal(w.saved.length, 2);
    const draft = w.saved.find((s) => s.input.mode === "draft");
    const queued = w.saved.find((s) => s.input.mode === "queue");
    assert.deepEqual(draft?.input.platforms, ["linkedin", "pinterest", "gbp"]);
    assert.equal(draft?.input.scheduledAt, null);
    assert.deepEqual(queued?.input.platforms, ["bluesky"]);
  });

  it("a feed posting only to draft-only networks saves a draft even when set to post right away", async () => {
    const w = world({ due: [feedRow({ action: "now", platforms: ["linkedin"] })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([NEW])) }]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.equal(w.saved.length, 1);
    assert.equal(w.saved[0].input.mode, "draft");
    assert.equal(w.saved[0].input.scheduledAt, null);
    assert.equal(r.drafts, 1);
    assert.equal(r.created, 0);
  });

  it("'Add to queue' uses queue mode", async () => {
    const w = world({ due: [feedRow({ action: "queue", platforms: ["bluesky"] })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([NEW])) }]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.equal(r.created, 1);
    assert.equal(w.saved[0].input.mode, "queue");
    assert.equal(w.saved[0].input.scheduledAt, null);
  });

  it("when scheduling is refused the post is kept as a draft with the reason", async () => {
    const w = world({ due: [feedRow({ action: "queue", platforms: ["bluesky"] })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([NEW])) }]);
    const modes: string[] = [];
    const savePost = async (_: string, input: SavePostInput) => {
      modes.push(input.mode);
      return input.mode === "draft" ? { ok: true as const, id: "draft-1" } : { ok: false as const, error: "Set a posting schedule in Settings first." };
    };
    const r = await runAutoPostFeeds({ fetchImpl, savePost });
    assert.deepEqual(modes, ["queue", "draft"]);
    assert.deepEqual(r, { checked: 1, created: 0, drafts: 1, failed: 0, disabled: 0 });
    const item = [...w.itemStatus.values()][0];
    assert.equal(item.status, "posted");
    assert.equal(item.note, "Saved as a draft instead. Set a posting schedule in Settings first.");
    // Not a failed check: the note is shown, the failure count is reset.
    assert.match(w.feedUpdates[0].sql, /consecutive_failures = 0/);
    assert.equal(w.feedUpdates[0].params[1], item.note);
  });

  it("a post that cannot be created at all is marked failed (not retried) and counts as a failed check", async () => {
    const w = world({ due: [feedRow({ consecutive_failures: 2 })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([NEW])) }]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: async () => ({ ok: false as const, error: "That Bluesky account isn't connected any more." }) });
    assert.deepEqual(r, { checked: 1, created: 0, drafts: 0, failed: 1, disabled: 0 });
    assert.equal([...w.itemStatus.values()][0].status, "failed");
    const p = w.feedUpdates[0].params;
    assert.match(String(p[1]), /a post could not be created: That Bluesky account/);
    assert.equal(p[2], true, "the baseline still counts as done");
    assert.equal(p[3], false);
    assert.equal(p[5], 4 * CHECK_INTERVAL_MS);
  });

  it("captions are fitted per network and the link always survives", async () => {
    const long = { title: "A very long headline ".repeat(12).trim(), link: "https://blog.example/a/really/long/path/that-must-survive", guid: "long", date: NEW.date, description: "Body text. ".repeat(80) };
    const w = world({ due: [feedRow({ platforms: ["bluesky", "x", "linkedin", "threads"], template: "{title}\n\n{summary}\n\n{link} #news #blog" })] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([long])) }]);
    await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    const { input } = w.saved[0];
    assert.deepEqual(Object.keys(input.overrides).sort(), ["bluesky", "threads", "x"]);
    for (const platform of ["bluesky", "x", "threads", "linkedin"] as const) {
      const text = input.overrides[platform] ?? input.caption;
      assert.deepEqual(checkCaption(platform, text).errors, [], platform);
      assert.ok(text.includes(long.link), `${platform} keeps the link`);
    }
    assert.ok(input.caption.includes("Body text."));
  });

  it("'Write with AI' uses the AI text plus the link; when AI is unavailable the template is used", async () => {
    const body = rss([NEW]);
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(body) }]);
    const asked: string[] = [];
    const w = world({ due: [feedRow({ use_ai: true, template: "{title} | {link}" })] });
    await runAutoPostFeeds({
      fetchImpl,
      savePost: w.savePost,
      writeWithAi: async (ownerId, item) => {
        asked.push(`${ownerId}:${item.title}`);
        return "You will want to read this one.";
      },
    });
    assert.deepEqual(asked, [`${OWNER}:New post`]);
    assert.equal(w.saved[0].input.caption, "You will want to read this one.\n\nhttps://blog.example/new");

    const w2 = world({ due: [feedRow({ use_ai: true, template: "{title} | {link}" })] });
    await runAutoPostFeeds({ fetchImpl, savePost: w2.savePost, writeWithAi: async () => null });
    assert.equal(w2.saved[0].input.caption, "New post | https://blog.example/new");
    assert.match(String([...w2.itemStatus.values()][0].note), /template was used/);

    // The template feed never calls the AI.
    const w3 = world({ due: [feedRow()] });
    await runAutoPostFeeds({ fetchImpl, savePost: w3.savePost, writeWithAi: async () => assert.fail("AI must not be called") });
    assert.equal(w3.saved.length, 1);
  });

  it("'Attach the article image' uses the enclosure, else the page's og:image, and only usable images", async () => {
    const withEnclosure = { ...NEW, extra: '<enclosure url="https://cdn.example/new.jpg" type="image/jpeg"/>' };
    const run = async (item: typeof NEW & { extra?: string }, page: Response | null, attach = true) => {
      const w = world({ due: [feedRow({ attach_image: attach })] });
      const { fetchImpl, calls } = mockFetch([
        { match: /feed\.xml/, reply: () => xml(rss([item])) },
        { match: /blog\.example\/new/, reply: () => page ?? new Response("nope", { status: 500 }) },
      ]);
      await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
      return { media: w.saved[0].input.mediaUrls, requests: calls.length };
    };
    const html = (meta: string) => new Response(`<html><head>${meta}</head></html>`, { status: 200, headers: { "content-type": "text/html" } });
    assert.deepEqual(await run(withEnclosure, null), { media: ["https://cdn.example/new.jpg"], requests: 1 });
    assert.deepEqual(await run(NEW, html('<meta property="og:image" content="/img/og.png">')), { media: ["https://blog.example/img/og.png"], requests: 2 });
    assert.deepEqual((await run(NEW, html('<meta property="og:image" content="http://blog.example/insecure.png">'))).media, []);
    assert.deepEqual((await run(NEW, html('<meta property="og:image" content="https://blog.example/og.webp">'))).media, []);
    assert.deepEqual((await run(NEW, null)).media, []);
    assert.deepEqual(await run(withEnclosure, null, false), { media: [], requests: 1 });
  });

  it("a feed that fails is retried with a growing delay and switched off on the 10th failure in a row", async () => {
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml("down", 503) }]);
    const w = world({ due: [feedRow({ consecutive_failures: 0, baseline_done: false })] });
    const first = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.deepEqual(first, { checked: 1, created: 0, drafts: 0, failed: 1, disabled: 0 });
    let p = w.feedUpdates[0].params;
    assert.match(w.feedUpdates[0].sql, /consecutive_failures = consecutive_failures \+ 1/);
    assert.deepEqual(p, [FEED_ID, "The feed address answered with an error (HTTP 503).", false, false, AUTO_DISABLED_REASON, CHECK_INTERVAL_MS]);
    assert.equal(w.calls.some((c) => /autopost_items/.test(c.sql) && !/^delete/.test(c.sql)), false, "nothing is recorded for a failed fetch");

    const w2 = world({ due: [feedRow({ consecutive_failures: 9 })] });
    const tenth = await runAutoPostFeeds({ fetchImpl, savePost: w2.savePost });
    assert.deepEqual(tenth, { checked: 1, created: 0, drafts: 0, failed: 1, disabled: 1 });
    p = w2.feedUpdates[0].params;
    assert.equal(p[3], true);
    assert.match(String(p[4]), /Switched off after 10 failed checks in a row/);
    assert.match(w2.feedUpdates[0].sql, /enabled = case when \$4 then false else enabled end/);
  });

  it("one broken feed does not stop the others, and the worker never throws", async () => {
    const good = feedRow({ id: "55555555-5555-4555-8555-555555555555", url: "https://good.example/feed.xml" });
    const w = world({ due: [feedRow({ url: "https://bad.example/feed.xml" }), good] });
    const { fetchImpl } = mockFetch([
      { match: /bad\.example/, reply: () => { throw new Error("socket hang up"); } },
      { match: /good\.example/, reply: () => xml(rss([NEW])) },
    ]);
    const r = await runAutoPostFeeds({ fetchImpl, savePost: w.savePost });
    assert.deepEqual(r, { checked: 2, created: 0, drafts: 1, failed: 1, disabled: 0 });

    const broken = createFakePool([{ match: /autopost_feeds/, reply: () => { throw Object.assign(new Error('relation "socialapp.autopost_feeds" does not exist'), { code: "42P01" }); } }]);
    restore?.();
    restore = installFakePool(broken.pool);
    assert.deepEqual(await runAutoPostFeeds({ fetchImpl }), { checked: 0, created: 0, drafts: 0, failed: 0, disabled: 0 });
    assert.deepEqual(await listAutoPostFeeds(OWNER), []);
    const now = await runFeedNow(OWNER, FEED_ID, { fetchImpl });
    assert.match(now.error ?? "", /still being set up/);
  });

  it("'Run now' checks only the owner's own feed", async () => {
    const w = world({ due: [feedRow()] });
    const { fetchImpl } = mockFetch([{ match: /./, reply: () => xml(rss([NEW])) }]);
    const other = await runFeedNow("99999999-9999-4999-8999-999999999999", FEED_ID, { fetchImpl, savePost: w.savePost });
    assert.equal(other.ok, false);
    assert.match(other.error ?? "", /wasn't found/);
    assert.equal(w.saved.length, 0);
    const mine = await runFeedNow(OWNER, FEED_ID, { fetchImpl, savePost: w.savePost });
    assert.deepEqual(mine, { ok: true, created: 0, drafts: 1, error: null, disabled: false });
  });
});

describe("settings", () => {
  const social = [
    { id: ACCOUNT_A, platform: "bluesky", username: "one.bsky.social", page_name: null, auth_type: null, page_id: null },
    { id: ACCOUNT_B, platform: "bluesky", username: "two.bsky.social", page_name: null, auth_type: null, page_id: null },
    { id: "66666666-6666-4666-8666-666666666666", platform: "instagram", username: "shop", page_name: "Shop Page", auth_type: "facebook_login", page_id: "123" },
    { id: "77777777-7777-4777-8777-777777777777", platform: "tiktok", username: "clips", page_name: null, auth_type: null, page_id: null },
  ];
  const base: FakeHandler[] = [
    { match: /from socialapp\.social_accounts where user_id=\$1 and status='active' order by created_at/, reply: () => social },
    { match: /select id from socialapp\.social_accounts where user_id=\$1 and platform=\$2 and id = any/, reply: (params) => (params[2] as string[]).filter((id) => social.some((s) => s.id === id)).map((id) => ({ id })) },
    { match: /from socialapp\.users|billing_subscriptions|workspace/, reply: () => [] },
  ];
  const form = { title: "Blog", url: FEED_URL, platforms: ["bluesky", "facebook"], accounts: { bluesky: [ACCOUNT_B] }, template: "", useAi: false, attachImage: true, startWithLatest: false, action: "queue" };
  const okFetch = () => mockFetch([{ match: /./, reply: () => xml(rss([{ title: "Hello", link: "https://blog.example/hello" }])) }]);

  it("offers connected networks (Facebook through Instagram), with account pickers where there are several, never video-only ones", async () => {
    world({ extra: base });
    const options = await loadFeedChannelOptions(OWNER);
    assert.deepEqual(options.map((o) => `${o.platform}:${o.accounts.length}`), ["instagram:0", "facebook:0", "bluesky:2"]);
    assert.deepEqual(options[2].accounts.map((a) => a.name), ["@one.bsky.social", "@two.bsky.social"]);
  });

  it("creates a feed after checking the plan limit and fetching it once", async () => {
    let inserted: unknown[] | null = null;
    const w = world({
      extra: [
        ...base,
        { match: /select count\(\*\)::int as n from socialapp\.autopost_feeds/, reply: () => [{ n: 0 }] },
        { match: /^insert into socialapp\.autopost_feeds/, reply: (params) => ((inserted = params), [{ id: FEED_ID }]) },
      ],
    });
    const { fetchImpl, calls } = okFetch();
    assert.deepEqual(await createAutoPostFeed(OWNER, form, { fetchImpl }), { ok: true, id: FEED_ID });
    assert.equal(calls.length, 1);
    assert.deepEqual(inserted, [OWNER, "Blog", FEED_URL, ["bluesky", "facebook"], JSON.stringify({ bluesky: [ACCOUNT_B] }), DEFAULT_TEMPLATE, false, true, false, "queue"]);
    assert.equal(w.saved.length, 0);
  });

  it("refuses over the plan limit (Free: 1 feed) before any request is made", async () => {
    world({ extra: [...base, { match: /select count\(\*\)::int as n from socialapp\.autopost_feeds/, reply: () => [{ n: 1 }] }] });
    const { fetchImpl, calls } = okFetch();
    const r = await createAutoPostFeed(OWNER, form, { fetchImpl });
    assert.match(r.ok ? "" : r.error, /The Free plan includes 1 Auto post feed and it is in use/);
    assert.equal(calls.length, 0);
  });

  it("refuses a channel that is not connected, an account of another workspace, and an address that is not a feed", async () => {
    world({ extra: [...base, { match: /select count\(\*\)::int as n from socialapp\.autopost_feeds/, reply: () => [{ n: 0 }] }] });
    const { fetchImpl } = okFetch();
    const err = async (patch: Record<string, unknown>, f = fetchImpl) => {
      const r = await createAutoPostFeed(OWNER, { ...form, ...patch }, { fetchImpl: f });
      return r.ok ? "" : r.error;
    };
    assert.match(await err({ platforms: ["linkedin"] }), /not connected any more/);
    assert.match(await err({ platforms: ["tiktok"] }), /not connected any more/);
    assert.match(await err({ accounts: { bluesky: ["88888888-8888-4888-8888-888888888888"] } }), /Bluesky account isn't connected any more/);
    const page = mockFetch([{ match: /./, reply: () => new Response("<html></html>", { status: 200 }) }]);
    assert.match(await err({}, page.fetchImpl), /web page, not an RSS or Atom feed/);
    assert.match(await err({ url: "http://localhost/feed" }), /private network/);
  });

  it("says Auto Post is being set up while the migration has not run", async () => {
    world({
      extra: [
        ...base,
        { match: /autopost_feeds/, reply: () => { throw Object.assign(new Error("missing"), { code: "42P01" }); } },
      ],
    });
    const r = await createAutoPostFeed(OWNER, form, okFetch());
    assert.match(r.ok ? "" : r.error, /still being set up/);
  });

  it("changing the address starts the feed over; other edits keep what it has seen", async () => {
    const run = async (currentUrl: string) => {
      const w = world({
        extra: [
          ...base,
          { match: /^select url from socialapp\.autopost_feeds where id=\$1 and user_id=\$2/, reply: () => [{ url: currentUrl }] },
          { match: /^update socialapp\.autopost_feeds set title=\$3/, reply: () => [{ id: FEED_ID }] },
          { match: /^delete from socialapp\.autopost_items where feed_id=\$1/, reply: () => [] },
        ],
      });
      const { fetchImpl, calls } = okFetch();
      const r = await updateAutoPostFeed(OWNER, FEED_ID, form, { fetchImpl });
      assert.deepEqual(r, { ok: true, id: FEED_ID });
      const update = w.calls.find((c) => c.sql.startsWith("update socialapp.autopost_feeds set title"))!;
      return { urlChanged: update.params[11], fetched: calls.length, forgot: w.calls.some((c) => /^delete from socialapp\.autopost_items where feed_id/.test(c.sql)), sql: update.sql };
    };
    const same = await run(FEED_URL);
    assert.deepEqual([same.urlChanged, same.fetched, same.forgot], [false, 0, false]);
    const moved = await run("https://old.example/feed.xml");
    assert.deepEqual([moved.urlChanged, moved.fetched, moved.forgot], [true, 1, true]);
    assert.match(moved.sql, /watch_from = case when \$12 then now\(\) else watch_from end/);
    assert.match(moved.sql, /where id=\$1 and user_id=\$2/);
  });
});
