// GET /api/v1/contacts: contacts captured by Auto-DMs (as MCP list_contacts), paginated.
import { jsonResponse, parsePage, preflight, withApi } from "@/lib/restApi";
import { listContacts } from "@/lib/restApiOps";

export const GET = withApi(async (req, api) => {
  const params = new URL(req.url).searchParams;
  return jsonResponse(await listContacts(api.userId, params, parsePage(params)));
});
export const OPTIONS = preflight("GET");
