import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApiError,
  IDEMPOTENCY_TTL_MS,
  PAGE_MAX_LIMIT,
  PAGE_MAX_OFFSET,
  REST_KEY_LIMIT_PER_MINUTE,
  idempotencyKey,
  idempotent,
  paged,
  parsePage,
  preflight,
  readJsonBody,
  resetIdempotencyCache,
  restRateLimit,
  type ApiContext,
} from "./restApi.ts";
import { resetRateLimits } from "./rateLimit.ts";

const API: ApiContext = { userId: "11111111-1111-4111-8111-111111111111", canPublish: true, keyHash: "k1" };
const OTHER: ApiContext = { userId: "22222222-2222-4222-8222-222222222222", canPublish: true, keyHash: "k2" };

function apiError(fn: () => unknown): ApiError {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof ApiError, `expected ApiError, got ${String(err)}`);
    return err;
  }
  assert.fail("expected an ApiError");
}

async function apiErrorAsync(fn: () => Promise<unknown>): Promise<ApiError> {
  try {
    await fn();
  } catch (err) {
    assert.ok(err instanceof ApiError, `expected ApiError, got ${String(err)}`);
    return err;
  }
  assert.fail("expected an ApiError");
}

const page = (qs: string) => parsePage(new URLSearchParams(qs));

test("parsePage: defaults, bounds and rejects out-of-range values instead of clamping", () => {
  assert.deepEqual(page(""), { limit: 20, offset: 0 });
  assert.deepEqual(page(`limit=${PAGE_MAX_LIMIT}&offset=${PAGE_MAX_OFFSET}`), { limit: PAGE_MAX_LIMIT, offset: PAGE_MAX_OFFSET });
  assert.deepEqual(page("limit=1"), { limit: 1, offset: 0 });
  for (const bad of ["limit=0", `limit=${PAGE_MAX_LIMIT + 1}`, "limit=-5", "limit=abc", "limit=1.5", "limit=1e2", "offset=-1", `offset=${PAGE_MAX_OFFSET + 1}`, "offset=99999999999"]) {
    const err = apiError(() => page(bad));
    assert.equal(err.status, 400, bad);
    assert.equal(err.code, "invalid_request", bad);
  }
});

test("paged: the extra row only signals another page", () => {
  const p = { limit: 2, offset: 4 };
  assert.deepEqual(paged([1, 2, 3], p), { data: [1, 2], pagination: { limit: 2, offset: 4, hasMore: true, nextOffset: 6 } });
  assert.deepEqual(paged([1, 2], p), { data: [1, 2], pagination: { limit: 2, offset: 4, hasMore: false, nextOffset: null } });
});

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("https://poskoo.test/api/v1/posts", { method: "POST", body, headers });

test("readJsonBody: parses objects, rejects bad JSON, non-objects and oversized bodies", async () => {
  assert.deepEqual(await readJsonBody(post('{"a":1}')), { a: 1 });
  assert.equal((await apiErrorAsync(() => readJsonBody(post("{nope")))).code, "invalid_json");
  assert.equal((await apiErrorAsync(() => readJsonBody(post("[1,2]")))).code, "invalid_json");
  assert.equal((await apiErrorAsync(() => readJsonBody(post("")))).code, "invalid_json");

  // Actual size over the cap (no trustworthy Content-Length needed).
  const big = await apiErrorAsync(() => readJsonBody(post(JSON.stringify({ a: "x".repeat(2000) })), 1000));
  assert.equal(big.status, 413);
  assert.equal(big.code, "payload_too_large");
  // Declared size over the cap is refused before reading.
  const declared = await apiErrorAsync(() => readJsonBody(post("{}", { "content-length": "999999" }), 1000));
  assert.equal(declared.status, 413);
});

test("idempotencyKey: optional, but must be printable and short", () => {
  assert.equal(idempotencyKey(post("{}")), null);
  assert.equal(idempotencyKey(post("{}", { "idempotency-key": " abc-123 " })), "abc-123");
  assert.equal(apiError(() => idempotencyKey(post("{}", { "idempotency-key": "has space" }))).status, 400);
  assert.equal(apiError(() => idempotencyKey(post("{}", { "idempotency-key": "x".repeat(129) }))).status, 400);
});

