// GET /api/v1/openapi.json: the OpenAPI 3.1 description of the REST API (public, no key needed).
import { REST_API_SPEC } from "@/lib/restApiSpec";
import { preflight } from "@/lib/restApi";

export function GET() {
  return Response.json(REST_API_SPEC, { headers: { "Cache-Control": "public, max-age=300" } });
}
export const OPTIONS = preflight("GET");
