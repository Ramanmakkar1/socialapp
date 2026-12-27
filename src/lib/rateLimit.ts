// Small in-memory fixed-window rate limiter for public forms (login, sign-up).
// Per server process: the app runs as one container; good enough to stop brute force.

import { isIP } from "node:net";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 10_000;

export type RateLimitResult = { ok: true } | { ok: false; retryAfterMs: number };

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_KEYS) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
      if (buckets.size >= MAX_KEYS) buckets.delete(buckets.keys().next().value as string);
    }
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > limit) return { ok: false, retryAfterMs: bucket.resetAt - now };
  return { ok: true };
}

/** Client IP from proxy headers (Cloudflare / reverse proxy), or "unknown". */
export function clientIp(headers: { get(name: string): string | null }): string {
  const cf = headers.get("cf-connecting-ip");
  if (cf) return ipKey(cf);
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return ipKey(fwd.split(",")[0]);
  return ipKey(headers.get("x-real-ip") ?? "unknown");
}

/** One IPv6 customer gets a whole /64 (or more), so those addresses share one key. IPv4 stays as is. */
function ipKey(raw: string): string {
  const ip = raw.trim().slice(0, 64).toLowerCase();
  if (isIP(ip) !== 6 || ip.includes(".")) return ip;
  const [head, tail = ""] = ip.replace(/%.*$/, "").split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail.split(":").filter(Boolean);
  const groups = ip.includes("::") ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function tooManyMessage(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  return `Too many attempts. Please wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`;
}

/** Test helper. */
export function resetRateLimits(): void {
  buckets.clear();
}
