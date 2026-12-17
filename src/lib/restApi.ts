// Server-only: shared plumbing for the REST public API (src/app/api/v1/**).
// Auth (personal API keys, src/lib/apiKeys.ts), rate limits, the error envelope, capped JSON
// parsing, pagination and the Idempotency-Key cache. Route handlers stay thin: they wrap a
// function with `withApi` and call the operations in src/lib/restApiOps.ts.
//
// This is a server-to-server API: no CORS headers are ever sent (see `preflight`).
import { createHash } from "node:crypto";
import { apiKeyAccess } from "@/lib/apiKeys";
import { clientIp, rateLimit, type RateLimitResult } from "@/lib/rateLimit";

// Per API key (authenticated use) and per IP (stops key guessing before the DB lookup).
export const REST_KEY_LIMIT_PER_MINUTE = 120;
export const REST_IP_LIMIT_PER_MINUTE = 240;

/** Largest JSON request body the API reads. */
export const JSON_BODY_MAX_BYTES = 256 * 1024;

export type ApiErrorCode =
  | "unauthorized"
  | "publish_not_allowed"
  | "not_found"
  | "invalid_request"
  | "invalid_json"
  | "unprocessable"
  | "conflict"
  | "payload_too_large"
  | "length_required"
  | "unsupported_media_type"
  | "blocked_url"
  | "idempotency_key_reused"
  | "rate_limited"
  | "unavailable"
  | "internal_error";

/** Thrown anywhere under `withApi`; becomes `{ "error": { "code", "message" } }` with `status`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly headers: Record<string, string>;
  constructor(status: number, code: ApiErrorCode, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export const invalid = (message: string) => new ApiError(400, "invalid_request", message);
export const notFound = (message: string) => new ApiError(404, "not_found", message);

const BASE_HEADERS = { "Cache-Control": "no-store" };

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...BASE_HEADERS, ...headers } });
}

export function errorResponse(status: number, code: ApiErrorCode, message: string, headers: Record<string, string> = {}): Response {
  return jsonResponse({ error: { code, message } }, status, headers);
}

/** Who is calling: the API key's owner (their own workspace) and what the key may do. */
export type ApiContext = {
  /** The key owner. Every query is scoped to this id; it is also the workspace id. */
  userId: string;
  /** False for draft-only keys (the default): posts are only ever saved as drafts. */
  canPublish: boolean;
  /** Short hash of the key (rate-limit and idempotency buckets); the raw key is never kept. */
  keyHash: string;
};

function bearerKey(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function hashKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 32);
}

/** Rate limit one request, like the MCP server: by IP first, then by key. */
export function restRateLimit(keyHash: string, ip: string, now = Date.now()): RateLimitResult {
  const byIp = rateLimit(`rest-ip:${ip}`, REST_IP_LIMIT_PER_MINUTE, 60_000, now);
  if (!byIp.ok) return byIp;
  return rateLimit(`rest-key:${keyHash}`, REST_KEY_LIMIT_PER_MINUTE, 60_000, now);
}

function unauthorized(): ApiError {
  return new ApiError(401, "unauthorized", "Missing or invalid API key. Send Authorization: Bearer poskoo_…", {
    "WWW-Authenticate": "Bearer",
  });
}

/** Resolves the request's API key. Throws ApiError 401 / 429. */
export async function authenticate(req: Request): Promise<ApiContext> {
  const key = bearerKey(req);
  if (!key) throw unauthorized();
  const keyHash = hashKey(key);
  const limited = restRateLimit(keyHash, clientIp(req.headers));
  if (!limited.ok) {
    const retryAfter = Math.max(1, Math.ceil(limited.retryAfterMs / 1000));
    throw new ApiError(429, "rate_limited", `Rate limit reached. Try again in ${retryAfter} seconds.`, {
      "Retry-After": String(retryAfter),
    });
  }
  const access = await apiKeyAccess(key);
  if (!access) throw unauthorized();
  return { userId: access.userId, canPublish: access.canPublish, keyHash };
}

type RouteContext<P> = { params: Promise<P> };

/**
 * Wraps a route handler: authenticates first (no handler ever runs without a valid key), then
 * turns ApiError (and anything unexpected) into the error envelope.
 */
export function withApi<P = Record<string, never>>(
  handler: (req: Request, api: ApiContext, params: P) => Promise<Response>,
): (req: Request, ctx: RouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    let userId = "-";
    try {
      const api = await authenticate(req);
      userId = api.userId;
      return await handler(req, api, await ctx.params);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err.status, err.code, err.message, err.headers);
      console.error("rest api failed", new URL(req.url).pathname, userId, err instanceof Error ? err.message : err);
      return errorResponse(500, "internal_error", "Something went wrong on our side. Please try again.");
    }
  };
}

/**
 * OPTIONS handler. The API is server-to-server, so a browser preflight gets 204 with no
 * Access-Control-Allow-Origin: browsers then refuse the cross-origin call, which is intended.
 */
export function preflight(allow: string): () => Response {
  return () => new Response(null, { status: 204, headers: { Allow: `${allow}, OPTIONS` } });
}

