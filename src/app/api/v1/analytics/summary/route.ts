// GET /api/v1/analytics/summary: what MCP get_analytics_summary returns.
import { jsonResponse, preflight, withApi } from "@/lib/restApi";
import { getAnalyticsSummary } from "@/lib/restApiOps";

export const GET = withApi(async (req, api) => jsonResponse(await getAnalyticsSummary(api.userId, new URL(req.url).searchParams)));
export const OPTIONS = preflight("GET");
