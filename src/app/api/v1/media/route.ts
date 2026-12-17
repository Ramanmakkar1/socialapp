// GET /api/v1/media: list the media library. POST /api/v1/media: upload one image or video.
// The upload goes through ingestMedia (src/lib/mediaIngest.ts), the same code as the composer's
// upload route: plan per-file limits, per-network checks, the disk guard and the library quota.
import { BRAND } from "@/lib/brand";
import { ingestMedia } from "@/lib/mediaIngest";
import { MB } from "@/lib/mediaLimits";
import { ApiError, invalid, jsonResponse, parsePage, preflight, withApi } from "@/lib/restApi";
import { ingestFailure, listMedia, mediaAssetOut } from "@/lib/restApiOps";

export const runtime = "nodejs";

export const GET = withApi(async (req, api) => {
  const params = new URL(req.url).searchParams;
  return jsonResponse(await listMedia(api.userId, params, parsePage(params)));
});

// request.formData() buffers the whole body in memory, so multipart uploads are capped well below the
// largest video a plan allows. Bigger files use the raw-body form, which streams straight to disk.
const MULTIPART_MAX_BYTES = 100 * MB;

/**
 * Two request shapes, as in the app:
 * - raw body (preferred, streamed to disk): Content-Type image/jpeg|png or video/mp4|quicktime,
 *   Content-Length, optional X-File-Name (URI-encoded);
 * - multipart/form-data with a "file" field.
 */
export const POST = withApi(async (req, api) => {
  const contentType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const declared = Number(req.headers.get("content-length") ?? NaN);
  let type: string;
  let size: number;
  let name: string | undefined;
  let body: ReadableStream<Uint8Array> | null;
  if (contentType.startsWith("image/") || contentType.startsWith("video/")) {
    if (!Number.isFinite(declared)) throw new ApiError(411, "length_required", "Send a Content-Length header with the upload.");
    type = contentType;
    size = declared;
    try {
      name = decodeURIComponent(req.headers.get("x-file-name") ?? "") || undefined;
    } catch {
      name = undefined;
    }
    body = req.body;
  } else if (contentType === "multipart/form-data") {
    if (!Number.isFinite(declared)) throw new ApiError(411, "length_required", "Send a Content-Length header with the upload.");
    if (declared > MULTIPART_MAX_BYTES) throw new ApiError(413, "payload_too_large", "Multipart uploads can be up to 100 MB. Send a larger file as the raw request body instead.");
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw invalid("Could not read the upload.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw invalid('Send the file in a multipart field named "file".');
    type = file.type;
    size = file.size;
    name = file.name;
    body = file.stream();
  } else {
    throw new ApiError(415, "unsupported_media_type", "Send the file as the raw body (Content-Type image/jpeg, image/png, video/mp4 or video/quicktime) or as multipart/form-data with a \"file\" field.");
  }
  const result = await ingestMedia({ ownerId: api.userId, uploadedBy: api.userId, type, size, name, body, baseUrl: BRAND.url });
  if (!result.ok) throw ingestFailure(result);
  return jsonResponse(result.asset ? mediaAssetOut(result.asset) : { id: null, name: result.name, kind: result.kind, url: result.url, durationSec: result.durationSec }, 201);
});

export const OPTIONS = preflight("GET, POST");
