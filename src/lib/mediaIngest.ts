// Server only: the one place an image or video becomes a stored upload + media-library asset.
// The composer's upload route (src/app/api/media/upload), the REST API upload
// (src/app/api/v1/media) and the REST "import from URL" all call ingestMedia, so plan per-file
// limits, per-network checks, the disk guard and the library quota are identical everywhere.
import { libraryUsage, recordAsset, type MediaAsset } from "@/lib/mediaLibrary";
import { PLAN_MEDIA_LIMITS, checkMediaForTargets, formatBytes, libraryQuotaMessage } from "@/lib/mediaLimits";
import { probeVideoDurationSec } from "@/lib/mediaProbe";
import {
  DISK_FULL_MESSAGE,
  MediaTooLargeError,
  deleteMediaKeys,
  diskDecision,
  mediaDiskSpace,
  mediaFilePath,
  mediaSecret,
  minFreeBytes,
  saveMediaStream,
  signedMediaUrl,
  statMediaUpload,
} from "@/lib/mediaStorage";
import { validateMediaFile, type MediaKind } from "@/lib/mediaUpload";
import { BlockedHostError, safeFetch } from "@/lib/netGuard";
import { planForUser } from "@/lib/planLimits";

export type IngestInput = {
  /** The workspace owner: the file lands in their folder and library. */
  ownerId: string;
  /** The real person (or the key owner for API uploads) who uploaded it. */
  uploadedBy: string;
  /** MIME type: image/jpeg, image/png, video/mp4 or video/quicktime. */
  type: string;
  /**
   * Declared size in bytes. null = unknown (a remote server that sent no Content-Length): the
   * declared-size checks are skipped and the stream cap (plan per-file limit and what is left of the
   * library quota) enforces the same limits while the bytes arrive.
   */
  size: number | null;
  name?: string;
  body: ReadableStream<Uint8Array> | null;
  /** Origin for the signed media link. */
  baseUrl: string;
  /** Selected networks, so the file is checked against each one's limits. */
  platforms?: string[];
  igFormat?: "feed" | "story";
  width?: number | null;
  height?: number | null;
};

export type IngestResult =
  | { ok: true; url: string; key: string; kind: MediaKind; name: string; durationSec: number | null; asset: MediaAsset | null }
  | { ok: false; status: number; error: string; errors?: string[]; retryAfterSec?: number; /** The link (or a redirect) was refused by the SSRF guard. */ blocked?: boolean };

export const BLOCKED_LINK_MESSAGE = "That link points to an address Poskoo can't download from. Use a public https link.";

export const MEDIA_NOT_CONFIGURED = "Media storage is not configured. Add MEDIA_URL_SECRET on the server.";

export async function ingestMedia(input: IngestInput): Promise<IngestResult> {
  if (!mediaSecret()) return { ok: false, status: 500, error: MEDIA_NOT_CONFIGURED };
  const { ownerId, type, name, body, baseUrl } = input;
  const known = input.size !== null;
  const size = input.size ?? 0;

  const plan = await planForUser(ownerId);
  // Unknown size: only the type is validated here (size 1 passes "not empty"); the stream cap below does the rest.
  const validation = validateMediaFile({ type, size: known ? size : 1, name }, plan);
  if (!validation.ok || !body) {
    return { ok: false, status: 400, error: validation.ok ? "Choose an image or video to upload." : validation.error };
  }
  const platforms = (input.platforms ?? []).slice(0, 12);
  const igFormat = input.igFormat === "story" ? "story" : "feed";
  if (known) {
    const precheck = checkMediaForTargets({ kind: validation.kind, type, size }, { plan, platforms, igFormat });
    if (precheck.errors.length > 0) return { ok: false, status: 400, error: precheck.errors[0], errors: precheck.errors };
  }

  // Disk safety: keep MEDIA_MIN_FREE_GB free on the media disk.
  const disk = await mediaDiskSpace();
  if (disk) {
    const decision = diskDecision(disk.freeBytes, size, minFreeBytes());
    if (decision === "refuse") {
      console.error(`media upload refused: only ${formatBytes(disk.freeBytes)} free on the media disk`);
      return { ok: false, status: 503, error: DISK_FULL_MESSAGE, retryAfterSec: 3600 };
    }
    if (decision === "warn") console.warn(`media disk is getting full: ${formatBytes(disk.freeBytes)} free`);
  }

  // Quota: the plan's media library (live library files + older uploads still waiting to be posted).
  const quota = PLAN_MEDIA_LIMITS[plan].libraryBytes;
  const used = await libraryUsage(ownerId).catch(() => 0);
  if (used + Math.max(size, 1) > quota) return { ok: false, status: 413, error: libraryQuotaMessage(used, plan) };
  const kindMax = validation.kind === "image" ? PLAN_MEDIA_LIMITS[plan].imageBytes : PLAN_MEDIA_LIMITS[plan].videoBytes;
  const maxBytes = Math.min(kindMax, quota - used);

  try {
    const { key, size: written } = await saveMediaStream(ownerId, body, validation.ext, maxBytes);
    const saved = await statMediaUpload(key);
    const bytes = saved?.size ?? (known ? size : written);
    // The sender declared a size and fewer bytes arrived (dropped connection, or a layer in front
    // cut the body short): never keep a truncated file.
    if (known && bytes < size) {
      await deleteMediaKeys([key]);
      return { ok: false, status: 400, error: "The upload was cut off before it finished. Please try again." };
    }
    let durationSec: number | null = null;
    if (validation.kind === "video") {
      const file = mediaFilePath(key);
      durationSec = file ? await probeVideoDurationSec(file) : null;
    }
    if (validation.kind === "video" || !known) {
      const after = checkMediaForTargets({ kind: validation.kind, type, size: known ? size : bytes, durationSec }, { plan, platforms, igFormat });
      if (after.errors.length > 0) {
        await deleteMediaKeys([key]);
        return { ok: false, status: 400, error: after.errors[0], errors: after.errors };
      }
    }
    const url = signedMediaUrl(key, baseUrl);
    if (!url) return { ok: false, status: 500, error: "Could not create a media link." };
    const asset = await recordAsset({
      ownerId,
      key,
      name: name ?? "",
      mime: type,
      kind: validation.kind,
      bytes,
      width: input.width ?? null,
      height: input.height ?? null,
      durationSec,
      uploadedBy: input.uploadedBy,
    }).catch((err) => {
      console.error("media library record failed", err instanceof Error ? err.message : err);
      return null;
    });
    return { ok: true, url, key, kind: validation.kind, name: name ?? "", durationSec, asset };
  } catch (err) {
    if (err instanceof MediaTooLargeError) {
      return {
        ok: false,
        status: 413,
        error: `This file is bigger than ${formatBytes(maxBytes)}, the most that fits your plan and storage right now.`,
      };
    }
    console.error("media upload failed", err instanceof Error ? err.message : err);
    return { ok: false, status: 500, error: "Could not save the upload. Please try again." };
  }
}

