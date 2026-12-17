// API rate limits (see src/lib/apiRateLimit.ts) and refer and earn: remember the first referral code a visitor arrives with (?ref=CODE on the
// home page or /signup) in the pf_ref cookie for 60 days. First touch wins: a valid existing
// cookie is never overwritten.
import { NextResponse, type NextRequest } from "next/server";
import { REF_COOKIE, normalizeCode, parseRefCookie, refCookieOptions, refCookieValue } from "@/lib/referralCode";
import { apiTier } from "@/lib/apiRateLimit";
import { clientIp, rateLimit } from "@/lib/rateLimit";

// The old staging host must never be indexable. next.config's host matcher
// misses the port (e.g. "socialapp.splitforms.com:443"), so normalise the host
// here and 301 every page to the same path on poskoo.com.
const LEGACY_HOST = "socialapp.splitforms.com";

function normalizeHost(value: string | null): string {
  return (value ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
}

export function proxy(request: NextRequest) {
  const host = normalizeHost(request.headers.get("x-forwarded-host")) || normalizeHost(request.headers.get("host"));
  if (host === LEGACY_HOST) {
    const { pathname, search } = request.nextUrl;
    // Webhooks/OAuth callbacks on /api and the (empty) legacy sitemap keep working.
    if (!pathname.startsWith("/api") && pathname !== "/sitemap.xml") {
      return NextResponse.redirect(new URL(pathname + search, "https://poskoo.com"), {
        status: 301,
        headers: {
          "X-Robots-Tag": "noindex, nofollow",
          "Cache-Control": "no-store",
        },
      });
    }
  }

  // Per-IP limits for /api/* (tiers and exemptions in src/lib/apiRateLimit.ts).
  const tier = apiTier(request.nextUrl.pathname);
  if (tier) {
    const r = rateLimit(`api:${tier.name}:${clientIp(request.headers)}`, tier.limit, tier.windowMs);
    if (!r.ok) {
      const retry = Math.max(1, Math.ceil(r.retryAfterMs / 1000));
      const message = "Too many requests. Please slow down and try again shortly.";
      // The REST public API (/api/v1) uses an error envelope: { error: { code, message } }.
      const error = tier.name === "v1" ? { code: "rate_limited", message } : message;
      return NextResponse.json({ error }, { status: 429, headers: { "Retry-After": String(retry) } });
    }
    return NextResponse.next();
  }
  const res = NextResponse.next();
  const code = normalizeCode(request.nextUrl.searchParams.get("ref"));
  if (!code || parseRefCookie(request.cookies.get(REF_COOKIE)?.value)) return res;
  res.cookies.set(REF_COOKIE, refCookieValue(code, Date.now()), refCookieOptions(request.nextUrl.protocol === "https:"));
  return res;
}

export const config = {
  // Run on every page so the legacy host is caught on any path (the old
  // next.config host matcher missed hosts with a port). Static assets are skipped.
  // File uploads are skipped too: the proxy buffers a request body in memory and passes on only
  // its first 10 MB (proxyClientMaxBodySize), which silently cut larger photos and videos short.
  // Those routes keep their own limits: /api/media/upload rate-limits per IP in its handler,
  // /api/v1/media per key and per IP in src/lib/restApi.ts.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/media/upload|api/v1/media).*)"],
};
