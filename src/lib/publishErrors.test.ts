import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyPublishError, failureAction, resetTimeFromError } from "./publishErrors.ts";
import { gaveUpNote, MAX_RETRY_ATTEMPTS, nextRetryDelayMs, RATE_LIMIT_MAX_MS, RETRY_DELAY_MS } from "./publishRetry.ts";

test("known Instagram codes map to the right category with a plain reason, raw text kept", () => {
  const raw = 'HTTP 400: Invalid parameter (code 2207009 subcode)';
  const c = classifyPublishError("instagram", raw);
  assert.equal(c.kind, "bad_body");
  assert.match(c.message, /Instagram.*aspect ratio/i);
  assert.equal(c.raw, raw);
  assert.equal(classifyPublishError("instagram", "HTTP 400: An unknown error occurred").kind, "retry");
  assert.equal(classifyPublishError("instagram", "HTTP 400: code 2207042").kind, "rate_limit");
  assert.equal(classifyPublishError("instagram", "Error validating access token: Session has expired").kind, "refresh_token");
  assert.equal(classifyPublishError("instagram", "Session key is malformed").kind, "reconnect");
});

test("per-network tables: TikTok, X, Discord, YouTube, Threads", () => {
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: reached_active_user_cap").kind, "reconnect");
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: spam_risk_too_many_posts").kind, "rate_limit");
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: access_token_invalid").kind, "refresh_token");
  assert.equal(classifyPublishError("x", "X post failed: Too Many Requests").kind, "rate_limit");
  assert.equal(classifyPublishError("x", "X post failed: maximum of 4 items").kind, "bad_body");
  assert.equal(classifyPublishError("discord", "Discord send failed: code 50013").kind, "bad_body");
  assert.equal(classifyPublishError("youtube", "YouTube session start HTTP 403: quotaExceeded").kind, "rate_limit");
  assert.equal(classifyPublishError("threads", "HTTP 400: 4279009").kind, "retry");
});

test("HTTP status from the adapters decides when no rule matches", () => {
  assert.equal(classifyPublishError("bluesky", "Bluesky post failed: boom", { status: 503 }).kind, "retry");
  assert.equal(classifyPublishError("bluesky", "Bluesky post failed: boom", { status: 500 }).kind, "ambiguous");
  assert.equal(classifyPublishError("x", "Bad gateway", { status: 502 }).kind, "ambiguous");
  assert.equal(classifyPublishError("bluesky", "Bluesky post failed: slow down", { status: 429 }).kind, "rate_limit");
  assert.equal(classifyPublishError("bluesky", "Bluesky post failed: x", { status: 0 }).kind, "ambiguous");
  assert.equal(classifyPublishError("bluesky", "Bluesky post failed: nope", { tokenDead: true, status: 401 }).kind, "refresh_token");
});

test("a dropped connection is ambiguous (never auto-retried); unmatched text is unknown", () => {
  assert.equal(classifyPublishError("instagram", "network: The operation was aborted due to timeout").kind, "ambiguous");
  const u = classifyPublishError("mastodon", "Mastodon post failed: something odd");
  assert.equal(u.kind, "unknown");
  assert.equal(u.message, "Mastodon post failed: something odd");
  // The network is named once: added when the raw text doesn't already say it.
  assert.equal(classifyPublishError("bluesky", "boom").message, "Bluesky: boom");
});

test("network-specific rules win over the adapter's tokenDead hint", () => {
  // TikTok returns 401 for the active-user cap; refreshing cannot fix it.
  assert.equal(classifyPublishError("tiktok", "reached_active_user_cap", { tokenDead: true }).kind, "reconnect");
});

test("failureAction picks the button for the Why-it-failed popover", () => {
  assert.equal(failureAction("refresh_token"), "reconnect");
  assert.equal(failureAction("reconnect"), "reconnect");
  assert.equal(failureAction("bad_body"), "edit");
  assert.equal(failureAction("ambiguous"), "retry");
  assert.equal(failureAction(null), "retry");
});

test("retry schedule: 10 minutes x6 for temporary errors, 1h doubling capped at 24h for rate limits", () => {
  assert.equal(nextRetryDelayMs("retry", 0), RETRY_DELAY_MS);
  assert.equal(nextRetryDelayMs("retry", MAX_RETRY_ATTEMPTS - 1), RETRY_DELAY_MS);
  assert.equal(nextRetryDelayMs("retry", MAX_RETRY_ATTEMPTS), null);
  assert.equal(nextRetryDelayMs("rate_limit", 0), 60 * 60_000);
  assert.equal(nextRetryDelayMs("rate_limit", 2), 4 * 60 * 60_000);
  assert.equal(nextRetryDelayMs("rate_limit", 4), 16 * 60 * 60_000);
  assert.equal(nextRetryDelayMs("rate_limit", 5), null);
  assert.ok((nextRetryDelayMs("rate_limit", 4) ?? 0) <= RATE_LIMIT_MAX_MS);
  for (const kind of ["bad_body", "ambiguous", "unknown", "refresh_token", "reconnect"] as const) {
    assert.equal(nextRetryDelayMs(kind, 0), null, kind);
  }
  assert.equal(gaveUpNote("retry", 0), "");
  assert.match(gaveUpNote("retry", 6), /tried 7 times/);
});

