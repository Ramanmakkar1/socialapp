
import { setAssetThumb } from "@/lib/mediaLibrary";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { MEDIA_NOT_CONFIGURED, ingestMedia } from "@/lib/mediaIngest";
import {
  THUMB_MAX_BYTES,
  isThumbKey,
  mediaFilePath,
  mediaSecret,
  saveMediaStream,
  signedMediaUrl,
  statMediaUpload,
  thumbKeyFor,
} from "@/lib/mediaStorage";
import { asOwnerUser, getWorkspaceContext } from "@/lib/workspace";

export const runtime = "nodejs";

const MULTIPART_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Upload one image or video. Two request shapes:
 * - raw body (preferred, streamed straight to disk): Content-Type image/jpeg|png or video/mp4|quicktime,
 *   Content-Length, optional X-File-Name (URI-encoded);
 * - multipart/form-data with a "file" field (older clients).
 * Optional headers: X-Networks (comma list of the selected networks) and X-Ig-Format (feed|story)
 * so the file is checked against every selected network's limits (src/lib/mediaLimits.ts).
 * X-Thumb-For: <key of an upload> stores a small JPEG poster for that upload instead (kept after
 * the upload itself is deleted on publish, so published posts still show a picture).
 * X-Media-Width / X-Media-Height: pixel size measured in the browser (stored on the library asset).
 * Every upload becomes a media-library asset of the WORKSPACE OWNER (src/lib/mediaLibrary.ts).
 */
export async function POST(request: Request) {
  // Same per-IP limit the proxy applied before uploads were taken out of its matcher (src/proxy.ts).
  const limited = rateLimit(`api:upload:${clientIp(request.headers)}`, 60, 60_000);
  if (!limited.ok) {
    const retry = Math.max(1, Math.ceil(limited.retryAfterMs / 1000));
    return Response.json({ error: "Too many requests. Please slow down and try again shortly." }, { status: 429, headers: { "Retry-After": String(retry) } });
  }
  const ctx = await getWorkspaceContext();
  if (!ctx) {
    return Response.json({ error: "Please sign in again." }, { status: 401 });
  }
  const user = asOwnerUser(ctx);

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  if (!mediaSecret()) {
    return Response.json(
      { error: MEDIA_NOT_CONFIGURED },
      { status: 500 },
    );
  }

  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const isRaw = contentType.startsWith("image/") || contentType.startsWith("video/");

  let type: string;
  let size: number;
  let name: string | undefined;
  let body: ReadableStream<Uint8Array> | null;
  if (isRaw) {
    type = contentType;
    size = Number(request.headers.get("content-length") ?? NaN);
    try {
      name = decodeURIComponent(request.headers.get("x-file-name") ?? "") || undefined;
    } catch {
      name = undefined;
    }
    body = request.body;
  } else {
    // formData() holds the whole body in memory; bigger files use the raw form, which streams to disk.
    const declared = Number(request.headers.get("content-length") ?? NaN);
    if (!Number.isFinite(declared)) return Response.json({ error: "Could not read the upload." }, { status: 411 });
    if (declared > MULTIPART_MAX_BYTES) return Response.json({ error: "This file is too large to upload this way." }, { status: 413 });
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return Response.json({ error: "Could not read the upload." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "Choose an image or video to upload." }, { status: 400 });
    }
    type = file.type;
    size = file.size;
    name = file.name;
    body = file.stream();
  }

  // Poster for an upload made a moment ago (generated in the browser, never transcoded here).
  const thumbFor = (request.headers.get("x-thumb-for") ?? "").trim().toLowerCase();
  if (thumbFor) {
    if (type !== "image/jpeg" || !body || !(size > 0) || size > THUMB_MAX_BYTES) {
      return Response.json({ error: "Poster must be a small JPEG." }, { status: 400 });
    }
    if (!mediaFilePath(thumbFor) || isThumbKey(thumbFor) || !thumbFor.startsWith(`${user.id.toLowerCase()}/`) || !(await statMediaUpload(thumbFor))) {
      return Response.json({ error: "Upload not found." }, { status: 404 });
    }
    try {
      const thumbKey = thumbKeyFor(thumbFor);
      await saveMediaStream(user.id, body, "jpg", THUMB_MAX_BYTES, thumbKey);
      await setAssetThumb(user.id, thumbFor, thumbKey).catch(() => undefined);
      return Response.json({ ok: true, thumbUrl: signedMediaUrl(thumbKey, baseUrl) });
    } catch {
      return Response.json({ error: "Could not save the poster." }, { status: 400 });
    }
  }

  // Validation, plan + network limits, disk guard, library quota and the save itself: src/lib/mediaIngest.ts
  // (shared with the REST API upload so both enforce the same rules).
  const px = (h: string) => {
    const n = Number(request.headers.get(h));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const result = await ingestMedia({
    ownerId: user.id,
    uploadedBy: ctx.user.id,
    type,
    size,
    name,
    body,
    baseUrl,
    platforms: (request.headers.get("x-networks") ?? "").split(",").map((p) => p.trim().toLowerCase()).filter(Boolean),
    igFormat: request.headers.get("x-ig-format") === "story" ? "story" : "feed",
    width: px("x-media-width"),
    height: px("x-media-height"),
  });
  if (!result.ok) {
    return Response.json(
      { error: result.error, ...(result.errors ? { errors: result.errors } : {}) },
      { status: result.status, ...(result.retryAfterSec ? { headers: { "Retry-After": String(result.retryAfterSec) } } : {}) },
    );
  }
  return Response.json({
    ok: true,
    url: result.url,
    key: result.key,
    kind: result.kind,
    name: result.name,
    durationSec: result.durationSec,
    assetId: result.asset?.id ?? null,
  });
}
