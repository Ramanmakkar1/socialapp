import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { PLAN_LIMITS, webhookEndpointAllowed, webhookLimitMessage } from "./planLimits.ts";
import { createWebhookEndpoint, drainWebhookQueue, enqueueWebhookEvent, postOnce, sendTestEvent } from "./webhookDelivery.ts";
import {
  AUTO_DISABLE_AFTER,
  MAX_ATTEMPTS,
  RETRY_DELAYS_MS,
  approvalRequestedData,
  buildEnvelope,
  captionExcerpt,
  checkWebhookUrl,
  contactCapturedData,
  isBlockedIp,
  newEventId,
  newWebhookSecret,
  nextRetryDelayMs,
  orderEnvelope,
  postFailedData,
  postPublishedData,
  resolveSafeAddresses,
  signBody,
  signatureHeader,
  verifySignature,
  type PostTargetFacts,
} from "./webhooks.ts";
import { createHmac } from "node:crypto";

const OWNER = "11111111-1111-4111-8111-111111111111";
const PROD = { NODE_ENV: "production" };
const DEV = { NODE_ENV: "development" };

async function withPool<T>(handlers: FakeHandler[], run: () => Promise<T>) {
  const { pool, calls } = createFakePool(handlers);
  const restore = installFakePool(pool);
  try {
    return { value: await run(), calls };
  } finally {
    restore();
  }
}

// ---------- signing ----------

test("signature: t=<unix>,v1=<hex HMAC-SHA256 of '<t>.<body>'>", () => {
  const at = new Date("2026-11-29T12:00:00Z");
  const body = '{"id":"evt_1"}';
  const header = signatureHeader("whsec_test", body, at);
  const t = Math.floor(at.getTime() / 1000);
  const hex = createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex");
  assert.equal(header, `t=${t},v1=${hex}`);
  assert.equal(signBody("whsec_test", t, body), hex);
});

test("verifySignature: accepts the real one, rejects other secrets, edited bodies and old timestamps", () => {
  const at = new Date("2026-11-29T12:00:00Z");
  const body = '{"a":1}';
  const header = signatureHeader("s1", body, at);
  assert.equal(verifySignature("s1", body, header, at), true);
  assert.equal(verifySignature("s2", body, header, at), false);
  assert.equal(verifySignature("s1", '{"a":2}', header, at), false);
  assert.equal(verifySignature("s1", body, header, new Date(at.getTime() + 10 * 60_000)), false);
  assert.equal(verifySignature("s1", body, "garbage", at), false);
});

test("ids and secrets have the documented prefixes and are random", () => {
  assert.match(newEventId(), /^evt_[0-9a-f]{24}$/);
  assert.match(newWebhookSecret(), /^whsec_[A-Za-z0-9_-]{32}$/);
  assert.notEqual(newWebhookSecret(), newWebhookSecret());
});

// ---------- retries ----------

test("backoff: ~1m, 5m, 30m, 2h, 12h, then give up after 6 attempts", () => {
  assert.equal(MAX_ATTEMPTS, 6);
  assert.deepEqual([1, 2, 3, 4, 5].map(nextRetryDelayMs), [60_000, 300_000, 1_800_000, 7_200_000, 43_200_000]);
  assert.deepEqual([...RETRY_DELAYS_MS], [60_000, 300_000, 1_800_000, 7_200_000, 43_200_000]);
  assert.equal(nextRetryDelayMs(6), null);
  assert.equal(nextRetryDelayMs(0), null);
  assert.equal(AUTO_DISABLE_AFTER, 15);
});

// ---------- URL / SSRF ----------

test("isBlockedIp: private, loopback, link-local, metadata and reserved ranges (IPv4 + IPv6)", () => {
  for (const ip of [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
    "::ffff:7f00:1", "64:ff9b::a9fe:a9fe", "2002:a9fe:a9fe::1", "ff02::1", "2001:db8::1", "not-an-ip",
  ]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8", "2a00:1450:4001::200e"]) {
    assert.equal(isBlockedIp(ip), false, ip);
  }
});

test("checkWebhookUrl: https only in production, ports 443/80/8443, no private literals or credentials", () => {
  assert.equal(checkWebhookUrl("https://hooks.zapier.com/hooks/catch/1/abc/", PROD).ok, true);
  assert.equal(checkWebhookUrl("https://example.com:8443/x", PROD).ok, true);
  const refused = [
    "http://example.com/x",
    "ftp://example.com/x",
    "https://example.com:22/x",
    "https://user:pw@example.com/x",
    "https://127.0.0.1/x",
    "https://[::1]/x",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/x",
    "https://localhost/x",
    "http://localhost:3000/x",
    "https://printer.local/x",
    "not a url",
    "",
  ];
  for (const u of refused) assert.equal(checkWebhookUrl(u, PROD).ok, false, u);
});