// ---- Per-network table (WP3, 2026-12-18) ----------------------------------------------------------

test("duplicate content is refused for good on every network, whatever the HTTP status", () => {
  const cases: [string, string, { status?: number }][] = [
    ["x", "X rejected a duplicate post (the same text was posted recently).", { status: 403 }],
    ["x", "You are not allowed to create a Tweet with duplicate content.", {}],
    ["linkedin", "LinkedIn post failed (422: Content is a duplicate of urn:li:share:1)", { status: 422 }],
    ["linkedin", "LinkedIn post failed (422: DUPLICATE_POST)", { status: 422 }],
    ["facebook", "(#506) Duplicate status message", {}],
    ["threads", "(#506) Duplicate status message", { status: 400 }],
    ["mastodon", "Mastodon post failed: Validation failed: duplicate status", { status: 503 }],
    ["bluesky", "This post was already posted", { status: 500 }],
  ];
  for (const [platform, raw, opts] of cases) {
    const c = classifyPublishError(platform, raw, opts);
    assert.equal(c.kind, "bad_body", `${platform}: ${raw}`);
    assert.equal(failureAction(c.kind), "edit");
  }
});

test("X 429 keeps the reset time from X's headers so the retry waits for it", () => {
  const c = classifyPublishError("x", "X rate limit reached for this app or account. Retry later. (resets 2026-12-18T10:15:00.000Z)", { status: 429 });
  assert.equal(c.kind, "rate_limit");
  assert.equal(c.retryAt?.toISOString(), "2026-12-18T10:15:00.000Z");
  assert.equal(classifyPublishError("x", "X rate limit reached for this app or account. Retry later.", { status: 429 }).retryAt, undefined);
  assert.equal(resetTimeFromError("(resets not-a-date)"), undefined);
  // Only rate limits carry a reset time.
  assert.equal(classifyPublishError("x", "X error (HTTP 400) (resets 2026-12-18T10:15:00.000Z)", { status: 400 }).retryAt, undefined);
});

test("LinkedIn 422 is a content problem the user fixes; 5xx after the post call is ambiguous", () => {
  assert.equal(classifyPublishError("linkedin", "LinkedIn post failed (422: /commentary: field too long)", { status: 422 }).kind, "bad_body");
  assert.equal(classifyPublishError("linkedin", "LinkedIn post failed (500: Internal error)", { status: 500 }).kind, "ambiguous");
  assert.equal(classifyPublishError("linkedin", "LinkedIn post failed (429: Too many requests)", { status: 429 }).kind, "rate_limit");
  assert.equal(classifyPublishError("linkedin", "LinkedIn post failed (401: EXPIRED_ACCESS_TOKEN)", { status: 401, tokenDead: true }).kind, "refresh_token");
});

test("TikTok spam_risk codes: daily caps are rate limits, flagged content is edited", () => {
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: spam_risk_too_many_posts").kind, "rate_limit");
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: spam_risk_too_many_pending_share").kind, "rate_limit");
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: spam_risk_text").kind, "bad_body");
  assert.equal(classifyPublishError("tiktok", "TikTok publish failed: spam_risk_user_banned_from_posting").kind, "bad_body");
  assert.equal(classifyPublishError("tiktok_business", "spam_risk_too_many_posts (code 1)").kind, "rate_limit");
});

test("Google Business Profile: quota is a rate limit, a pending API approval asks for no edit", () => {
  assert.equal(classifyPublishError("gbp", "Google post failed: Quota exceeded for quota metric 'Requests'").kind, "rate_limit");
  assert.equal(classifyPublishError("gbp", "RESOURCE_EXHAUSTED").kind, "rate_limit");
  // Not the member's fault and not their token: never "reconnect" (that would expire a healthy account), never retried.
  const pending = classifyPublishError("gbp", "Google Business Profile posting is waiting for Google's approval.", { status: 429 });
  assert.equal(pending.kind, "unknown");
  assert.match(pending.message, /waiting for Google's approval/);
});

test("Meta Graph codes kept as (#code) classify for Facebook, Instagram and Threads", () => {
  for (const p of ["facebook", "instagram", "threads"]) {
    assert.equal(classifyPublishError(p, "(#4) Application request limit reached").kind, "rate_limit", p);
    assert.equal(classifyPublishError(p, "(#32) Page request limit reached").kind, "rate_limit", p);
    assert.equal(classifyPublishError(p, "(#613) Calls to this api have exceeded the rate limit.").kind, "rate_limit", p);
    assert.equal(classifyPublishError(p, "(#368) The action attempted has been deemed abusive").kind, "bad_body", p);
    assert.equal(classifyPublishError(p, "(#100) Invalid parameter").kind, "bad_body", p);
    assert.equal(classifyPublishError(p, "(#10) Application does not have permission for this action").kind, "bad_body", p);
    assert.equal(classifyPublishError(p, "(#2) Service temporarily unavailable").kind, "retry", p);
    assert.equal(classifyPublishError(p, "(#190) Malformed access token").kind, "refresh_token", p);
  }
});