test("idempotent: same key + same body runs once and replays; different body is refused", async () => {
  resetIdempotencyCache();
  let runs = 0;
  const run = async () => ({ status: 201, body: { id: `post-${++runs}` } });

  const first = await idempotent(API, "key-1", { caption: "hi" }, run);
  const second = await idempotent(API, "key-1", { caption: "hi" }, run);
  assert.equal(runs, 1);
  assert.deepEqual(first, { status: 201, body: { id: "post-1" }, replayed: false });
  assert.deepEqual(second, { status: 201, body: { id: "post-1" }, replayed: true });

  const reused = await apiErrorAsync(() => idempotent(API, "key-1", { caption: "different" }, run));
  assert.equal(reused.status, 422);
  assert.equal(reused.code, "idempotency_key_reused");
  assert.equal(runs, 1);

  // Without a key every call runs.
  await idempotent(API, null, { caption: "hi" }, run);
  await idempotent(API, null, { caption: "hi" }, run);
  assert.equal(runs, 3);
});

test("idempotent: keys are per API key owner, so another account never sees a remembered reply", async () => {
  resetIdempotencyCache();
  let runs = 0;
  const run = async () => ({ status: 201, body: { n: ++runs } });
  await idempotent(API, "shared", { a: 1 }, run);
  const other = await idempotent(OTHER, "shared", { a: 1 }, run);
  assert.equal(other.replayed, false);
  assert.deepEqual(other.body, { n: 2 });
});

test("idempotent: concurrent duplicates share one run; failures and errors are not remembered; entries expire", async () => {
  resetIdempotencyCache();
  let runs = 0;
  const slow = async () => {
    runs++;
    await new Promise((r) => setTimeout(r, 10));
    return { status: 201, body: { ok: true } };
  };
  const [a, b] = await Promise.all([idempotent(API, "c", {}, slow), idempotent(API, "c", {}, slow)]);
  assert.equal(runs, 1);
  assert.deepEqual([a.replayed, b.replayed].sort(), [false, true]);

  // A non-2xx reply is forgotten, so the corrected request runs.
  let attempts = 0;
  const flaky = async () => (++attempts === 1 ? { status: 422, body: { error: 1 } } : { status: 201, body: { ok: true } });
  assert.equal((await idempotent(API, "f", { v: 1 }, flaky)).status, 422);
  const retry = await idempotent(API, "f", { v: 2 }, flaky);
  assert.equal(retry.status, 201);
  assert.equal(retry.replayed, false);

  // A thrown error is forgotten too.
  await assert.rejects(() => idempotent(API, "t", {}, async () => { throw new Error("boom"); }));
  assert.equal((await idempotent(API, "t", {}, async () => ({ status: 201, body: 1 }))).replayed, false);

  // Expiry: after the TTL the key runs again.
  let n = 0;
  const count = async () => ({ status: 201, body: ++n });
  await idempotent(API, "ttl", {}, count, 1_000);
  assert.equal((await idempotent(API, "ttl", {}, count, 1_000 + IDEMPOTENCY_TTL_MS - 1)).replayed, true);
  assert.equal((await idempotent(API, "ttl", {}, count, 1_000 + IDEMPOTENCY_TTL_MS + 1)).replayed, false);
});

test("restRateLimit: per-key limit with a retry time", () => {
  resetRateLimits();
  const now = 1_000_000;
  for (let i = 0; i < REST_KEY_LIMIT_PER_MINUTE; i++) assert.equal(restRateLimit("kh", "1.2.3.4", now).ok, true);
  const blocked = restRateLimit("kh", "1.2.3.4", now + 1000);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.ok(blocked.retryAfterMs > 0 && blocked.retryAfterMs <= 60_000);
  // Another key from the same IP is still fine.
  assert.equal(restRateLimit("other", "1.2.3.4", now + 1000).ok, true);
  resetRateLimits();
});

test("preflight: 204 with no CORS headers", () => {
  const res = preflight("GET, POST")();
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("allow"), "GET, POST, OPTIONS");
  for (const [name] of res.headers) assert.ok(!name.toLowerCase().startsWith("access-control-"), name);
});