test("checkWebhookUrl: http://localhost is allowed outside production only", () => {
  const dev = checkWebhookUrl("http://localhost:3000/hook", DEV);
  assert.equal(dev.ok, true);
  assert.equal(dev.ok && dev.allowLoopback, true);
  assert.equal(checkWebhookUrl("http://example.com/hook", DEV).ok, false);
  assert.equal(checkWebhookUrl("http://localhost:3000/hook", PROD).ok, false);
});

test("resolveSafeAddresses: refuses a host when any resolved address is private", async () => {
  const lookup = (map: Record<string, string[]>) => async (h: string) => (map[h] ?? []).map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
  const dns = lookup({ "good.example": ["93.184.216.34"], "rebind.example": ["93.184.216.34", "127.0.0.1"], "meta.example": ["169.254.169.254"], "v6.example": ["fd00::1"] });
  assert.equal((await resolveSafeAddresses("good.example", dns)).ok, true);
  assert.equal((await resolveSafeAddresses("rebind.example", dns)).ok, false);
  assert.equal((await resolveSafeAddresses("meta.example", dns)).ok, false);
  assert.equal((await resolveSafeAddresses("v6.example", dns)).ok, false);
  assert.equal((await resolveSafeAddresses("missing.example", dns)).ok, false);
  assert.equal((await resolveSafeAddresses("throws.example", async () => { throw new Error("ENOTFOUND"); })).ok, false);
});

// ---------- payloads ----------

const TARGET: PostTargetFacts = {
  post_id: "p1",
  target_id: "t1",
  platform: "youtube",
  account_username: "My Channel",
  external_post_id: "https://youtu.be/abc",
  caption: "  Hello\n\nworld  ",
  scheduled_at: new Date("2026-11-29T10:00:00Z"),
  published_at: new Date("2026-11-29T10:01:00Z"),
  error: null,
  error_kind: null,
};

test("envelope: id, type, created_at, workspace_id, data in that order", () => {
  const env = buildEnvelope("webhook.test", OWNER, { a: 1 }, new Date("2026-11-29T00:00:00Z"), "evt_x");
  assert.deepEqual(Object.keys(env), ["id", "type", "created_at", "workspace_id", "data"]);
  assert.equal(env.created_at, "2026-11-29T00:00:00.000Z");
  const shuffled = { data: env.data, workspace_id: env.workspace_id, type: env.type, created_at: env.created_at, id: env.id };
  assert.deepEqual(Object.keys(orderEnvelope(shuffled)), ["id", "type", "created_at", "workspace_id", "data"]);
});

test("post.published payload: stable keys, URL only when the remote id is a link", () => {
  const d = postPublishedData(TARGET);
  assert.deepEqual(Object.keys(d), ["post_id", "target_id", "network", "account_username", "remote_id", "url", "caption_excerpt", "scheduled_at", "published_at"]);
  assert.equal(d.url, "https://youtu.be/abc");
  assert.equal(d.caption_excerpt, "Hello world");
  assert.equal(d.published_at, "2026-11-29T10:01:00.000Z");
  const ig = postPublishedData({ ...TARGET, platform: "instagram", external_post_id: "1789" });
  assert.equal(ig.remote_id, "1789");
  assert.equal(ig.url, null);
  const reminder = postPublishedData({ ...TARGET, external_post_id: "reminder:confirmed" });
  assert.equal(reminder.remote_id, null);
});

test("post.failed payload: error + error_kind, defaults when missing", () => {
  const at = new Date("2026-11-29T11:00:00Z");
  const d = postFailedData({ ...TARGET, error: "Reconnect Instagram", error_kind: "reconnect" }, at);
  assert.equal(d.error, "Reconnect Instagram");
  assert.equal(d.error_kind, "reconnect");
  assert.equal(d.failed_at, at.toISOString());
  const bare = postFailedData(TARGET, at);
  assert.equal(bare.error_kind, "unknown");
  assert.equal(JSON.stringify(d).includes("token"), false);
});

