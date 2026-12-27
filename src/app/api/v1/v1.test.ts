// Route-level tests for the REST public API: real route handlers, fake database.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createFakePool, installFakePool, type FakeCall, type FakeHandler } from "../../../test-utils/fakePool.ts";
import { hashToken } from "../../../lib/password.ts";
import { resetRateLimits } from "../../../lib/rateLimit.ts";
import { REST_KEY_LIMIT_PER_MINUTE, resetIdempotencyCache } from "../../../lib/restApi.ts";
import { GET as getMe, OPTIONS as optionsMe } from "./me/route.ts";
import { GET as getChannels } from "./channels/route.ts";
import { GET as getNextSlot } from "./channels/[id]/next-slot/route.ts";
import { GET as getPosts, POST as postPosts } from "./posts/route.ts";
import { DELETE as deletePostRoute, GET as getPostRoute, PATCH as patchPostRoute } from "./posts/[id]/route.ts";
import { GET as getMedia, POST as postMedia } from "./media/route.ts";
import { POST as postFromUrl } from "./media/from-url/route.ts";
import { GET as getAnalytics } from "./analytics/summary/route.ts";
import { GET as getContacts } from "./contacts/route.ts";
import { GET as getOpenApi } from "./openapi.json/route.ts";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const KEY_PUBLISH = "poskoo_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; // U1, may publish
const KEY_DRAFT = "poskoo_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"; // U1, draft-only
const KEY_OTHER = "poskoo_cccccccccccccccccccccccccccccccc"; // U2, may publish
const NEW_POST = "33333333-3333-4333-8333-333333333333";
const MY_DRAFT = "44444444-4444-4444-8444-444444444444";
const MY_SCHEDULED = "55555555-5555-4555-8555-555555555555";
const MY_PUBLISHING = "66666666-6666-4666-8666-666666666666";
const THEIR_POST = "77777777-7777-4777-8777-777777777777";
const MY_IG = "88888888-8888-4888-8888-888888888888";
const THEIR_IG = "99999999-9999-4999-8999-999999999999";
const THEIR_ASSET = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const KEYS = [
  { id: "k1", user_id: U1, can_publish: true, hash: hashToken(KEY_PUBLISH) },
  { id: "k2", user_id: U1, can_publish: false, hash: hashToken(KEY_DRAFT) },
  { id: "k3", user_id: U2, can_publish: true, hash: hashToken(KEY_OTHER) },
];

type FakePost = { id: string; user_id: string; caption: string; status: string; scheduled_at: string | null; media: unknown[]; tags: string[] };
const future = () => new Date(Date.now() + 86_400_000).toISOString();

function seedPosts(): FakePost[] {
  return [
    { id: MY_DRAFT, user_id: U1, caption: "my draft", status: "draft", scheduled_at: null, media: [], tags: ["launch"] },
    { id: MY_SCHEDULED, user_id: U1, caption: "my scheduled", status: "scheduled", scheduled_at: future(), media: [], tags: [] },
    { id: MY_PUBLISHING, user_id: U1, caption: "going out", status: "publishing", scheduled_at: new Date().toISOString(), media: [], tags: [] },
    { id: THEIR_POST, user_id: U2, caption: "not yours", status: "draft", scheduled_at: null, media: [], tags: [] },
  ];
}

const ACCOUNTS = [
  { id: MY_IG, user_id: U1, platform: "instagram", username: "mine", status: "active", page_name: null, auth_type: null, page_id: null, created_at: "2026-11-01T00:00:00Z" },
  { id: THEIR_IG, user_id: U2, platform: "instagram", username: "theirs", status: "expired", page_name: null, auth_type: null, page_id: null, created_at: "2026-11-01T00:00:00Z" },
];

