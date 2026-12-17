// GET /api/v1/channels/{id}/next-slot: next posting-schedule slot for that channel's network.
import { jsonResponse, preflight, withApi } from "@/lib/restApi";
import { channelNextSlot } from "@/lib/restApiOps";

export const GET = withApi<{ id: string }>(async (req, api, { id }) =>
  jsonResponse(await channelNextSlot(api.userId, id, new URL(req.url).searchParams.get("network"))),
);
export const OPTIONS = preflight("GET");