test("contact.captured and approval.requested payloads", () => {
  const c = contactCapturedData(
    { contact_id: "c1", platform: "instagram", username: "fan", email: "a@b.co", phone: null, account_username: "brand", rule_id: "r1", rule_name: "Giveaway" },
    "email_shared",
  );
  assert.deepEqual(c.automation, { id: "r1", name: "Giveaway" });
  assert.equal(c.trigger, "email_shared");
  assert.equal(contactCapturedData({ contact_id: "c1", platform: "instagram", username: null, email: null, phone: null, account_username: null, rule_id: null, rule_name: null }, "new_contact").automation, null);
  const a = approvalRequestedData(
    { post_id: "p1", caption: "x", scheduled_at: null, networks: ["x", "instagram", "x"], requested_mode: "queue", requested_by_id: "u2", requested_by_name: "Sam", requested_by_email: "sam@example.com" },
    "https://poskoo.com/",
  );
  assert.deepEqual(a.networks, ["instagram", "x"]);
  assert.equal(a.mode, "queue");
  assert.equal(a.review_url, "https://poskoo.com/app/publish#approvals-heading");
  assert.equal(a.scheduled_at, null);
});

test("captionExcerpt trims long captions with an ellipsis", () => {
  const long = "a".repeat(400);
  const out = captionExcerpt(long);
  assert.equal(out.length, 280);
  assert.ok(out.endsWith("…"));
  assert.equal(captionExcerpt(null), "");
});

// ---------- plan limits ----------

test("plan limits: Free 1, Pro 5, Agency 20 endpoints", () => {
  assert.equal(PLAN_LIMITS.Free.webhookEndpoints, 1);
  assert.equal(PLAN_LIMITS.Pro.webhookEndpoints, 5);
  assert.equal(PLAN_LIMITS.Agency.webhookEndpoints, 20);
  assert.equal(webhookEndpointAllowed(0, "Free"), true);
  assert.equal(webhookEndpointAllowed(1, "Free"), false);
  assert.equal(webhookEndpointAllowed(4, "Pro"), true);
  assert.equal(webhookEndpointAllowed(5, "Pro"), false);
  assert.equal(webhookEndpointAllowed(19, "Agency"), true);
  assert.equal(webhookEndpointAllowed(20, "Agency"), false);
  assert.match(webhookLimitMessage(1, "Free"), /1 webhook endpoint and it is in use.*Upgrade to Pro/);
});

test("createWebhookEndpoint: the 2nd endpoint on Free is refused on the server", async () => {
  const lookupAll = async () => [{ address: "93.184.216.34", family: 4 }];
  const { value } = await withPool(
    [
      { match: /^select created_by_user_id from socialapp\.users/, reply: () => [{ created_by_user_id: null }] },
      { match: /^select email from socialapp\.users/, reply: () => [{ email: "owner@example.com" }] },
      { match: /^select plan, status, past_due_since from socialapp\.billing_subscriptions/, reply: () => [] },
      { match: /^select count\(\*\)::int as n from socialapp\.webhook_endpoints/, reply: () => [{ n: 1 }] },
    ],
    () => createWebhookEndpoint(OWNER, "https://hooks.example.com/x", ["post.published"], { lookupAll, env: PROD }),
  );
  assert.equal(value.ok, false);
  assert.match(!value.ok ? value.error : "", /Free plan includes 1 webhook endpoint/);
});

test("createWebhookEndpoint: validates events and the URL before touching the database", async () => {
  const lookupAll = async () => [{ address: "10.0.0.1", family: 4 }];
  const first = await withPool([], () => createWebhookEndpoint(OWNER, "https://hooks.example.com/x", ["nope"], { lookupAll, env: PROD }));
  assert.equal(first.value.ok, false);
  const second = await withPool([], () => createWebhookEndpoint(OWNER, "https://internal.example.com/x", ["post.failed"], { lookupAll, env: PROD }));
  assert.equal(second.value.ok, false);
  assert.equal(first.calls.length + second.calls.length, 0);
});

test("enqueueWebhookEvent: one insert that fans out to enabled, subscribed endpoints", async () => {
  const { value, calls } = await withPool(
    [{ match: /^insert into socialapp\.webhook_deliveries/, reply: () => [{ id: "d1" }, { id: "d2" }] }],
    () => enqueueWebhookEvent(OWNER, "post.failed", { post_id: "p1" }),
  );
  assert.equal(value, 2);
  assert.match(calls[0].sql, /where user_id=\$1 and enabled and \$3 = any\(events\)/);
  const payload = JSON.parse(calls[0].params[3] as string);
  assert.equal(payload.type, "post.failed");
  assert.equal(payload.workspace_id, OWNER);
  assert.match(payload.id, /^evt_/);
});

// ---------- delivery ----------

