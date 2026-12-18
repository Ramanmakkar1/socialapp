// Server only: the Meta "Deauthorize" and "Data Deletion Request" callbacks, shared by the Instagram / Facebook
// app routes (src/app/api/instagram/*) and the Threads app routes (src/app/api/threads/*).
import { disconnectAccounts, findAccountIdsByMetaUser, handleDataDeletionRequest, META_PLATFORMS, type MetaPlatform } from "@/lib/accountData";
import { BRAND } from "@/lib/brand";
import { isDbConfigured } from "@/lib/db";
import { metaConfig } from "@/lib/meta";
import { parseSignedRequestAny, readSignedRequest } from "@/lib/signedRequest";

export type MetaCallbackApp = {
  /** Stored on data_deletion_requests.platform and used in log lines. */
  platform: MetaPlatform;
  /** App secrets the signed_request may be signed with. */
  secrets: () => string[];
  /** social_accounts.platform values matched by the signed_request user id. */
  platforms: readonly string[];
};

/** Instagram Login app + Meta app (Facebook Login for Business): every Meta platform the user connected. */
export const META_APP: MetaCallbackApp = {
  platform: "instagram",
  secrets: () => metaConfig().appSecrets,
  platforms: META_PLATFORMS,
};

/** The Threads app has its own secret and its own (Threads-scoped) user ids. */
export const THREADS_APP: MetaCallbackApp = {
  platform: "threads",
  secrets: () => [process.env.THREADS_APP_SECRET ?? ""].filter((s) => s !== ""),
  platforms: ["threads"],
};

export async function deauthorizeCallback(request: Request, app: MetaCallbackApp): Promise<Response> {
  const payload = parseSignedRequestAny(await readSignedRequest(request), app.secrets());
  if (!payload) return Response.json({ error: "invalid signed_request" }, { status: 400 });
  if (!isDbConfigured()) return Response.json({ error: "not configured" }, { status: 503 });
  try {
    const ids = await findAccountIdsByMetaUser(payload.user_id, app.platforms);
    const disconnected = await disconnectAccounts(ids);
    return Response.json({ success: true, disconnected });
  } catch (err) {
    console.error(`${app.platform} deauthorize failed`, err instanceof Error ? err.message : "unknown error");
    return Response.json({ error: "server error" }, { status: 500 });
  }
}

export async function dataDeletionCallback(request: Request, app: MetaCallbackApp): Promise<Response> {
  const payload = parseSignedRequestAny(await readSignedRequest(request), app.secrets());
  if (!payload) return Response.json({ error: "invalid signed_request" }, { status: 400 });
  if (!isDbConfigured()) return Response.json({ error: "not configured" }, { status: 503 });
  let code: string;
  try {
    ({ code } = await handleDataDeletionRequest(payload.user_id, app.platform, app.platforms));
  } catch (err) {
    // The request could not even be recorded: Meta retries the callback.
    console.error(`${app.platform} data deletion could not be recorded`, err instanceof Error ? err.message : "unknown error");
    return Response.json({ error: "server error" }, { status: 500 });
  }
  return Response.json({
    url: `${BRAND.url}/data-deletion/status?code=${encodeURIComponent(code)}`,
    confirmation_code: code,
  });
}
