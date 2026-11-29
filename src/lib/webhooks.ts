// Outgoing webhooks, the pure part: event names, payload shapes, signing, retry schedule and the
// URL / IP safety rules. No database or network here (see src/lib/webhookDelivery.ts), so all of it
// is unit-tested in webhooks.test.ts. The payload shapes are public (documented on /developers):
// add fields if needed, never rename or remove them.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

export const WEBHOOK_EVENTS = ["post.published", "post.failed", "contact.captured", "approval.requested"] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number] | "webhook.test";

export const WEBHOOK_EVENT_LABEL: Record<(typeof WEBHOOK_EVENTS)[number], string> = {
  "post.published": "A post went live on a network",
  "post.failed": "A post failed on a network (after automatic retries)",
  "contact.captured": "An Auto-DM captured a contact",
  "approval.requested": "A team member sent a post for approval",
};

export function isWebhookEvent(v: unknown): v is (typeof WEBHOOK_EVENTS)[number] {
  return typeof v === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(v);
}

export type WebhookEnvelope<D = Record<string, unknown>> = {
  id: string;
  type: WebhookEventType;
  created_at: string;
  /** The workspace owner's user id (all workspace data is keyed by it). */
  workspace_id: string;
  data: D;
};

export function newEventId(): string {
  return `evt_${randomBytes(12).toString("hex")}`;
}

export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

export function buildEnvelope<D extends Record<string, unknown>>(type: WebhookEventType, workspaceId: string, data: D, at: Date = new Date(), id: string = newEventId()): WebhookEnvelope<D> {
  return { id, type, created_at: at.toISOString(), workspace_id: workspaceId, data };
}

/** Same envelope with keys in the documented order (jsonb storage sorts keys). */
export function orderEnvelope(p: WebhookEnvelope): WebhookEnvelope {
  return { id: p.id, type: p.type, created_at: p.created_at, workspace_id: p.workspace_id, data: p.data };
}

// ---------- payload builders ----------

const EXCERPT_CHARS = 280;

