import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { takeMovePermission, takenByHint } from "@/lib/accountMove";
import { BRAND } from "@/lib/brand";
import { IG_SCOPES, exchangeCode, fetchProfile, longLivedToken } from "@/lib/instagram";
import {
  PICK_COOKIE,
  PICK_MAX_AGE_S,
  encodePick,
  instagramTakenPath,
  isInstagramTakenByOther,
  saveFacebookLoginAccount,
  saveInstagramLoginAccount,
} from "@/lib/metaAccounts";
import { MetaApiError, discoverMetaAccounts, isMetaLoginConfigured, verifyState } from "@/lib/metaLogin";
import { accountLimitError } from "@/lib/planLimits";
import { requireWorkspaceUser } from "@/lib/workspace";

type BackResult =
  | "connected"
  | "connected_no_webhooks"
  | "error"
  | "state_error"
  | "expired_code"
  | "declined"
  | "missing_permissions"
  | "no_pages"
  | "no_ig_business"
  | "limit";

function back(result: BackResult) {
  // Success opens the Connect dialog's "connected" step (ConnectChannelDialog); problems keep the Settings banners.
  if (result === "connected") return NextResponse.redirect(new URL("/app/publish?connected=instagram", BRAND.url));
  return NextResponse.redirect(new URL(`/app/settings?ig=${result}`, BRAND.url));
}

/** In use by another Poskoo account: the Connect dialog says which one and offers "Connect it here". */
async function taken(igUserId: string, via: "instagram" | "facebook") {
  return NextResponse.redirect(new URL(instagramTakenPath(await takenByHint("instagram", igUserId), via), BRAND.url));
}

export async function GET(request: Request) {
  // Outside the try so the /login redirect is not swallowed.
  const user = await requireWorkspaceUser("admin");
  // The Connect dialog's "Continue with Instagram" sets ig_flow=instagram (Instagram Login) even
  // when Facebook Login for Business is configured too.
  const flowStore = await cookies();
  const instagramFlow = flowStore.get("ig_flow")?.value === "instagram";
  if (instagramFlow) flowStore.delete({ name: "ig_flow", path: "/api/instagram" });
  if (isMetaLoginConfigured() && !instagramFlow) {
    try {
      const url = new URL(request.url);
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const error = url.searchParams.get("error");
      const errorReason = url.searchParams.get("error_reason");
      const store = await cookies();
      const cookieNonce = store.get("ig_oauth_state")?.value;
      store.delete({ name: "ig_oauth_state", path: "/api/instagram" });
      if (errorReason === "user_denied" || error === "access_denied") return back("declined");
      if (!code) return back("error");
      if (!state || !cookieNonce || !verifyState(state, cookieNonce)) return back("state_error");
      const found = await discoverMetaAccounts(code);
      if (!found.ok) return back(found.reason);
      if (found.pages.length === 1) {
        // In use elsewhere: only moved after "Connect it here" (the other owner keeps their rules, contacts and posts).
        const igUserId = found.pages[0].igUserId;
        const move = await takeMovePermission(user.id, "instagram");
        if (await isInstagramTakenByOther(user.id, igUserId, move)) return taken(igUserId, "facebook");
        // Plan limit: a NEW account over the limit is refused; reconnecting an existing one works.
        if (await accountLimitError(user.id, { kind: "social", platform: "instagram", externalId: igUserId })) return back("limit");
        const saved = await saveFacebookLoginAccount(user.id, found.pages[0], found.scopes, found.metaUserId, move);
        if (saved.taken) return taken(igUserId, "facebook");
        return back(saved.subscribed ? "connected" : "connected_no_webhooks");
      }
      // More than one Instagram account: let the user choose. Only the encrypted user token is kept
      // (15 min, httpOnly); the chooser reads the Page list again with it.
      const res = NextResponse.redirect(new URL("/app/settings/instagram", BRAND.url));
      res.cookies.set(PICK_COOKIE, encodePick(user.id, found.userToken, found.scopes, found.metaUserId), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: PICK_MAX_AGE_S,
      });
      return res;
    } catch (err) {
      // A reused or old code (Meta error 100 on the exchange) or an invalid token: ask to try again.
      if (err instanceof MetaApiError && (err.tokenInvalid || err.code === 100)) return back("expired_code");
      console.error("instagram callback (facebook login) failed", err instanceof MetaApiError ? `meta ${err.status}/${err.code}` : "unexpected");
      return back("error");
    }
  }
  try {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const error = url.searchParams.get("error");
    const store = await cookies();
    const expected = store.get("ig_oauth_state")?.value;
    store.delete({ name: "ig_oauth_state", path: "/api/instagram" });
    if (error === "access_denied") return back("declined");
    if (error || !code || !state || !expected || state !== expected) {
      return back("error");
    }
    const short = await exchangeCode(code);
    const long = await longLivedToken(short.access_token);
    const profile = await fetchProfile(long.access_token);
    const externalId = profile.user_id || short.user_id;
    if (!externalId) return back("error");
    // In use elsewhere: only moved after "Connect it here" (the other owner keeps their rules, contacts and posts).
    const move = await takeMovePermission(user.id, "instagram");
    if (await isInstagramTakenByOther(user.id, externalId, move)) return taken(externalId, "instagram");
    if (await accountLimitError(user.id, { kind: "social", platform: "instagram", externalId })) return back("limit");
    const saved = await saveInstagramLoginAccount(user.id, {
      igUserId: externalId,
      username: profile.username || null,
      accessToken: long.access_token,
      expiresIn: long.expires_in,
      scopes: IG_SCOPES,
      appUserId: short.user_id || null,
    }, move);
    if (saved === "taken") return taken(externalId, "instagram");
    return back(saved === "ok" ? "connected" : "connected_no_webhooks");
  } catch {
    return back("error");
  }
}
