import { NextResponse } from "next/server";

import { BRAND } from "@/lib/brand";
import { isTakenByOther, takeMovePermission, takenByHint } from "@/lib/accountMove";
import { oauthRouteDeps } from "@/lib/networks/routes";
import { accountLimitError } from "@/lib/planLimits";
import { saveThreadsAccount } from "@/lib/threadsAccounts";
import { THREADS_SCOPES, exchangeThreadsCode, fetchThreadsProfile, threadsLongLivedToken } from "@/lib/threadsAuth";

type BackResult = "connected" | "error" | "state_error" | "declined" | "limit";

function back(result: BackResult) {
  // Success opens the Connect dialog's "connected" step (ConnectChannelDialog); problems keep the Settings banners.
  if (result === "connected") return NextResponse.redirect(new URL("/app/publish?connected=threads", BRAND.url));
  return NextResponse.redirect(new URL(`/app/settings?threads=${result}`, BRAND.url));
}

/** In use by another Poskoo account: the Connect dialog says which one and offers "Connect it here". */
async function taken(externalId: string) {
  const hint = await takenByHint("threads", externalId);
  return NextResponse.redirect(new URL(`/app/publish?net=threads&connect_error=taken${hint ? `&by=${encodeURIComponent(hint)}` : ""}`, BRAND.url));
}

export async function GET(request: Request) {
  // Outside the try so the /login redirect is not swallowed.
  const deps = oauthRouteDeps();
  const user = await deps.user();
  try {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const error = url.searchParams.get("error");
    const store = await deps.cookieJar();
    const expected = store.get("threads_oauth_state")?.value;
    store.delete({ name: "threads_oauth_state", path: "/api/threads" });
    if (error) return back("declined");
    if (!code || !state || !expected || state !== expected) return back("state_error");
    const short = await exchangeThreadsCode(code);
    const long = await threadsLongLivedToken(short.access_token);
    const profile = await fetchThreadsProfile(long.access_token);
    const externalId = profile.user_id || short.user_id;
    if (!externalId) return back("error");
    // In use elsewhere: only moved after "Connect it here".
    const move = await takeMovePermission(user.id, "threads");
    if (await isTakenByOther(user.id, "threads", externalId, move)) return taken(externalId);
    // Plan limit: a NEW account over the limit is refused; reconnecting an existing one works.
    if (await accountLimitError(user.id, { kind: "social", platform: "threads", externalId })) return back("limit");
    const saved = await saveThreadsAccount(user.id, {
      externalId,
      username: profile.username || null,
      accessToken: long.access_token,
      expiresIn: long.expires_in,
      scopes: THREADS_SCOPES,
    }, move);
    // Another user connected the same account after the check above: nothing was saved.
    if (!saved) return taken(externalId);
    return back("connected");
  } catch {
    return back("error");
  }
}
