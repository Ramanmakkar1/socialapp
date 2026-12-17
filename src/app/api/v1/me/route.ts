// GET /api/v1/me: who the API key belongs to and what it may do.
import { jsonResponse, preflight, withApi } from "@/lib/restApi";
import { getMe } from "@/lib/restApiOps";

export const GET = withApi(async (_req, api) => jsonResponse(await getMe(api)));
export const OPTIONS = preflight("GET");
