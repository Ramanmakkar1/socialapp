// POST /api/v1/media/from-url: import a public https image or video into the media library.
// SSRF-safe download (src/lib/netGuard.ts) and the same size / type / quota checks as an upload:
// see importMediaFromUrl in src/lib/mediaIngest.ts.
import { BRAND } from "@/lib/brand";
import { importMediaFromUrl } from "@/lib/mediaIngest";
import { invalid, jsonResponse, preflight, readJsonBody, withApi } from "@/lib/restApi";
import { ingestFailure, mediaAssetOut } from "@/lib/restApiOps";

export const runtime = "nodejs";

export const POST = withApi(async (req, api) => {
  const body = await readJsonBody(req, 16 * 1024);
  if (typeof body.url !== "string" || body.url.trim() === "") throw invalid("url is required: a public https link to a .jpg, .png, .mp4 or .mov file.");
  if (body.name !== undefined && body.name !== null && typeof body.name !== "string") throw invalid("name must be text.");
  const result = await importMediaFromUrl(body.url, {
    ownerId: api.userId,
    uploadedBy: api.userId,
    baseUrl: BRAND.url,
    ...(typeof body.name === "string" ? { name: body.name } : {}),
  });
  if (!result.ok) throw ingestFailure(result);
  return jsonResponse(result.asset ? mediaAssetOut(result.asset) : { id: null, name: result.name, kind: result.kind, url: result.url, durationSec: result.durationSec }, 201);
});

export const OPTIONS = preflight("POST");