test("postOnce: signed POST with the documented headers; redirects are not followed", async () => {
  const seen: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ headers: req.headers, body });
      if (req.url === "/redirect") {
        res.writeHead(302, { Location: "http://localhost/elsewhere" });
        res.end();
        return;
      }
      res.writeHead(req.url === "/fail" ? 500 : 204);
      res.end("x".repeat(10_000));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  try {
    const body = '{"id":"evt_1"}';
    const headers = { "Content-Type": "application/json", "User-Agent": "Poskoo-Webhooks/1.0", "Poskoo-Event": "webhook.test", "Poskoo-Delivery": "d1", "Poskoo-Signature": signatureHeader("s", body) };
    const ok = await postOnce(`http://localhost:${port}/ok`, body, headers, DEV);
    assert.deepEqual(ok, { ok: true, status: 204, error: null });
    assert.equal(seen[0].body, body);
    assert.equal(seen[0].headers["poskoo-event"], "webhook.test");
    assert.equal(seen[0].headers["user-agent"], "Poskoo-Webhooks/1.0");
    assert.equal(verifySignature("s", seen[0].body, String(seen[0].headers["poskoo-signature"])), true);
    const fail = await postOnce(`http://localhost:${port}/fail`, body, headers, DEV);
    assert.equal(fail.ok, false);
    assert.equal(fail.status, 500);
    const redirect = await postOnce(`http://localhost:${port}/redirect`, body, headers, DEV);
    assert.equal(redirect.ok, false);
    assert.equal(redirect.status, 302);
    assert.equal(seen.length, 3); // the redirect target was never requested
    // Production rules refuse the same local URL before any request is made.
    const refused = await postOnce(`http://localhost:${port}/ok`, body, headers, PROD);
    assert.equal(refused.ok, false);
    assert.equal(seen.length, 3);
  } finally {
    server.close();
  }
});

test("drainWebhookQueue: failed attempt is rescheduled with backoff and counted towards auto-disable", async () => {
  const { encryptToken } = await import("./crypto.ts");
  const updates: { sql: string; params: unknown[] }[] = [];
  const payload = buildEnvelope("post.failed", OWNER, { post_id: "p1" });
  let secretEnc = "";
  const { value } = await withPool(
    [
      { match: /^delete from socialapp\.webhook_deliveries/, reply: () => [] },
      { match: /^update socialapp\.webhook_deliveries d set next_attempt_at = now\(\) \+ interval '5 minutes'/, reply: () => [{ id: "d1", endpoint_id: "e1", type: "post.failed", payload, attempts: 2 }] },
      { match: /^select id, url, secret_enc, enabled from socialapp\.webhook_endpoints/, reply: () => [{ id: "e1", url: "https://hooks.example.com/x", secret_enc: (secretEnc ||= encryptToken("whsec_abc")), enabled: true }] },
      { match: /^update socialapp\.webhook_deliveries set status=\$2/, reply: (params, sql) => (updates.push({ sql, params }), []) },
      { match: /^update socialapp\.webhook_endpoints set consecutive_failures = consecutive_failures \+ 1/, reply: (params, sql) => (updates.push({ sql, params }), [{ enabled: true }]) },
    ],
    () =>
      drainWebhookQueue({
        send: async (url, body, headers) => {
          assert.equal(url, "https://hooks.example.com/x");
          assert.equal(headers["Poskoo-Delivery"], "d1");
          assert.equal(verifySignature("whsec_abc", body, headers["Poskoo-Signature"]), true);
          return { ok: false, status: 503, error: "HTTP 503" };
        },
      }),
  );
  assert.deepEqual(value, { sent: 1, succeeded: 0, failed: 1, pruned: 0 });
  // 3rd attempt failed -> pending again, retry in 30 minutes.
  assert.deepEqual(updates[0].params, ["d1", "pending", 3, 503, "HTTP 503", 1_800_000]);
  assert.deepEqual(updates[1].params.slice(0, 2), ["e1", AUTO_DISABLE_AFTER]);
});

test("sendTestEvent: sends once, no retry, does not count towards auto-disable", async () => {
  const { encryptToken } = await import("./crypto.ts");
  const sqls: string[] = [];
  const { value } = await withPool(
    [
      { match: /^select id, url, secret_enc, enabled from socialapp\.webhook_endpoints where id=\$1 and user_id=\$2/, reply: () => [{ id: "e1", url: "https://hooks.example.com/x", secret_enc: encryptToken("whsec_t"), enabled: false }] },
      { match: /^insert into socialapp\.webhook_deliveries/, reply: () => [{ id: "d9" }] },
      { match: /^update socialapp\.webhook_deliveries set status=\$2/, reply: (params, sql) => (sqls.push(sql), assert.equal(params[1], "failed"), []) },
    ],
    () => sendTestEvent(OWNER, "e1", async (_url, body) => {
      assert.equal(JSON.parse(body).type, "webhook.test");
      return { ok: false, status: null, error: "Timed out after 8s" };
    }),
  );
  assert.equal(value.ok, false);
  assert.equal(sqls.length, 1);
});
