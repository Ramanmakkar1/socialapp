import { NextResponse } from "next/server";

import { BRAND } from "@/lib/brand";
import { query } from "@/lib/db";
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
    // A row owned by a different user is not taken over.
    const existing = await query<{ user_id: string }>(
      "select user_id from socialapp.social_accounts where platform='threads' and external_id=$1",
      [externalId]
    );
    if (existing[0] && existing[0].user_id !== user.id) return back("error");
    // Plan limit: a NEW account over the limit is refused; reconnecting an existing one works.
    if (await accountLimitError(user.id, { kind: "social", platform: "threads", externalId })) return back("limit");
    const saved = await saveThreadsAccount(user.id, {
      externalId,
      username: profile.username || null,
      accessToken: long.access_token,
      expiresIn: long.expires_in,
      scopes: THREADS_SCOPES,
    });
    // Another user connected the same account after the check above: nothing was saved.
    if (!saved) return back("error");
    return back("connected");
  } catch {
    return back("error");
  }
}