export function captionExcerpt(caption: string | null | undefined, max = EXCERPT_CHARS): string {
  const text = (caption ?? "").replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type PostTargetFacts = {
  post_id: string;
  target_id: string;
  platform: string;
  account_username: string | null;
  external_post_id: string | null;
  caption: string | null;
  scheduled_at: Date | string | null;
  published_at: Date | string | null;
  error: string | null;
  error_kind: string | null;
};

/** The network's post id, unless it is one of Poskoo's internal markers (reminder channels). */
function remoteId(ext: string | null): string | null {
  if (!ext || ext.startsWith("reminder:")) return null;
  return ext;
}

export function postPublishedData(t: PostTargetFacts) {
  const remote = remoteId(t.external_post_id);
  return {
    post_id: t.post_id,
    target_id: t.target_id,
    network: t.platform,
    account_username: t.account_username,
    remote_id: remote,
    url: remote && /^https?:\/\//i.test(remote) ? remote : null,
    caption_excerpt: captionExcerpt(t.caption),
    scheduled_at: iso(t.scheduled_at),
    published_at: iso(t.published_at) ?? new Date().toISOString(),
  };
}

export function postFailedData(t: PostTargetFacts, at: Date = new Date()) {
  return {
    post_id: t.post_id,
    target_id: t.target_id,
    network: t.platform,
    account_username: t.account_username,
    error: t.error ?? "Publishing failed",
    error_kind: t.error_kind ?? "unknown",
    caption_excerpt: captionExcerpt(t.caption),
    scheduled_at: iso(t.scheduled_at),
    failed_at: at.toISOString(),
  };
}

export type ContactTrigger = "new_contact" | "email_shared" | "phone_shared";

export type ContactFacts = {
  contact_id: string;
  platform: string;
  username: string | null;
  email: string | null;
  phone: string | null;
  account_username: string | null;
  rule_id: string | null;
  rule_name: string | null;
};

export function contactCapturedData(c: ContactFacts, trigger: ContactTrigger) {
  return {
    contact_id: c.contact_id,
    network: c.platform,
    username: c.username,
    email: c.email,
    phone: c.phone,
    account_username: c.account_username,
    automation: c.rule_id ? { id: c.rule_id, name: c.rule_name ?? "" } : null,
    trigger,
  };
}

export type ApprovalFacts = {
  post_id: string;
  caption: string | null;
  scheduled_at: Date | string | null;
  networks: string[];
  requested_mode: string | null;
  requested_by_id: string | null;
  requested_by_name: string | null;
  requested_by_email: string | null;
};

export function approvalRequestedData(a: ApprovalFacts, appUrl: string) {
  return {
    post_id: a.post_id,
    caption_excerpt: captionExcerpt(a.caption),
    scheduled_at: iso(a.scheduled_at),
    networks: [...new Set(a.networks)].sort(),
    mode: a.requested_mode === "queue" ? "queue" : "schedule",
    requested_by: a.requested_by_id ? { id: a.requested_by_id, name: a.requested_by_name, email: a.requested_by_email } : null,
    review_url: `${appUrl.replace(/\/+$/, "")}/app/publish#approvals-heading`,
  };
}

export function testData(endpointId: string) {
  return { message: "This is a test event from Poskoo. Your endpoint is set up.", endpoint_id: endpointId };
}

// ---------- signing ----------

/** HMAC-SHA256 hex of "<t>.<body>". */
export function signBody(secret: string, timestamp: number, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/** Value of the Poskoo-Signature header: `t=<unix seconds>,v1=<hex>`. */
export function signatureHeader(secret: string, body: string, at: Date = new Date()): string {
  const t = Math.floor(at.getTime() / 1000);
  return `t=${t},v1=${signBody(secret, t, body)}`;
}

/** Receiver-side check (also what the /developers snippet does). Rejects signatures older than `toleranceSec`. */
export function verifySignature(secret: string, body: string, header: string, now: Date = new Date(), toleranceSec = 300): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const i = kv.indexOf("=");
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  if (!Number.isInteger(t) || typeof parts.v1 !== "string") return false;
  if (Math.abs(Math.floor(now.getTime() / 1000) - t) > toleranceSec) return false;
  const expected = Buffer.from(signBody(secret, t, body), "hex");
  const given = Buffer.from(parts.v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// ---------- retries ----------

export const MAX_ATTEMPTS = 6;
/** Wait after failed attempt 1..5 (attempt 6 is the last). */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 12 * 3_600_000] as const;
/** Failed attempts in a row (any event) after which an endpoint is switched off. */
export const AUTO_DISABLE_AFTER = 15;
export const DELIVERY_TIMEOUT_MS = 8_000;
export const RESPONSE_BODY_CAP = 2_048;
export const DELIVERY_RETENTION_DAYS = 30;

/** Delay before the next try after `attemptsMade` failed attempts, or null when it was the last one. */
export function nextRetryDelayMs(attemptsMade: number): number | null {
  if (attemptsMade < 1 || attemptsMade >= MAX_ATTEMPTS) return null;
  return RETRY_DELAYS_MS[attemptsMade - 1] ?? null;
}

export function isSuccessStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

// ---------- URL + IP safety (SSRF) ----------

type IpRange = [string, number];

const V4_BLOCKED: IpRange[] = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata (169.254.169.254)
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
];

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

function v4Blocked(ip: string): boolean {
  const n = v4ToInt(ip);
  return V4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (v4ToInt(base) & mask);
  });
}

