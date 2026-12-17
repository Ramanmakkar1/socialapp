// Outgoing webhooks, the database + network part (migration 056). Payload shapes, signing and the
// URL safety rules live in src/lib/webhooks.ts.
//
//   enqueue  - notify*() helpers called from the existing flows (publisher, Auto-DM contact capture,
//              approval requests). They only INSERT delivery rows and NEVER throw: a webhook problem
//              must never break publishing or DMs.
//   send     - drainWebhookQueue() runs at the end of the every-minute publish-posts job; the
//              "Send test" button sends right away (sendTestEvent).
//
// Every request re-checks the URL and resolves DNS through a lookup that refuses private addresses,
// so a host that later points at 127.0.0.1 / 169.254.169.254 (DNS rebinding) is still refused.
import { lookup as dnsLookup, promises as dnsPromises, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { BRAND } from "@/lib/brand";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { isDbConfigured, query } from "@/lib/db";
import { PLAN_LIMITS, planForUser, webhookEndpointAllowed, webhookLimitMessage } from "@/lib/planLimits";
import {
  AUTO_DISABLE_AFTER,
  DELIVERY_RETENTION_DAYS,
  DELIVERY_TIMEOUT_MS,
  RESPONSE_BODY_CAP,
  approvalRequestedData,
  buildEnvelope,
  checkWebhookUrl,
  cleanDeliveryError,
  contactCapturedData,
  isBlockedIp,
  isSuccessStatus,
  isWebhookEvent,
  newWebhookSecret,
  nextRetryDelayMs,
  orderEnvelope,
  postFailedData,
  postPublishedData,
  resolveSafeAddresses,
  signatureHeader,
  testData,
  type ApprovalFacts,
  type ContactFacts,
  type ContactTrigger,
  type LookupAll,
  type PostTargetFacts,
  type UrlEnv,
  type WebhookEnvelope,
  type WebhookEventType,
} from "@/lib/webhooks";
import { notifyPostResult } from "@/lib/notifications";

function pgCode(err: unknown): string | undefined {
  return typeof err === "object" && err !== null ? ((err as { code?: unknown }).code as string | undefined) : undefined;
}

/** Table or column missing: migration 056 not applied yet. Webhooks are simply off. */
function isMissingSchema(err: unknown): boolean {
  const code = pgCode(err);
  return code === "42P01" || code === "42703";
}

/** Runs a webhook side task; never throws (a webhook must never break the flow that triggered it). */
async function safely(label: string, task: () => Promise<unknown>): Promise<void> {
  if (!isDbConfigured()) return;
  try {
    await task();
  } catch (err) {
    if (!isMissingSchema(err)) console.error(`webhooks: ${label} failed`, cleanDeliveryError(err));
  }
}

// ---------- enqueue ----------

/** Queues one event for every enabled endpoint of `ownerId` subscribed to `type`. Returns rows queued. */
export async function enqueueWebhookEvent(ownerId: string, type: WebhookEventType, data: Record<string, unknown>): Promise<number> {
  const envelope = buildEnvelope(type, ownerId, data);
  const rows = await query<{ id: string }>(
    `insert into socialapp.webhook_deliveries (endpoint_id, event_id, type, payload)
     select id, $2, $3, $4::jsonb from socialapp.webhook_endpoints
     where user_id=$1 and enabled and $3 = any(events)
     returning id`,
    [ownerId, envelope.id, type, JSON.stringify(envelope)],
  );
  return rows.length;
}

/** SQL condition: the owner in `ownerCol` has an enabled endpoint subscribed to the event in `typeParam`. */
function listening(ownerCol: string, typeParam: string): string {
  return `exists (select 1 from socialapp.webhook_endpoints we where we.user_id = ${ownerCol} and we.enabled and ${typeParam} = any(we.events))`;
}

const TARGET_FACTS_SQL = `
  select t.id as target_id, t.post_id, t.platform, t.external_post_id, t.published_at, t.error, t.error_kind,
         coalesce(t.caption_override, p.caption) as caption, p.scheduled_at, p.user_id,
         coalesce(case when t.platform = 'facebook' then sa.page_name end, sa.username, yc.title) as account_username
    from socialapp.post_targets t
    join socialapp.scheduled_posts p on p.id = t.post_id
    left join socialapp.social_accounts sa on sa.id = t.social_account_id
    left join socialapp.youtube_channels yc on yc.id = t.youtube_channel_id
   where t.id = $1 and ${listening("p.user_id", "$2")}`;

/**
 * post.published / post.failed for one post target. Call AFTER the target row was updated
 * (published, or failed for good: never for a 'retrying' attempt). Never throws.
 */
export async function notifyPostTarget(targetId: string | null | undefined, type: "post.published" | "post.failed"): Promise<void> {
  if (!targetId) return;
  // Every "post went live / failed for good" call site reports here, so the in-app bell
  // (src/lib/notifications.ts) hears about it from the same place. Never throws.
  await notifyPostResult(targetId, type);
  await safely(type, async () => {
    // One query: no row unless the owner has an endpoint listening for this event.
    const rows = await query<PostTargetFacts & { user_id: string }>(TARGET_FACTS_SQL, [targetId, type]);
    const t = rows[0];
    if (!t) return;
    await enqueueWebhookEvent(t.user_id, type, type === "post.published" ? postPublishedData(t) : postFailedData(t));
  });
}

/** contact.captured: an Auto-DM automation added a contact, or a contact shared an email / phone. Never throws. */
export async function notifyContactCaptured(contactId: string | null | undefined, trigger: ContactTrigger, ruleId?: string | null): Promise<void> {
  if (!contactId) return;
  await safely("contact.captured", async () => {
    const rows = await query<ContactFacts & { user_id: string }>(
      `select c.id as contact_id, c.user_id, c.platform, c.username, c.email, c.phone,
              sa.username as account_username, r.id as rule_id, r.name as rule_name
         from socialapp.contacts c
         left join socialapp.social_accounts sa on sa.id = c.social_account_id
         left join socialapp.dm_rules r on r.id = coalesce($2::uuid, c.source_rule_id) and r.user_id = c.user_id
        where c.id = $1 and ${listening("c.user_id", "'contact.captured'")}`,
      [contactId, ruleId ?? null],
    );
    const c = rows[0];
    if (!c) return;
    await enqueueWebhookEvent(c.user_id, "contact.captured", contactCapturedData(c, trigger));
  });
}

/** approval.requested: a team member's post now waits for an owner / admin. Never throws. */
export async function notifyApprovalRequested(postId: string | null | undefined): Promise<void> {
  if (!postId) return;
  await safely("approval.requested", async () => {
    const rows = await query<ApprovalFacts & { user_id: string }>(
      `select p.id as post_id, p.user_id, p.caption, p.scheduled_at, p.requested_mode,
              p.requested_by_user_id as requested_by_id, u.name as requested_by_name, u.email as requested_by_email,
              coalesce((select array_agg(distinct t.platform) from socialapp.post_targets t where t.post_id = p.id), '{}') as networks
         from socialapp.scheduled_posts p
         left join socialapp.users u on u.id = p.requested_by_user_id
        where p.id = $1 and p.status = 'pending_approval' and ${listening("p.user_id", "'approval.requested'")}`,
      [postId],
    );
    const a = rows[0];
    if (!a) return;
    await enqueueWebhookEvent(a.user_id, "approval.requested", approvalRequestedData(a, BRAND.url));
  });
}

// ---------- send ----------

export type SendResult = { ok: boolean; status: number | null; error: string | null };

/** DNS lookup for http(s).request that refuses private / loopback / metadata addresses. */
function safeLookup(allowLoopback: boolean): LookupFunction {
  return ((hostname: string, options: { family?: number; all?: boolean }, callback: (...args: unknown[]) => void) => {
    dnsLookup(hostname, { all: true, family: (options?.family ?? 0) as 0 | 4 | 6 }, (err, addresses) => {
      if (err) return callback(err);
      const list = addresses as LookupAddress[];
      if (list.length === 0 || (!allowLoopback && list.some((a) => isBlockedIp(a.address)))) {
        return callback(Object.assign(new Error("Refused: the host points at a private network address"), { code: "EBLOCKED" }));
      }
      if (options?.all) callback(null, list);
      else callback(null, list[0].address, list[0].family);
    });
  }) as unknown as LookupFunction;
}

/**
 * POSTs `body` once: 8 s timeout, redirects are not followed, at most RESPONSE_BODY_CAP bytes of
 * the reply are read. Never throws.
 */
export function postOnce(rawUrl: string, body: string, headers: Record<string, string>, env: UrlEnv = process.env): Promise<SendResult> {
  const check = checkWebhookUrl(rawUrl, env);
  if (!check.ok) return Promise.resolve({ ok: false, status: null, error: check.error });
  // An IP-literal host skips the DNS lookup below; checkWebhookUrl already refused private literals.
  const { url, allowLoopback } = check;
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: SendResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "POST",
        headers: { ...headers, "Content-Length": String(Buffer.byteLength(body)) },
        lookup: safeLookup(allowLoopback),
        agent: false,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        let read = 0;
        res.on("data", (chunk: Buffer) => {
          read += chunk.length;
          if (read > RESPONSE_BODY_CAP) res.destroy();
        });
        const finish = () => {
          if (isSuccessStatus(status)) done({ ok: true, status, error: null });
          else if (status >= 300 && status < 400) done({ ok: false, status, error: `Redirect (${status}) not followed. Use the final URL.` });
          else done({ ok: false, status, error: `HTTP ${status}` });
        };
        res.on("end", finish);
        res.on("close", finish);
        res.on("error", finish);
      },
    );
    const timer = setTimeout(() => {
      done({ ok: false, status: null, error: `Timed out after ${DELIVERY_TIMEOUT_MS / 1000}s` });
      req.destroy();
    }, DELIVERY_TIMEOUT_MS);
    req.on("error", (err) => done({ ok: false, status: null, error: cleanDeliveryError(err) }));
    req.end(body);
  });
}

