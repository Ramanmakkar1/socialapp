import { BRAND, resolveSiteIndexable } from "./brand";

// Paths that must never be indexed, even after the site leaves staging. Keep
// this in sync with the per-page robots metadata (auth, admin, app, status).
export const ALWAYS_NOINDEX_PATHS = new Set([
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/data-deletion/status",
  "/app/review-guide",
  "/admin",
  // Product checkout/thank-you pages and short-link redirects are per-user
  // flows (their metadata or X-Robots-Tag is always noindex), so they must
  // never be listed even if a future public-path list includes them.
  "/p",
  "/l",
  // Secret-link post previews for reviewers (src/app/share/[token]): private, per-post.
  "/share",
]);

// Snapshot of the module-load value. BRAND.indexable is also the explicit test
// override, so a value that differs from this snapshot is honoured as-is.
const INITIAL_INDEXABLE = BRAND.indexable;

// Runtime-safe site indexability. Re-resolve the env on every call so a staging
// host (or a flag turned off after build) can never be masked by a stale
// module-load snapshot. An explicit override of BRAND.indexable still wins.
export function isSiteIndexable(): boolean {
  if (BRAND.indexable !== INITIAL_INDEXABLE) return BRAND.indexable;
  return resolveSiteIndexable();
}

// True for a noindex path and every descendant of it, so a new page nested under
// an always-noindex route can never become indexable (or enter the sitemap) by
// accident.
function isUnderNoindexRoute(path: string): boolean {
  for (const noindex of ALWAYS_NOINDEX_PATHS) {
    if (path === noindex || path.startsWith(`${noindex}/`)) return true;
  }
  return false;
}

// Single source of truth for indexability. The root layout robots meta and the
// sitemap both call this, so a noindex page can never be listed in the sitemap.
export function isPathIndexable(path: string): boolean {
  if (!isSiteIndexable()) return false;
  if (isUnderNoindexRoute(path)) return false;
  if (path === "/app" || path.startsWith("/app/")) return false;
  return true;
}