/** Reads a JSON object body, refusing anything over `maxBytes` (declared or actual). */
export async function readJsonBody(req: Request, maxBytes = JSON_BODY_MAX_BYTES): Promise<Record<string, unknown>> {
  const tooLarge = () => new ApiError(413, "payload_too_large", `The request body is larger than ${Math.round(maxBytes / 1024)} KB.`);
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  const text = Buffer.concat(chunks).toString("utf8");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "The request body must be valid JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ApiError(400, "invalid_json", "The request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

export const PAGE_DEFAULT_LIMIT = 20;
export const PAGE_MAX_LIMIT = 100;
export const PAGE_MAX_OFFSET = 100_000;

export type Page = { limit: number; offset: number };

/** `limit` (1..max, default 20) and `offset` (0..100000). Out-of-range values are a 400, never clamped silently. */
export function parsePage(params: URLSearchParams, maxLimit = PAGE_MAX_LIMIT, defaultLimit = PAGE_DEFAULT_LIMIT): Page {
  const int = (name: string, fallback: number, min: number, max: number): number => {
    const raw = params.get(name);
    if (raw === null || raw === "") return fallback;
    if (!/^\d{1,7}$/.test(raw)) throw invalid(`${name} must be a whole number from ${min} to ${max}.`);
    const n = Number(raw);
    if (n < min || n > max) throw invalid(`${name} must be a whole number from ${min} to ${max}.`);
    return n;
  };
  return { limit: int("limit", Math.min(defaultLimit, maxLimit), 1, maxLimit), offset: int("offset", 0, 0, PAGE_MAX_OFFSET) };
}

export type Paged<T> = { data: T[]; pagination: { limit: number; offset: number; hasMore: boolean; nextOffset: number | null } };

/** `rows` were fetched with `limit + 1`: the extra row only says whether another page exists. */
export function paged<T>(rows: T[], page: Page): Paged<T> {
  const hasMore = rows.length > page.limit;
  return {
    data: hasMore ? rows.slice(0, page.limit) : rows,
    pagination: { limit: page.limit, offset: page.offset, hasMore, nextOffset: hasMore ? page.offset + page.limit : null },
  };
}

// ---- Idempotency-Key ------------------------------------------------------------------------------
//
// LIMITATION (documented on /developers and in the OpenAPI spec): replies are remembered in this
// server process's memory only, for IDEMPOTENCY_TTL_MS, up to IDEMPOTENCY_MAX_ENTRIES keys. A
// restart or deploy forgets them, and they are not shared between processes. That covers the
// usual case (a client retrying a timed-out request within minutes); it is not a permanent ledger.

export const IDEMPOTENCY_TTL_MS = 60 * 60 * 1000;
export const IDEMPOTENCY_MAX_ENTRIES = 2000;

export type StoredReply = { status: number; body: unknown };
type IdemEntry = { fingerprint: string; expiresAt: number; reply: Promise<StoredReply> };

const idempotencyCache = new Map<string, IdemEntry>();

/** The request's Idempotency-Key, or null. Throws 400 for an unusable one. */
export function idempotencyKey(req: Request): string | null {
  const raw = req.headers.get("idempotency-key");
  if (raw === null) return null;
  const key = raw.trim();
  if (!/^[\x21-\x7e]{1,128}$/.test(key)) {
    throw invalid("Idempotency-Key must be 1 to 128 printable characters without spaces.");
  }
  return key;
}

/**
 * Runs `run` once per (API key, Idempotency-Key). A repeat with the same body gets the first
 * reply again (`replayed: true`); a repeat with a different body is a 422. Only 2xx replies are
 * kept, so a request that failed validation can be corrected and retried with the same key.
 * Concurrent duplicates wait for the first one instead of running twice.
 */
export async function idempotent(
  api: ApiContext,
  key: string | null,
  body: unknown,
  run: () => Promise<StoredReply>,
  now = Date.now(),
): Promise<StoredReply & { replayed: boolean }> {
  if (key === null) return { ...(await run()), replayed: false };
  // Scoped to the owner AND the key, so two keys (or two accounts) never share a remembered reply.
  const cacheKey = `${api.userId}:${api.keyHash}:${key}`;
  const fingerprint = createHash("sha256").update(JSON.stringify(body) ?? "").digest("hex");
  const existing = idempotencyCache.get(cacheKey);
  if (existing && existing.expiresAt > now) {
    if (existing.fingerprint !== fingerprint) {
      throw new ApiError(422, "idempotency_key_reused", "This Idempotency-Key was already used with a different request body.");
    }
    return { ...(await existing.reply), replayed: true };
  }
  if (idempotencyCache.size >= IDEMPOTENCY_MAX_ENTRIES) {
    for (const [k, e] of idempotencyCache) if (e.expiresAt <= now) idempotencyCache.delete(k);
    // Still full: drop the oldest (Map keeps insertion order).
    while (idempotencyCache.size >= IDEMPOTENCY_MAX_ENTRIES) idempotencyCache.delete(idempotencyCache.keys().next().value as string);
  }
  const reply = run();
  const entry: IdemEntry = { fingerprint, expiresAt: now + IDEMPOTENCY_TTL_MS, reply };
  idempotencyCache.delete(cacheKey);
  idempotencyCache.set(cacheKey, entry);
  const forget = () => {
    if (idempotencyCache.get(cacheKey) === entry) idempotencyCache.delete(cacheKey);
  };
  try {
    const result = await reply;
    if (result.status < 200 || result.status >= 300) forget();
    return { ...result, replayed: false };
  } catch (err) {
    forget();
    throw err;
  }
}

/** Test helper. */
export function resetIdempotencyCache(): void {
  idempotencyCache.clear();
}