/** Signed request headers for one delivery. */
export function deliveryHeaders(secret: string, body: string, type: string, deliveryId: string, at: Date = new Date()): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "User-Agent": "Poskoo-Webhooks/1.0",
    "Poskoo-Event": type,
    "Poskoo-Delivery": deliveryId,
    "Poskoo-Signature": signatureHeader(secret, body, at),
  };
}

type EndpointRow = { id: string; url: string; secret_enc: string; enabled: boolean };
type ClaimedDelivery = { id: string; endpoint_id: string; type: string; payload: WebhookEnvelope; attempts: number };

async function sendDelivery(d: ClaimedDelivery, endpoint: EndpointRow, send: typeof postOnce): Promise<SendResult> {
  let secret: string;
  try {
    secret = decryptToken(endpoint.secret_enc);
  } catch {
    return { ok: false, status: null, error: "The signing secret could not be read. Rotate it in Settings." };
  }
  const body = JSON.stringify(orderEnvelope(d.payload));
  return send(endpoint.url, body, deliveryHeaders(secret, body, d.type, d.id));
}

const AUTO_DISABLED_REASON = `Switched off after ${AUTO_DISABLE_AFTER} failed deliveries in a row. Fix the endpoint, then switch it back on.`;

/** Stores one attempt's outcome; schedules the retry or gives up; counts failures towards auto-disable. */
async function recordAttempt(d: ClaimedDelivery, r: SendResult, opts: { retry: boolean; countFailure: boolean }): Promise<{ endpointEnabled: boolean }> {
  const attempts = d.attempts + 1;
  if (r.ok) {
    await query(
      "update socialapp.webhook_deliveries set status='succeeded', attempts=$2, last_status_code=$3, last_error=null, updated_at=now() where id=$1",
      [d.id, attempts, r.status],
    );
    await query("update socialapp.webhook_endpoints set consecutive_failures=0 where id=$1 and consecutive_failures<>0", [d.endpoint_id]);
    return { endpointEnabled: true };
  }
  const delay = opts.retry ? nextRetryDelayMs(attempts) : null;
  await query(
    `update socialapp.webhook_deliveries set status=$2, attempts=$3, last_status_code=$4, last_error=$5,
       next_attempt_at = now() + ($6::bigint * interval '1 millisecond'), updated_at=now() where id=$1`,
    [d.id, delay === null ? "failed" : "pending", attempts, r.status, r.error, delay ?? 0],
  );
  if (!opts.countFailure) return { endpointEnabled: true };
  const ep = await query<{ enabled: boolean }>(
    `update socialapp.webhook_endpoints set consecutive_failures = consecutive_failures + 1,
       enabled = case when consecutive_failures + 1 >= $2 then false else enabled end,
       disabled_reason = case when enabled and consecutive_failures + 1 >= $2 then $3 else disabled_reason end,
       updated_at = now()
     where id=$1
     returning enabled`,
    [d.endpoint_id, AUTO_DISABLE_AFTER, AUTO_DISABLED_REASON],
  );
  if (ep[0] && !ep[0].enabled) {
    await failPendingFor(d.endpoint_id, "Not sent: the endpoint was switched off.");
    return { endpointEnabled: false };
  }
  return { endpointEnabled: true };
}