// ---- Import from a URL ----------------------------------------------------------------------------

const EXT_MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", mp4: "video/mp4", mov: "video/quicktime" };
const SUPPORTED_MIME = new Set(Object.values(EXT_MIME));
const IMPORT_MAX_REDIRECTS = 3;
const IMPORT_TIMEOUT_MS = 120_000;

export type ImportOptions = {
  ownerId: string;
  uploadedBy: string;
  baseUrl: string;
  name?: string;
  /** Tests inject a fetch built with createSafeFetch; production always uses safeFetch. */
  fetchImpl?: typeof fetch;
};

function httpsUrl(raw: string): URL | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/**
 * Downloads a public https image or video into the owner's library. SSRF-safe: every hop goes
 * through safeFetch (src/lib/netGuard.ts: the host is resolved, internal addresses are refused and
 * the connection is pinned to the checked address), redirects are followed by hand and must stay
 * on https, and the body is streamed to disk under the same caps as an upload (ingestMedia).
 */
export async function importMediaFromUrl(rawUrl: string, opts: ImportOptions): Promise<IngestResult> {
  const fetchImpl = opts.fetchImpl ?? safeFetch;
  let url = httpsUrl(rawUrl);
  if (!url) return { ok: false, status: 400, error: "url must be a public https link (no username or password in it)." };
  const signal = AbortSignal.timeout(IMPORT_TIMEOUT_MS);
  let res: Response;
  try {
    for (let hop = 0; ; hop++) {
      res = await fetchImpl(url, {
        redirect: "manual",
        signal,
        headers: { accept: "image/jpeg, image/png, video/mp4, video/quicktime", "user-agent": "Poskoo-Media-Import/1.0" },
      });
      const location = res.headers.get("location");
      if (res.status < 300 || res.status >= 400 || !location) break;
      await res.body?.cancel().catch(() => undefined);
      if (hop >= IMPORT_MAX_REDIRECTS) return { ok: false, status: 422, error: "That link redirects too many times." };
      const next = httpsUrl(new URL(location, url).href);
      if (!next) return { ok: false, status: 400, error: "That link redirects to an address that is not a public https link.", blocked: true };
      url = next;
    }
  } catch (err) {
    if (err instanceof BlockedHostError) return { ok: false, status: 400, error: BLOCKED_LINK_MESSAGE, blocked: true };
    return { ok: false, status: 422, error: "Could not download that link. Check that it is public and try again." };
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => undefined);
    return { ok: false, status: 422, error: `Could not download that link (the server answered ${res.status}).` };
  }
  const ext = /\.([a-z0-9]{2,5})$/i.exec(url.pathname)?.[1]?.toLowerCase() ?? "";
  let type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  // Storage buckets often answer application/octet-stream: fall back to the link's file extension.
  if (!SUPPORTED_MIME.has(type) && (type === "" || type === "application/octet-stream" || type === "binary/octet-stream")) {
    type = EXT_MIME[ext] ?? type;
  }
  const declared = Number(res.headers.get("content-length") ?? NaN);
  let name = opts.name?.trim();
  if (!name) {
    try {
      name = decodeURIComponent(url.pathname.split("/").pop() ?? "");
    } catch {
      name = "";
    }
  }
  const result = await ingestMedia({
    ownerId: opts.ownerId,
    uploadedBy: opts.uploadedBy,
    type,
    size: Number.isInteger(declared) && declared > 0 ? declared : null,
    name: name.slice(0, 255),
    body: res.body,
    baseUrl: opts.baseUrl,
  });
  if (!result.ok) await res.body.cancel().catch(() => undefined);
  return result;
}