/** Expands an IPv6 address to 8 numbers (handles "::" and a trailing dotted IPv4). */
function v6Groups(ip: string): number[] | null {
  let addr = ip.toLowerCase();
  const zone = addr.indexOf("%");
  if (zone >= 0) addr = addr.slice(0, zone);
  let tail: number[] = [];
  const dotted = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    if (isIP(dotted[1]) !== 4) return null;
    const n = v4ToInt(dotted[1]);
    tail = [n >>> 16, n & 0xffff];
    addr = addr.slice(0, -dotted[1].length);
    if (addr.endsWith(":") && !addr.endsWith("::")) addr = addr.slice(0, -1);
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const parse = (s: string) => (s === "" ? [] : s.split(":").map((h) => parseInt(h, 16)));
  const head = parse(halves[0]);
  const rest = halves.length === 2 ? parse(halves[1]) : [];
  const fill = 8 - head.length - rest.length - tail.length;
  if (halves.length === 1 && fill !== 0) return null;
  if (fill < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill(0), ...rest, ...tail];
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

function v6Blocked(ip: string): boolean {
  const g = v6Groups(ip);
  if (!g) return true; // unparseable: refuse
  const embeddedV4 = () => `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return v4Blocked(embeddedV4()); // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return true; // deprecated ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4Blocked(embeddedV4()); // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // discard-only
  if (g[0] === 0x2002) return v4Blocked(`${g[1] >> 8}.${g[1] & 255}.${g[2] >> 8}.${g[2] & 255}`); // 6to4
  return false;
}

/** True for private, loopback, link-local, metadata, multicast and reserved addresses (and anything unparseable). */
export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip.replace(/^\[|\]$/g, ""));
  if (family === 4) return v4Blocked(ip);
  if (family === 6) return v6Blocked(ip.replace(/^\[|\]$/g, ""));
  return true;
}

export type UrlEnv = { NODE_ENV?: string };
export type UrlCheck = { ok: true; url: URL; allowLoopback: boolean } | { ok: false; error: string };

const PROD_PORTS = new Set(["", "443", "80", "8443"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Static checks on an endpoint URL (no DNS): https only (http://localhost outside production),
 * no credentials, allowed ports in production, and no private IP literal. DNS is checked by
 * resolveSafeAddresses() on save and again by the sender's lookup on every request.
 */
export function checkWebhookUrl(raw: string, env: UrlEnv = process.env): UrlCheck {
  const text = (raw ?? "").trim();
  if (!text) return { ok: false, error: "Enter the endpoint URL." };
  if (text.length > 2000) return { ok: false, error: "That URL is too long." };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: "That is not a valid URL. It should start with https://" };
  }
  const prod = env.NODE_ENV === "production";
  const host = url.hostname.toLowerCase();
  const local = !prod && LOCAL_HOSTS.has(host);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    return { ok: false, error: "Use an https:// URL." };
  }
  if (url.username || url.password) return { ok: false, error: "Remove the user name and password from the URL." };
  if (prod && !PROD_PORTS.has(url.port)) return { ok: false, error: "Use port 443, 80 or 8443." };
  if (local) return { ok: true, url, allowLoopback: true };
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "That address is on a private network. Use a public URL." };
  }
  const literal = host.replace(/^\[|\]$/g, "");
  if (isIP(literal) && isBlockedIp(literal)) return { ok: false, error: "That address is on a private network. Use a public URL." };
  return { ok: true, url, allowLoopback: false };
}

export type LookupAll = (host: string) => Promise<{ address: string; family: number }[]>;

/** Resolves the host and refuses it when ANY address is private (allowLoopback: dev localhost only). */
export async function resolveSafeAddresses(
  host: string,
  lookupAll: LookupAll,
  allowLoopback = false,
): Promise<{ ok: true; addresses: { address: string; family: number }[] } | { ok: false; error: string }> {
  const literal = host.replace(/^\[|\]$/g, "");
  let addresses: { address: string; family: number }[];
  if (isIP(literal)) {
    addresses = [{ address: literal, family: isIP(literal) }];
  } else {
    try {
      addresses = await lookupAll(literal);
    } catch {
      return { ok: false, error: "We couldn't find that host. Check the URL." };
    }
  }
  if (addresses.length === 0) return { ok: false, error: "We couldn't find that host. Check the URL." };
  if (!allowLoopback && addresses.some((a) => isBlockedIp(a.address))) {
    return { ok: false, error: "That address is on a private network. Use a public URL." };
  }
  return { ok: true, addresses };
}

/** Short, safe text for the deliveries list. */
export function cleanDeliveryError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "error");
  return msg.replace(/\s+/g, " ").slice(0, 300);
}