async function failPendingFor(endpointId: string, reason: string): Promise<void> {
  await query(
    `update socialapp.webhook_deliveries set status='failed', updated_at=now(),
       last_error = case when attempts > 0 and last_error is not null then last_error || ' (no more retries: the endpoint was switched off)' else $2 end
     where endpoint_id=$1 and status='pending'`,
    [endpointId, reason],
  );
}

export type DrainResult = { sent: number; succeeded: number; failed: number; pruned: number };

/**
 * Sends due deliveries (run at the end of the publish-posts job). Rows are leased for 5 minutes
 * while in flight, so an overlapping run never sends the same attempt twice. Never throws.
 */
export async function drainWebhookQueue(opts: { limit?: number; concurrency?: number; send?: typeof postOnce } = {}): Promise<DrainResult> {
  const result: DrainResult = { sent: 0, succeeded: 0, failed: 0, pruned: 0 };
  if (!isDbConfigured()) return result;
  const send = opts.send ?? postOnce;
  try {
    const pruned = await query<{ id: string }>(
      `delete from socialapp.webhook_deliveries where id in (
         select id from socialapp.webhook_deliveries where created_at < now() - ($1::int * interval '1 day') limit 1000)
       returning id`,
      [DELIVERY_RETENTION_DAYS],
    );
    result.pruned = pruned.length;
    const claimed = await query<ClaimedDelivery>(
      `update socialapp.webhook_deliveries d set next_attempt_at = now() + interval '5 minutes', updated_at = now()
        where d.id in (
          select d2.id from socialapp.webhook_deliveries d2
            join socialapp.webhook_endpoints e on e.id = d2.endpoint_id
           where d2.status = 'pending' and d2.next_attempt_at <= now() and e.enabled
           order by d2.next_attempt_at
           limit $1
           for update of d2 skip locked)
        returning d.id, d.endpoint_id, d.type, d.payload, d.attempts`,
      [opts.limit ?? 25],
    );
    if (claimed.length === 0) return result;
    const endpoints = await query<EndpointRow>(
      "select id, url, secret_enc, enabled from socialapp.webhook_endpoints where id = any($1::uuid[])",
      [[...new Set(claimed.map((c) => c.endpoint_id))]],
    );
    const byId = new Map(endpoints.map((e) => [e.id, e]));
    const queue = [...claimed];
    const worker = async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        const endpoint = byId.get(d.endpoint_id);
        if (!endpoint?.enabled) continue;
        try {
          const r = await sendDelivery(d, endpoint, send);
          result.sent += 1;
          if (r.ok) result.succeeded += 1;
          else result.failed += 1;
          const after = await recordAttempt(d, r, { retry: true, countFailure: true });
          // Auto-disabled mid-run: skip this endpoint's other claimed rows (already marked failed).
          if (!after.endpointEnabled) endpoint.enabled = false;
        } catch (err) {
          console.error("webhooks: delivery bookkeeping failed", d.id, cleanDeliveryError(err));
        }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 5) }, worker));
  } catch (err) {
    if (!isMissingSchema(err)) console.error("webhooks: drain failed", cleanDeliveryError(err));
  }
  return result;
}

