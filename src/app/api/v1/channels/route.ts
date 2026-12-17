// GET /api/v1/channels: the key owner's connected accounts.
import { jsonResponse, preflight, withApi } from "@/lib/restApi";
import { listChannels } from "@/lib/restApiOps";

export const GET = withApi(async (_req, api) => jsonResponse({ data: await listChannels(api.userId) }));
export const OPTIONS = preflight("GET");
