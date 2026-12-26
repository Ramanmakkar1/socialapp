// Server only: small HTTP helpers shared by the token networks (src/lib/networks/tokenNetworks.ts).
import { downloadMedia, obj, readBody, redact, str, type Fetch, type MediaItem } from "@/lib/networks/common";

/**
 * A user-typed server address -> "https://host[/path]" (no trailing slash), or null. Only public
 * https host names: no IP literals, ports, localhost or .local / .internal names (same rule as
 * Mastodon's normalizeInstance), so a connect form can't point the server at its own network.
 */
export function normalizeBaseUrl(input: string): string | null {
  let raw = input.trim();
  if (raw === "") return null;
  if (!raw.includes("://")) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
    const path = u.pathname.replace(/\/+$/, "");
    return `https://${host}${path}`;
  } catch {
    return null;
  }
}

/** Host name of a base URL ("https://a.b/c" -> "a.b"). */
export function hostOf(base: string): string {
  try {
    return new URL(base).hostname;
  } catch {
    return base;
  }
}

export type CallResult = { ok: true; status: number; json: Record<string, unknown>; body: unknown } | { ok: false; status: number; error: string; body: unknown };

/** The most useful error text in a JSON error body. */
export function errorText(body: unknown, status: number): string {
  if (typeof body === "string") return body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || `HTTP ${status}`;
  const o = obj(body);
  const nested = obj(o.error);
  const errors = Array.isArray(o.errors) ? o.errors : [];
  const first = errors.length > 0 ? (typeof errors[0] === "string" ? errors[0] : str(obj(errors[0]).message) || str(obj(errors[0]).detail) || str(obj(errors[0]).title)) : "";
  return (
    str(nested.message) ||
    str(o.error) ||
    str(o.message) ||
    str(o.description) ||
    str(o.detail) ||
    str(o.errcode) ||
    first ||
    `HTTP ${status}`
  );
}

/** fetch with a timeout; never throws. JSON body when there is one. */
export async function call(url: string, init: RequestInit, fetchImpl: Fetch = fetch, timeoutMs = 60_000): Promise<CallResult> {
  let res: Response;
  try {
    res = await fetchImpl(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs), ...init });
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err), body: null };
  }
  const body = await readBody(res);
  if (!res.ok) return { ok: false, status: res.status, error: errorText(body, res.status), body };
  return { ok: true, status: res.status, json: obj(body), body };
}

/** "<label> <what> failed: <error>" with every secret redacted; 401/403 = the token is dead. */
export function failed(label: string, what: string, r: { status: number; error: string }, ...secrets: string[]) {
  return {
    ok: false as const,
    error: redact(`${label} ${what} failed: ${r.error}`, ...secrets),
    tokenDead: r.status === 401 || r.status === 403,
    /** HTTP status (0 = no response: timeout / dropped connection), for src/lib/publishErrors.ts. */
    status: r.status,
  };
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export type Downloaded = { bytes: Buffer; contentType: string; filename: string; kind: MediaItem["type"] };

/** Download every media item (in order) for a multipart upload. */
export async function downloadAll(
  media: MediaItem[],
  fetchImpl: Fetch,
  maxBytes: number,
): Promise<{ ok: true; files: Downloaded[] } | { ok: false; error: string }> {
  const files: Downloaded[] = [];
  for (const [i, m] of media.entries()) {
    const d = await downloadMedia(m.url, fetchImpl, maxBytes);
    if (!d.ok) return d;
    const fallback = m.type === "video" ? "video/mp4" : "image/jpeg";
    const contentType = d.contentType.startsWith(`${m.type}/`) ? d.contentType : fallback;
    files.push({ bytes: d.bytes, contentType, filename: `poskoo-${i + 1}.${EXT[contentType] ?? (m.type === "video" ? "mp4" : "jpg")}`, kind: m.type });
  }
  return { ok: true, files };
}

export function blobOf(file: Downloaded): Blob {
  return new Blob([new Uint8Array(file.bytes)], { type: file.contentType });
}

/** Plain text -> minimal HTML paragraphs (escaped), for blogs that take HTML. */
export function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const link = (s: string) => s.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}">${u}</a>`);
  return text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p>${link(esc(p)).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

/**
 * Thrown by the per-post insights readers when the network answered with an error. `status` lets
 * the insights dispatcher (src/lib/networkInsights.ts) back off on 429 / 5xx / 0 (no response).
 */
export class InsightsHttpError extends Error {
  readonly status: number;
  constructor(label: string, status: number, detail = "") {
    super(`${label} stats request failed (${status === 0 ? "no response" : `HTTP ${status}`})${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    this.status = status;
  }
}

/** GET JSON for an insights reader: null on 404 (post deleted), InsightsHttpError on other failures. */
export async function insightsGet(label: string, url: string, headers: Record<string, string>, fetchImpl: Fetch, ...secrets: string[]): Promise<Record<string, unknown> | null> {
  const r = await call(url, { method: "GET", headers }, fetchImpl, 20_000);
  if (r.ok) return r.json;
  if (r.status === 404) return null;
  throw new InsightsHttpError(label, r.status, redact(r.error, ...secrets));
}

/** Non-negative finite number from a JSON value (numbers or numeric strings), else undefined. */
export function count(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Drop undefined metrics; null when nothing is known. */
export function metrics(m: Record<string, number | undefined>): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(m)) if (v !== undefined) out[k] = v;
  return Object.keys(out).length > 0 ? out : null;
}