// ---------- endpoints (Settings > Webhooks) ----------

export type WebhookEndpointView = {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  consecutive_failures: number;
  disabled_reason: string | null;
  created_at: Date;
};

export type WebhookDeliveryView = {
  id: string;
  endpoint_id: string;
  event_id: string;
  type: string;
  status: "pending" | "succeeded" | "failed";
  attempts: number;
  last_status_code: number | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
};

export async function listWebhookEndpoints(ownerId: string): Promise<WebhookEndpointView[]> {
  if (!isDbConfigured()) return [];
  try {
    return await query<WebhookEndpointView>(
      "select id, url, events, enabled, consecutive_failures, disabled_reason, created_at from socialapp.webhook_endpoints where user_id=$1 order by created_at",
      [ownerId],
    );
  } catch {
    return [];
  }
}

/** The last `perEndpoint` deliveries of each of the owner's endpoints, newest first. */
export async function listRecentDeliveries(ownerId: string, perEndpoint = 20): Promise<WebhookDeliveryView[]> {
  if (!isDbConfigured()) return [];
  try {
    return await query<WebhookDeliveryView>(
      `select id, endpoint_id, event_id, type, status, attempts, last_status_code, last_error, created_at, updated_at from (
         select d.*, row_number() over (partition by d.endpoint_id order by d.created_at desc) as rn
           from socialapp.webhook_deliveries d
           join socialapp.webhook_endpoints e on e.id = d.endpoint_id
          where e.user_id = $1) x
        where rn <= $2 order by created_at desc`,
      [ownerId, perEndpoint],
    );
  } catch {
    return [];
  }
}

