// GET / PATCH / DELETE /api/v1/posts/{id}.
import { jsonResponse, preflight, readJsonBody, withApi } from "@/lib/restApi";
import { deletePost, getPost, updatePost } from "@/lib/restApiOps";

type Params = { id: string };

export const GET = withApi<Params>(async (_req, api, { id }) => jsonResponse(await getPost(api.userId, id)));

export const PATCH = withApi<Params>(async (req, api, { id }) => jsonResponse(await updatePost(api, id, await readJsonBody(req))));

export const DELETE = withApi<Params>(async (_req, api, { id }) => jsonResponse(await deletePost(api, id)));

export const OPTIONS = preflight("GET, PATCH, DELETE");
