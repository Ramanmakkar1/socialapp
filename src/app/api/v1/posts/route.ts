// GET /api/v1/posts: list posts. POST /api/v1/posts: create a draft, scheduled, queued or publish-now post.
import { idempotencyKey, idempotent, jsonResponse, parsePage, preflight, readJsonBody, withApi } from "@/lib/restApi";
import { createPost, listPosts } from "@/lib/restApiOps";

export const GET = withApi(async (req, api) => {
  const params = new URL(req.url).searchParams;
  return jsonResponse(await listPosts(api.userId, params, parsePage(params)));
});

export const POST = withApi(async (req, api) => {
  const key = idempotencyKey(req);
  const body = await readJsonBody(req);
  const reply = await idempotent(api, key, body, () => createPost(api, body));
  return jsonResponse(reply.body, reply.status, reply.replayed ? { "Idempotent-Replayed": "true" } : {});
});

export const OPTIONS = preflight("GET, POST");