export type WebhookDeps = { lookupAll?: LookupAll; env?: UrlEnv };

const defaultLookupAll: LookupAll = (host) => dnsPromises.lookup(host, { all: true });

/** URL checks used on save: static rules plus a DNS lookup that refuses private addresses. */
export async function validateEndpointUrl(raw: string, deps: WebhookDeps = {}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const check = checkWebhookUrl(raw, deps.env ?? process.env);
  if (!check.ok) return check;
  const dns = await resolveSafeAddresses(check.url.hostname, deps.lookupAll ?? defaultLookupAll, check.allowLoopback);
  if (!dns.ok) return dns;
  return { ok: true, url: check.url.toString() };
}

function cleanEvents(events: unknown[]): string[] {
  return [...new Set(events.filter(isWebhookEvent))];
}

export async function createWebhookEndpoint(ownerId: string, rawUrl: string, events: unknown[], deps: WebhookDeps = {}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const picked = cleanEvents(events);
  if (picked.length === 0) return { ok: false, error: "Pick at least one event." };
  const valid = await validateEndpointUrl(rawUrl, deps);
  if (!valid.ok) return valid;
  try {
    const [plan, counted] = await Promise.all([
      planForUser(ownerId),
      query<{ n: number }>("select count(*)::int as n from socialapp.webhook_endpoints where user_id=$1", [ownerId]),
    ]);
    if (!webhookEndpointAllowed(counted[0]?.n ?? 0, plan)) return { ok: false, error: webhookLimitMessage(PLAN_LIMITS[plan].webhookEndpoints, plan) };
    const rows = await query<{ id: string }>(
      "insert into socialapp.webhook_endpoints (user_id, url, events, secret_enc) values ($1, $2, $3::text[], $4) returning id",
      [ownerId, valid.url, picked, encryptToken(newWebhookSecret())],
    );
    return rows[0] ? { ok: true, id: rows[0].id } : { ok: false, error: "Could not save the webhook. Please try again." };
  } catch (err) {
    console.error("webhooks: create failed", ownerId, cleanDeliveryError(err));
    return { ok: false, error: "Could not save the webhook. Please try again." };
  }
}