/** A fake database with two workspaces. Every reply filters by the user id the SQL was given. */
function world() {
  const posts = seedPosts();
  const targets: { id: string; post_id: string; platform: string; status: string; caption_override: string | null }[] = posts.map((p, i) => ({
    id: `0000000${i}-0000-4000-8000-000000000000`,
    post_id: p.id,
    platform: "threads",
    status: p.status === "publishing" ? "publishing" : "pending",
    caption_override: null,
  }));
  const handlers: FakeHandler[] = [
    { match: /from socialapp\.api_keys k where key_hash=\$1/, reply: (p) => KEYS.filter((k) => k.hash === p[0]).map(({ id, user_id, can_publish }) => ({ id, user_id, can_publish })) },
    { match: /^update socialapp\.api_keys set last_used_at/, reply: () => [] },
    // users / plan
    { match: /select to_jsonb\(u\) as row from socialapp\.users u where u\.id=\$1/, reply: (p) => [{ row: { id: p[0], email: p[0] === U1 ? "one@example.com" : "two@example.com", name: null, workspace_name: null } }] },
    { match: /select created_by_user_id from socialapp\.users/, reply: () => [{ created_by_user_id: null }] },
    { match: /select email from socialapp\.users where id=\$1 and email_verified_at/, reply: () => [] },
    { match: /from socialapp\.billing_subscriptions/, reply: () => [] },
    // channels
    { match: /from socialapp\.social_accounts a where a\.user_id=\$1/, reply: (p) => ACCOUNTS.filter((a) => a.user_id === p[0]) },
    { match: /from socialapp\.youtube_channels where user_id=\$1/, reply: () => [] },
    { match: /from socialapp\.posting_schedules where user_id=\$1/, reply: (p) => (p[0] === U1 ? [{ platform: "instagram", timezone: "UTC", days: [1, 2, 3, 4, 5, 6, 7], times: ["09:00"] }] : []) },
    // posts: read
    {
      match: /select to_jsonb\(p\) as row from socialapp\.scheduled_posts p where p\.id=\$1 and p\.user_id=\$2/,
      reply: (p) => posts.filter((x) => x.id === p[0] && x.user_id === p[1]).map((row) => ({ row })),
    },
    {
      match: /select to_jsonb\(t\) as row from socialapp\.post_targets t join socialapp\.scheduled_posts p/,
      reply: (p) => targets.filter((t) => t.post_id === p[0] && posts.some((x) => x.id === t.post_id && x.user_id === p[1])).map((row) => ({ row })),
    },
    {
      match: /select to_jsonb\(p\) as row, coalesce\(array_agg/,
      reply: (p, sql) => {
        const status = /p\.status=\$2/.test(sql) ? p[1] : null;
        return posts.filter((x) => x.user_id === p[0] && (!status || x.status === status)).map((row) => ({ row, networks: ["threads"] }));
      },
    },
    { match: /select status from socialapp\.scheduled_posts where id=\$1 and user_id=\$2/, reply: (p) => posts.filter((x) => x.id === p[0] && x.user_id === p[1]).map((x) => ({ status: x.status })) },
    // posts: write (savePostForUser / deletePostForUser)
    { match: /select exists \(select 1 from information_schema\.columns/, reply: () => [{ exists: true }] },
    { match: /select count\(\*\)::int as n from socialapp\.scheduled_posts/, reply: () => [{ n: 0 }] },
    { match: /select id from socialapp\.social_accounts where user_id=\$1 and platform=(\$2|'threads') and status='active'/, reply: (p) => (p[0] === U1 ? [{ id: "44444444-4444-4444-8444-444444444444" }] : []) },
    {
      match: /select id from socialapp\.social_accounts where user_id=\$1 and platform=\$2 and id = any\(\$3::uuid\[\]\)/,
      reply: (p) => ACCOUNTS.filter((a) => a.user_id === p[0] && a.platform === p[1] && (p[2] as string[]).includes(a.id)).map((a) => ({ id: a.id })),
    },
    {
      match: /^insert into scheduled_posts \(user_id/,
      reply: (p) => {
        posts.push({ id: NEW_POST, user_id: String(p[0]), caption: String(p[1]), scheduled_at: p[2] ? new Date(p[2] as Date).toISOString() : null, status: String(p[3]), media: JSON.parse(String(p[4])), tags: (p[8] as string[]) ?? [] });
        return [{ id: NEW_POST }];
      },
    },
    {
      match: /^insert into post_targets \(post_id/,
      reply: (p) => {
        targets.push({ id: `1000000${targets.length}-0000-4000-8000-000000000000`, post_id: String(p[0]), platform: String(p[1]), status: "pending", caption_override: (p[2] as string | null) ?? null });
        return [];
      },
    },
    {
      match: /^select status, scheduled_at from scheduled_posts where id = \$1 and user_id = \$2 for update/,
      reply: (p) => posts.filter((x) => x.id === p[0] && x.user_id === p[1]).map((x) => ({ status: x.status, scheduled_at: x.scheduled_at })),
    },
    { match: /^select 1 from post_targets where post_id = \$1 and status not in/, reply: () => [] },
    {
      match: /^update scheduled_posts set caption=\$2/,
      reply: (p) => {
        const post = posts.find((x) => x.id === p[0])!;
        post.caption = String(p[1]);
        post.scheduled_at = p[2] ? new Date(p[2] as Date).toISOString() : null;
        post.status = String(p[3]);
        return [{ id: post.id }];
      },
    },
    { match: /^delete from post_targets where post_id = \$1/, reply: (p) => (targets.splice(0, targets.length, ...targets.filter((t) => t.post_id !== p[0])), []) },
    {
      match: /^delete from socialapp\.scheduled_posts p where p\.id=\$1 and p\.user_id=\$2/,
      reply: (p) => {
        const i = posts.findIndex((x) => x.id === p[0] && x.user_id === p[1] && ["draft", "scheduled", "failed"].includes(x.status));
        return i < 0 ? [] : posts.splice(i, 1).map((x) => ({ id: x.id, media: "[]" }));
      },
    },
    {
      match: /exists\(select 1 from socialapp\.post_targets t where t\.post_id=p\.id and t\.status='publishing'\) as publishing/,
      reply: (p) => posts.filter((x) => x.id === p[0] && x.user_id === p[1]).map((x) => ({ status: x.status, scheduled_at: x.scheduled_at, publishing: x.status === "publishing", published: false, started: x.status === "publishing" })),
    },
    {
      match: /^update socialapp\.scheduled_posts p set scheduled_at = now\(\), status = 'scheduled'/,
      reply: (p) => posts.filter((x) => x.id === p[0] && x.user_id === p[1] && x.status === "scheduled").map((x) => ({ id: x.id })),
    },
    // media library: only the owner's own assets ever come back
    { match: /from socialapp\.media_assets where user_id=\$1/, reply: () => [] },
    // contacts
    {
      match: /from socialapp\.contacts c left join socialapp\.dm_rules r/,
      reply: (p) =>
        [
          { id: "c1", user_id: U1, username: "fan1", name: null, email: "fan1@example.com", phone: null, tags: [], created_at: "2026-12-01T00:00:00Z", last_seen_at: null, rule_name: "Guide" },
          { id: "c2", user_id: U1, username: "fan2", name: null, email: null, phone: null, tags: [], created_at: "2026-12-01T00:00:00Z", last_seen_at: null, rule_name: null },
          { id: "c3", user_id: U2, username: "stranger", name: null, email: null, phone: null, tags: [], created_at: "2026-12-01T00:00:00Z", last_seen_at: null, rule_name: null },
        ]
          .filter((c) => c.user_id === p[0])
          .slice(Number(p[p.length - 1]), Number(p[p.length - 1]) + Number(p[p.length - 2])),
    },
  ];
  return { handlers, posts, targets };
}

let calls: FakeCall[] = [];

async function withWorld<T>(run: (w: ReturnType<typeof world>) => Promise<T>): Promise<T> {
  const w = world();
  const fake = createFakePool(w.handlers);
  calls = fake.calls;
  const restore = installFakePool(fake.pool);
  try {
    return await run(w);
  } finally {
    restore();
  }
}

beforeEach(() => {
  resetRateLimits();
  resetIdempotencyCache();
});

const BASE = "https://poskoo.test/api/v1";
const noParams = { params: Promise.resolve({}) };
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

function req(path: string, key: string | null, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Request {
  return new Request(`${BASE}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(init.body === undefined ? {} : { "content-type": "application/json" }), ...init.headers },
    ...(init.body === undefined ? {} : { body: typeof init.body === "string" ? init.body : JSON.stringify(init.body) }),
  });
}

type ErrorBody = { error: { code: string; message: string } };
async function errorOf(res: Response, status: number, code: string): Promise<string> {
  const body = (await res.json()) as ErrorBody;
  assert.equal(res.status, status, JSON.stringify(body));
  assert.deepEqual(Object.keys(body), ["error"]);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, "string");
  return body.error.message;
}

// --- auth ------------------------------------------------------------------------------------------

test("auth: every handler refuses a missing, malformed or unknown key with the error envelope", async () => {
  type Handler = (r: Request, c: { params: Promise<never> }) => Promise<Response>;
  const routes: [string, string, Handler, unknown][] = [
    ["GET", "/me", getMe as Handler, noParams],
    ["GET", "/channels", getChannels as Handler, noParams],
    ["GET", `/channels/${MY_IG}/next-slot`, getNextSlot as Handler, withId(MY_IG)],
    ["GET", "/posts", getPosts as Handler, noParams],
    ["POST", "/posts", postPosts as Handler, noParams],
    ["GET", `/posts/${MY_DRAFT}`, getPostRoute as Handler, withId(MY_DRAFT)],
    ["PATCH", `/posts/${MY_DRAFT}`, patchPostRoute as Handler, withId(MY_DRAFT)],
    ["DELETE", `/posts/${MY_DRAFT}`, deletePostRoute as Handler, withId(MY_DRAFT)],
    ["GET", "/media", getMedia as Handler, noParams],
    ["POST", "/media", postMedia as Handler, noParams],
    ["POST", "/media/from-url", postFromUrl as Handler, noParams],
    ["GET", "/analytics/summary", getAnalytics as Handler, noParams],
    ["GET", "/contacts", getContacts as Handler, noParams],
  ];
  await withWorld(async (w) => {
    const before = JSON.stringify(w.posts);
    for (const [method, path, handler, ctx] of routes) {
      const attempts: Record<string, string>[] = [{}, { authorization: "Basic abc" }, { authorization: "Bearer poskoo_ffffffffffffffffffffffffffffffff" }, { authorization: "Bearer x" }];
      for (const headers of attempts) {
        const body = method === "GET" || method === "DELETE" ? undefined : JSON.stringify({ caption: "hi", url: "https://example.com/a.jpg" });
        const res = await handler(new Request(`${BASE}${path}`, { method, headers, body }), ctx as { params: Promise<never> });
        await errorOf(res, 401, "unauthorized");
        assert.equal(res.headers.get("www-authenticate"), "Bearer", `${method} ${path}`);
      }
    }
    assert.equal(JSON.stringify(w.posts), before, "nothing may change without a valid key");
    assert.ok(calls.every((c) => /api_keys/.test(c.sql)), "no query but the key lookup may run without a valid key");
  });
});

test("auth: a revoked key is refused (the lookup only matches live keys)", async () => {
  await withWorld(async () => {
    await getMe(req("/me", KEY_PUBLISH), noParams);
    const lookup = calls.find((c) => /from socialapp\.api_keys/.test(c.sql));
    assert.match(lookup!.sql, /revoked_at is null/);
  });
});

test("rate limit: 429 with Retry-After and the envelope once the per-key limit is used up", async () => {
  await withWorld(async () => {
    for (let i = 0; i < REST_KEY_LIMIT_PER_MINUTE; i++) {
      const ok = await getChannels(req("/channels", KEY_PUBLISH), noParams);
      assert.equal(ok.status, 200);
    }
    const limited = await getChannels(req("/channels", KEY_PUBLISH), noParams);
    await errorOf(limited, 429, "rate_limited");
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
  });
});

test("OPTIONS: 204 and never an allow-origin header; openapi.json is public", async () => {
  const res = optionsMe();
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  const spec = getOpenApi();
  assert.equal(spec.status, 200);
  assert.equal(((await spec.json()) as { openapi: string }).openapi, "3.1.0");
});

// --- me / channels ---------------------------------------------------------------------------------

test("GET /me: owner, workspace, plan and whether the key can publish", async () => {
  await withWorld(async () => {
    const pub = (await (await getMe(req("/me", KEY_PUBLISH), noParams)).json()) as { user: { id: string; email: string }; workspace: { id: string; name: string }; plan: string; key: { canPublish: boolean; mode: string } };
    assert.equal(pub.user.id, U1);
    assert.equal(pub.user.email, "one@example.com");
    assert.deepEqual(pub.workspace, { id: U1, name: "one" });
    assert.equal(pub.plan, "Free");
    assert.deepEqual(pub.key, { canPublish: true, mode: "publish" });
    const draft = (await (await getMe(req("/me", KEY_DRAFT), noParams)).json()) as typeof pub;
    assert.deepEqual(draft.key, { canPublish: false, mode: "draft_only" });
  });
});

test("GET /channels: only the key owner's channels, with needsReconnect", async () => {
  await withWorld(async () => {
    const mine = (await (await getChannels(req("/channels", KEY_PUBLISH), noParams)).json()) as { data: { id: string; network: string; handle: string; needsReconnect: boolean }[] };
    assert.deepEqual(mine.data.map((c) => c.id), [MY_IG]);
    assert.equal(mine.data[0].needsReconnect, false);
    const theirs = (await (await getChannels(req("/channels", KEY_OTHER), noParams)).json()) as typeof mine;
    assert.deepEqual(theirs.data.map((c) => c.id), [THEIR_IG]);
    assert.equal(theirs.data[0].needsReconnect, true);
  });
});

test("GET /channels/{id}/next-slot: own channel gets a slot; another workspace's channel is 404", async () => {
  await withWorld(async () => {
    const res = await getNextSlot(req(`/channels/${MY_IG}/next-slot`, KEY_PUBLISH), withId(MY_IG));
    const body = (await res.json()) as { channelId: string; network: string; nextSlot: string };
    assert.equal(res.status, 200);
    assert.equal(body.network, "instagram");
    assert.ok(new Date(body.nextSlot).getTime() > Date.now());
    await errorOf(await getNextSlot(req(`/channels/${THEIR_IG}/next-slot`, KEY_PUBLISH), withId(THEIR_IG)), 404, "not_found");
    await errorOf(await getNextSlot(req("/channels/nope/next-slot", KEY_PUBLISH), withId("nope")), 404, "not_found");
  });
});

// --- posts: read -----------------------------------------------------------------------------------

test("GET /posts: scoped to the owner, filterable, paginated; bad filters and bounds are 400", async () => {
  await withWorld(async () => {
    const all = (await (await getPosts(req("/posts", KEY_PUBLISH), noParams)).json()) as { data: { id: string }[]; pagination: { limit: number; hasMore: boolean } };
    assert.deepEqual(all.data.map((p) => p.id).sort(), [MY_DRAFT, MY_PUBLISHING, MY_SCHEDULED].sort());
    assert.equal(all.pagination.limit, 20);
    const list = calls.find((c) => /array_agg/.test(c.sql))!;
    assert.equal(list.params[0], U1);
    assert.match(list.sql, /where p\.user_id=\$1/);

    const drafts = (await (await getPosts(req("/posts?status=draft", KEY_PUBLISH), noParams)).json()) as typeof all;
    assert.deepEqual(drafts.data.map((p) => p.id), [MY_DRAFT]);

    const pageOne = (await (await getPosts(req("/posts?limit=2", KEY_PUBLISH), noParams)).json()) as { data: unknown[]; pagination: { hasMore: boolean; nextOffset: number } };
    assert.equal(pageOne.data.length, 2);
    assert.deepEqual([pageOne.pagination.hasMore, pageOne.pagination.nextOffset], [true, 2]);

    const other = (await (await getPosts(req("/posts", KEY_OTHER), noParams)).json()) as typeof all;
    assert.deepEqual(other.data.map((p) => p.id), [THEIR_POST]);

    for (const qs of ["status=wip", "limit=0", "limit=101", "offset=-1", "from=yesterday", "from=2026-12-02&to=2026-12-01", "network=myspace", `channel=${THEIR_IG}`, "channel=nope", `tag=${"x".repeat(51)}`]) {
      await errorOf(await getPosts(req(`/posts?${qs}`, KEY_PUBLISH), noParams), 400, "invalid_request");
    }
  });
});

test("GET /posts: tag, date, network and channel filters become parameters, never SQL text", async () => {
  await withWorld(async () => {
    const res = await getPosts(req(`/posts?tag=${encodeURIComponent("x' or 1=1 --")}&from=2026-12-01&to=2026-12-31T00:00:00Z&network=threads&channel=${MY_IG}`, KEY_PUBLISH), noParams);
    assert.equal(res.status, 200);
    const list = calls.find((c) => /array_agg/.test(c.sql))!;
    assert.ok(!list.sql.includes("1=1"));
    assert.ok(list.params.includes("x' or 1=1 --"));
    assert.ok(list.params.includes("threads"));
    assert.ok(list.params.includes(MY_IG));
    assert.equal(list.params[0], U1);
  });
});

test("GET /posts/{id}: per-network status; another workspace's post is 404", async () => {
  await withWorld(async () => {
    const res = await getPostRoute(req(`/posts/${MY_DRAFT}`, KEY_PUBLISH), withId(MY_DRAFT));
    const body = (await res.json()) as { id: string; status: string; tags: string[]; targets: { network: string; status: string; remotePostId: null; error: null }[] };
    assert.equal(res.status, 200);
    assert.equal(body.id, MY_DRAFT);
    assert.deepEqual(body.tags, ["launch"]);
    assert.deepEqual(body.targets.map((t) => [t.network, t.status, t.remotePostId, t.error]), [["threads", "pending", null, null]]);

    await errorOf(await getPostRoute(req(`/posts/${THEIR_POST}`, KEY_PUBLISH), withId(THEIR_POST)), 404, "not_found");
    await errorOf(await getPostRoute(req("/posts/not-a-uuid", KEY_PUBLISH), withId("not-a-uuid")), 404, "not_found");
  });
});

// --- posts: create ---------------------------------------------------------------------------------

type Created = { id: string; status: string; scheduledAt: string | null; requestedMode: string; draftOnly: boolean; needsApproval: boolean; note?: string; targets: { network: string }[] };

test("POST /posts: validation errors are 400 with the envelope and nothing is written", async () => {
  await withWorld(async (w) => {
    const count = w.posts.length;
    const bad: unknown[] = [
      {},
      { caption: "   " },
      { caption: 5 },
      { caption: "hi", networks: ["myspace"] },
      { caption: "hi", networks: [] },
      { caption: "hi", networks: ["threads"], mode: "later" },
      { caption: "hi", networks: ["threads"], mode: "schedule" },
      { caption: "hi", networks: ["threads"], scheduledAt: "tomorrow" },
      { caption: "hi", networks: ["threads"], scheduledAt: "2026-12-01 09:00" },
      { caption: "hi", networks: ["threads"], captions: { myspace: "x" } },
      { caption: "hi", networks: ["threads"], captions: { threads: 5 } },
      { caption: "hi", networks: ["threads"], accounts: { threads: ["nope"] } },
      { caption: "hi", networks: ["threads"], accounts: { instagram: [MY_IG] } },
      { caption: "hi", networks: ["threads"], media: "https://example.com/a.jpg" },
      { caption: "hi", networks: ["threads"], media: Array(11).fill("https://example.com/a.jpg") },
      { caption: "hi", networks: ["threads"], media: [{ nope: 1 }] },
      { caption: "hi", networks: ["threads"], tags: "a,b" },
      { caption: "hi", networks: ["threads"], instagramFormat: "reel" },
      { caption: "hi", networks: ["threads"], youtube: { privacy: "secret" } },
    ];
    for (const body of bad) await errorOf(await postPosts(req("/posts", KEY_PUBLISH, { body }), noParams), 400, "invalid_request");
    await errorOf(await postPosts(req("/posts", KEY_PUBLISH, { body: "{oops" }), noParams), 400, "invalid_json");
    await errorOf(await postPosts(req("/posts", KEY_PUBLISH, { body: "[]" }), noParams), 400, "invalid_json");
    await errorOf(await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "x".repeat(300_000), networks: ["threads"] } }), noParams), 413, "payload_too_large");
    assert.equal(w.posts.length, count);
  });
});

test("POST /posts: a rule refusal from savePostForUser is a 422 with the app's message", async () => {
  await withWorld(async (w) => {
    const count = w.posts.length;
    // Instagram needs media to be scheduled: the composer's own rule and message.
    const res = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hi", networks: ["instagram"], scheduledAt: future() } }), noParams);
    assert.match(await errorOf(res, 422, "unprocessable"), /Instagram posts need an image or video/);
    // A media link that is not https is refused by the same check as the composer.
    const http = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hi", networks: ["threads"], media: ["http://example.com/a.jpg"] } }), noParams);
    assert.match(await errorOf(http, 422, "unprocessable"), /public https link/);
    assert.equal(w.posts.length, count);
  });
});

test("POST /posts: a publishing key schedules; the post belongs to the key owner", async () => {
  await withWorld(async (w) => {
    const at = future();
    const res = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hello", networks: ["threads"], scheduledAt: at, captions: { threads: "short" }, tags: ["launch"] } }), noParams);
    const body = (await res.json()) as Created;
    assert.equal(res.status, 201, JSON.stringify(body));
    assert.equal(body.id, NEW_POST);
    assert.equal(body.status, "scheduled");
    assert.equal(body.scheduledAt, at);
    assert.equal(body.requestedMode, "schedule");
    assert.equal(body.draftOnly, false);
    assert.equal(body.needsApproval, false);
    assert.deepEqual(body.targets.map((t) => t.network), ["threads"]);
    assert.equal(w.posts.find((p) => p.id === NEW_POST)!.user_id, U1);
    assert.equal(w.targets.find((t) => t.post_id === NEW_POST)!.caption_override, "short");
  });
});

test("POST /posts: mode now saves a scheduled post and makes it due with the app's Share now", async () => {
  await withWorld(async () => {
    const res = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "right now", networks: ["threads"], mode: "now" } }), noParams);
    const body = (await res.json()) as Created;
    assert.equal(res.status, 201, JSON.stringify(body));
    assert.equal(body.status, "scheduled");
    assert.equal(body.note, undefined);
    const share = calls.find((c) => /set scheduled_at = now\(\), status = 'scheduled'/.test(c.sql));
    assert.deepEqual(share?.params, [NEW_POST, U1]);
  });
});

test("POST /posts: a draft-only key always gets a draft, and the response says so", async () => {
  for (const extra of [{ mode: "schedule", scheduledAt: future() }, { mode: "now" }, { mode: "queue" }, { scheduledAt: future() }, {}]) {
    await withWorld(async (w) => {
      const res = await postPosts(req("/posts", KEY_DRAFT, { body: { caption: "please review", networks: ["threads"], ...extra } }), noParams);
      const body = (await res.json()) as Created;
      assert.equal(res.status, 201, JSON.stringify(body));
      assert.equal(body.status, "draft");
      assert.equal(body.draftOnly, true);
      assert.equal(body.needsApproval, true);
      assert.match(body.note ?? "", /draft-only/);
      assert.equal(w.posts.find((p) => p.id === NEW_POST)!.status, "draft");
      assert.ok(!calls.some((c) => /set scheduled_at = now\(\)/.test(c.sql)), "a draft-only key never shares now");
    });
  }
});

test("POST /posts: a library asset from another workspace is 'not found', never attached", async () => {
  await withWorld(async (w) => {
    const count = w.posts.length;
    const res = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hi", networks: ["threads"], media: [{ assetId: THEIR_ASSET }] } }), noParams);
    assert.match(await errorOf(res, 400, "invalid_request"), /not found in this account's library/);
    const lookup = calls.find((c) => /media_assets/.test(c.sql))!;
    assert.equal(lookup.params[0], U1, "the asset lookup is scoped to the key owner");
    assert.equal(w.posts.length, count);
  });
});

test("POST /posts: accounts are checked against the key owner's own channels", async () => {
  await withWorld(async (w) => {
    const count = w.posts.length;
    const res = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hi", networks: ["instagram"], accounts: { instagram: [THEIR_IG] } } }), noParams);
    // resolvePickedAccounts (savePost.ts) looks the id up with user_id = the key owner: no row, so refused.
    assert.match(await errorOf(res, 422, "unprocessable"), /isn't connected any more/);
    const lookup = calls.find((c) => /select id from socialapp\.social_accounts where user_id=\$1 and platform=\$2 and id = any/.test(c.sql))!;
    assert.equal(lookup.params[0], U1);
    assert.equal(w.posts.length, count);
  });
});

test("POST /posts: Idempotency-Key replays the first reply and creates one post", async () => {
  await withWorld(async (w) => {
    const count = w.posts.length;
    const body = { caption: "once", networks: ["threads"] };
    const headers = { "idempotency-key": "order-42" };
    const first = await postPosts(req("/posts", KEY_PUBLISH, { body, headers }), noParams);
    const second = await postPosts(req("/posts", KEY_PUBLISH, { body, headers }), noParams);
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.equal(first.headers.get("idempotent-replayed"), null);
    assert.equal(second.headers.get("idempotent-replayed"), "true");
    assert.deepEqual(await second.json(), await first.json());
    assert.equal(w.posts.length, count + 1, "only one post is created");
    assert.equal(calls.filter((c) => /^insert into scheduled_posts/.test(c.sql)).length, 1);

    // Same key, different body: refused, nothing created.
    const reused = await postPosts(req("/posts", KEY_PUBLISH, { body: { ...body, caption: "twice" }, headers }), noParams);
    await errorOf(reused, 422, "idempotency_key_reused");
    assert.equal(w.posts.length, count + 1);

    // The same key value from another account is independent (and must not leak the first reply).
    const other = await postPosts(req("/posts", KEY_OTHER, { body, headers }), noParams);
    assert.equal(other.headers.get("idempotent-replayed"), null);

    await errorOf(await postPosts(req("/posts", KEY_PUBLISH, { body, headers: { "idempotency-key": "has space" } }), noParams), 400, "invalid_request");
  });
});

test("POST /posts: a failed request is not remembered, so it can be fixed and retried with the same key", async () => {
  await withWorld(async (w) => {
    const headers = { "idempotency-key": "retry-me" };
    const bad = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hi", networks: ["instagram"], scheduledAt: future() }, headers }), noParams);
    assert.equal(bad.status, 422);
    const good = await postPosts(req("/posts", KEY_PUBLISH, { body: { caption: "hi", networks: ["threads"] }, headers }), noParams);
    assert.equal(good.status, 201);
    assert.ok(w.posts.some((p) => p.id === NEW_POST));
  });
});

// --- posts: update / delete ------------------------------------------------------------------------

test("PATCH /posts/{id}: edits a draft; keeps what was not sent", async () => {
  await withWorld(async (w) => {
    const res = await patchPostRoute(req(`/posts/${MY_DRAFT}`, KEY_PUBLISH, { method: "PATCH", body: { caption: "edited" } }), withId(MY_DRAFT));
    const body = (await res.json()) as { caption: string; status: string; targets: { network: string }[] };
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(body.caption, "edited");
    assert.equal(body.status, "draft");
    assert.deepEqual(body.targets.map((t) => t.network), ["threads"]);
    assert.equal(w.posts.find((p) => p.id === MY_DRAFT)!.caption, "edited");
  });
});

test("PATCH /posts/{id}: not while publishing (409), not another workspace's post (404)", async () => {
  await withWorld(async (w) => {
    const before = JSON.stringify(w.posts);
    await errorOf(await patchPostRoute(req(`/posts/${MY_PUBLISHING}`, KEY_PUBLISH, { method: "PATCH", body: { caption: "too late" } }), withId(MY_PUBLISHING)), 409, "conflict");
    await errorOf(await patchPostRoute(req(`/posts/${THEIR_POST}`, KEY_PUBLISH, { method: "PATCH", body: { caption: "mine now" } }), withId(THEIR_POST)), 404, "not_found");
    await errorOf(await patchPostRoute(req(`/posts/${MY_DRAFT}`, KEY_PUBLISH, { method: "PATCH", body: { scheduledAt: "soon" } }), withId(MY_DRAFT)), 400, "invalid_request");
    await errorOf(await patchPostRoute(req(`/posts/${MY_DRAFT}`, KEY_PUBLISH, { method: "PATCH", body: { mode: "schedule" } }), withId(MY_DRAFT)), 400, "invalid_request");
    assert.equal(JSON.stringify(w.posts), before);
    assert.ok(!calls.some((c) => /^update scheduled_posts/.test(c.sql)));
  });
});

test("PATCH /posts/{id}: a draft-only key edits drafts only and can never schedule", async () => {
  await withWorld(async (w) => {
    const before = JSON.stringify(w.posts);
    await errorOf(await patchPostRoute(req(`/posts/${MY_SCHEDULED}`, KEY_DRAFT, { method: "PATCH", body: { caption: "sneaky" } }), withId(MY_SCHEDULED)), 403, "publish_not_allowed");
    for (const mode of ["schedule", "queue", "now"]) {
      await errorOf(await patchPostRoute(req(`/posts/${MY_DRAFT}`, KEY_DRAFT, { method: "PATCH", body: { mode, scheduledAt: future() } }), withId(MY_DRAFT)), 403, "publish_not_allowed");
    }
    assert.equal(JSON.stringify(w.posts), before);
    const ok = await patchPostRoute(req(`/posts/${MY_DRAFT}`, KEY_DRAFT, { method: "PATCH", body: { caption: "tidied" } }), withId(MY_DRAFT));
    assert.equal(ok.status, 200);
    assert.equal(w.posts.find((p) => p.id === MY_DRAFT)!.status, "draft");
  });
});

test("DELETE /posts/{id}: own draft goes; publishing is 409; another workspace's post is 404 and untouched", async () => {
  await withWorld(async (w) => {
    await errorOf(await deletePostRoute(req(`/posts/${THEIR_POST}`, KEY_PUBLISH, { method: "DELETE" }), withId(THEIR_POST)), 404, "not_found");
    assert.ok(w.posts.some((p) => p.id === THEIR_POST));
    assert.ok(!calls.some((c) => /^delete from socialapp\.scheduled_posts/.test(c.sql)), "no delete is even attempted");

    await errorOf(await deletePostRoute(req(`/posts/${MY_PUBLISHING}`, KEY_PUBLISH, { method: "DELETE" }), withId(MY_PUBLISHING)), 409, "conflict");
    assert.ok(w.posts.some((p) => p.id === MY_PUBLISHING));

    await errorOf(await deletePostRoute(req(`/posts/${MY_SCHEDULED}`, KEY_DRAFT, { method: "DELETE" }), withId(MY_SCHEDULED)), 403, "publish_not_allowed");
    assert.ok(w.posts.some((p) => p.id === MY_SCHEDULED));

    const res = await deletePostRoute(req(`/posts/${MY_DRAFT}`, KEY_DRAFT, { method: "DELETE" }), withId(MY_DRAFT));
    assert.deepEqual(await res.json(), { id: MY_DRAFT, deleted: true });
    assert.ok(!w.posts.some((p) => p.id === MY_DRAFT));
    const del = calls.filter((c) => /^delete from socialapp\.scheduled_posts/.test(c.sql)).pop()!;
    assert.deepEqual(del.params, [MY_DRAFT, U1]);
  });
});

// --- media -----------------------------------------------------------------------------------------

test("GET /media: owner-scoped listing with pagination bounds", async () => {
  await withWorld(async () => {
    const res = await getMedia(req("/media?kind=image&limit=5&offset=10", KEY_PUBLISH), noParams);
    assert.deepEqual(await res.json(), { data: [], pagination: { limit: 5, offset: 10, hasMore: false, nextOffset: null } });
    const list = calls.find((c) => /media_assets/.test(c.sql))!;
    assert.equal(list.params[0], U1);
    assert.deepEqual(list.params.slice(-2), [6, 10]);
    await errorOf(await getMedia(req("/media?limit=500", KEY_PUBLISH), noParams), 400, "invalid_request");
    await errorOf(await getMedia(req("/media?kind=audio", KEY_PUBLISH), noParams), 400, "invalid_request");
  });
});

test("POST /media: wrong content type, missing length and unsupported files are refused", async () => {
  await withWorld(async () => {
    const text = new Request(`${BASE}/media`, { method: "POST", headers: { authorization: `Bearer ${KEY_PUBLISH}`, "content-type": "text/plain" }, body: "hello" });
    await errorOf(await postMedia(text, noParams), 415, "unsupported_media_type");
    const noLength = new Request(`${BASE}/media`, { method: "POST", headers: { authorization: `Bearer ${KEY_PUBLISH}`, "content-type": "image/png" }, body: "x" });
    await errorOf(await postMedia(noLength, noParams), 411, "length_required");
    // image/gif is not an accepted upload type: the shared validator's own message.
    const gif = new Request(`${BASE}/media`, { method: "POST", headers: { authorization: `Bearer ${KEY_PUBLISH}`, "content-type": "image/gif", "content-length": "3" }, body: "gif" });
    assert.match(await errorOf(await postMedia(gif, noParams), 400, "invalid_request"), /JPG, PNG, MP4 or MOV/);
    // Bigger than the Free plan's per-file image limit (20 MB), refused from the declared size.
    const huge = new Request(`${BASE}/media`, { method: "POST", headers: { authorization: `Bearer ${KEY_PUBLISH}`, "content-type": "image/png", "content-length": String(21_000_000) }, body: "x" });
    await errorOf(await postMedia(huge, noParams), 400, "invalid_request");
  });
});

test("POST /media/from-url: SSRF guard refuses internal, non-https and credentialed links", async () => {
  await withWorld(async () => {
    const blocked = ["https://127.0.0.1/a.jpg", "https://169.254.169.254/latest/meta-data/a.png", "https://10.0.0.8/a.jpg", "https://192.168.1.1/a.jpg", "https://[::1]/a.jpg", "https://localhost/a.jpg", "https://app.localhost/a.jpg", "https://0.0.0.0/a.jpg"];
    for (const url of blocked) {
      await errorOf(await postFromUrl(req("/media/from-url", KEY_PUBLISH, { body: { url } }), noParams), 400, "blocked_url");
    }
    const notHttps = ["http://example.com/a.jpg", "ftp://example.com/a.jpg", "file:///etc/passwd", "https://user:pass@example.com/a.jpg", "not a url", "gopher://127.0.0.1/"];
    for (const url of notHttps) {
      await errorOf(await postFromUrl(req("/media/from-url", KEY_PUBLISH, { body: { url } }), noParams), 400, "invalid_request");
    }
    await errorOf(await postFromUrl(req("/media/from-url", KEY_PUBLISH, { body: {} }), noParams), 400, "invalid_request");
    await errorOf(await postFromUrl(req("/media/from-url", KEY_PUBLISH, { body: { url: 5 } }), noParams), 400, "invalid_request");
    assert.ok(!calls.some((c) => /media_assets/.test(c.sql)), "nothing reaches the library");
  });
});

// --- analytics / contacts --------------------------------------------------------------------------

test("GET /analytics/summary: the MCP summary; days must be 7, 30 or 90", async () => {
  await withWorld(async () => {
    const res = await getAnalytics(req("/analytics/summary?days=7", KEY_PUBLISH), noParams);
    // getPostPerformance tolerates a failing query and returns no rows.
    assert.deepEqual(await res.json(), { days: 7, publishedPosts: 0, totalReach: 0, totalImpressions: 0, totalLikes: 0, totalComments: 0, totalSaves: 0, topPosts: [] });
    await errorOf(await getAnalytics(req("/analytics/summary?days=14", KEY_PUBLISH), noParams), 400, "invalid_request");
  });
});

test("GET /contacts: owner-scoped and paginated", async () => {
  await withWorld(async () => {
    const first = (await (await getContacts(req("/contacts?limit=1", KEY_PUBLISH), noParams)).json()) as { data: { username: string; automation: string | null }[]; pagination: { hasMore: boolean; nextOffset: number | null } };
    assert.deepEqual(first.data.map((c) => c.username), ["fan1"]);
    assert.equal(first.data[0].automation, "Guide");
    assert.deepEqual([first.pagination.hasMore, first.pagination.nextOffset], [true, 1]);
    const second = (await (await getContacts(req("/contacts?limit=1&offset=1", KEY_PUBLISH), noParams)).json()) as typeof first;
    assert.deepEqual(second.data.map((c) => c.username), ["fan2"]);
    assert.equal(second.pagination.hasMore, false);
    const sql = calls.find((c) => /socialapp\.contacts c/.test(c.sql))!;
    assert.match(sql.sql, /c\.user_id = \$1/);
    assert.equal(sql.params[0], U1);

    const theirs = (await (await getContacts(req("/contacts", KEY_OTHER), noParams)).json()) as typeof first;
    assert.deepEqual(theirs.data.map((c) => c.username), ["stranger"]);
    await errorOf(await getContacts(req("/contacts?limit=1000", KEY_PUBLISH), noParams), 400, "invalid_request");
    await errorOf(await getContacts(req("/contacts?withEmail=yes", KEY_PUBLISH), noParams), 400, "invalid_request");
  });
});