export async function updateWebhookEvents(ownerId: string, id: string, events: unknown[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const picked = cleanEvents(events);
  if (picked.length === 0) return { ok: false, error: "Pick at least one event." };
  await query("update socialapp.webhook_endpoints set events=$3::text[], updated_at=now() where id=$1 and user_id=$2", [id, ownerId, picked]);
  return { ok: true };
}

/** Switch on (clears the failure count and reason) or off (unsent deliveries are dropped). */
export async function setWebhookEnabled(ownerId: string, id: string, enabled: boolean): Promise<void> {
  if (enabled) {
    await query(
      "update socialapp.webhook_endpoints set enabled=true, consecutive_failures=0, disabled_reason=null, updated_at=now() where id=$1 and user_id=$2",
      [id, ownerId],
    );
    return;
  }
  const rows = await query<{ id: string }>(
    "update socialapp.webhook_endpoints set enabled=false, disabled_reason=null, updated_at=now() where id=$1 and user_id=$2 returning id",
    [id, ownerId],
  );
  if (rows[0]) await failPendingFor(id, "Not sent: the endpoint was switched off.");
}

export async function deleteWebhookEndpoint(ownerId: string, id: string): Promise<void> {
  await query("delete from socialapp.webhook_endpoints where id=$1 and user_id=$2", [id, ownerId]);
}

export async function rotateWebhookSecret(ownerId: string, id: string): Promise<boolean> {
  const rows = await query<{ id: string }>(
    "update socialapp.webhook_endpoints set secret_enc=$3, updated_at=now() where id=$1 and user_id=$2 returning id",
    [id, ownerId, encryptToken(newWebhookSecret())],
  );
  return rows.length > 0;
}

export async function revealWebhookSecret(ownerId: string, id: string): Promise<string | null> {
  const rows = await query<{ secret_enc: string }>("select secret_enc from socialapp.webhook_endpoints where id=$1 and user_id=$2", [id, ownerId]);
  if (!rows[0]) return null;
  try {
    return decryptToken(rows[0].secret_enc);
  } catch {
    return null;
  }
}

/**
 * "Send test": one webhook.test delivery sent right now (also to a switched-off endpoint, so the
 * owner can check a fix first). No retries, and it does not count towards auto-disable.
 */
export async function sendTestEvent(ownerId: string, id: string, send: typeof postOnce = postOnce): Promise<SendResult> {
  const endpoints = await query<EndpointRow>("select id, url, secret_enc, enabled from socialapp.webhook_endpoints where id=$1 and user_id=$2", [id, ownerId]);
  const endpoint = endpoints[0];
  if (!endpoint) return { ok: false, status: null, error: "Webhook not found." };
  const envelope = buildEnvelope("webhook.test", ownerId, testData(endpoint.id));
  const rows = await query<{ id: string }>(
    "insert into socialapp.webhook_deliveries (endpoint_id, event_id, type, payload, next_attempt_at) values ($1, $2, 'webhook.test', $3::jsonb, now() + interval '1 day') returning id",
    [endpoint.id, envelope.id, JSON.stringify(envelope)],
  );
  const delivery: ClaimedDelivery = { id: rows[0].id, endpoint_id: endpoint.id, type: "webhook.test", payload: envelope, attempts: 0 };
  const r = await sendDelivery(delivery, endpoint, send);
  await recordAttempt(delivery, r, { retry: false, countFailure: false });
  return r;
}
