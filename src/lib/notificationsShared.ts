// In-app notifications, the client-safe part: types and pure helpers (no database import, so the
// bell in src/app/app/ShellTools.tsx can use them). Unit-tested in notifications.test.ts.
// The database side is src/lib/notifications.ts.
import { PLATFORMS } from "@/lib/platforms";

export type NotificationKind = "post_published" | "post_failed" | "approval_requested" | "approval_decided" | "channel_reconnect" | "share_comment" | "info";

export type NotificationTone = "success" | "danger" | "info";

export type NewNotification = {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  /** In-app path ("/app/..."); anything else is dropped. */
  href?: string | null;
  /** Only this person sees it (default: everyone in the workspace). */
  recipientUserId?: string | null;
  /** The same key twice for one workspace stores one row. */
  dedupeKey?: string | null;
};

export type NotificationView = {
  id: string;
  kind: string;
  tone: NotificationTone;
  title: string;
  body: string | null;
  href: string | null;
  createdAt: string;
  unread: boolean;
};

export const NOTIFICATION_LIST_MAX = 30;
export const NOTIFICATION_RETENTION_DAYS = 60;

export function toneOf(kind: string): NotificationTone {
  if (kind === "post_published") return "success";
  if (kind === "post_failed" || kind === "channel_reconnect") return "danger";
  return "info";
}

/** One line, trimmed, cut with an ellipsis. */
export function clip(text: string | null | undefined, max: number): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Only same-site dashboard paths are stored (never an absolute or protocol-relative URL). */
export function cleanHref(href: string | null | undefined): string | null {
  if (typeof href !== "string") return null;
  const h = href.trim();
  if (!/^\/app(\/|\?|#|$)/.test(h) || h.includes("//") || h.includes("\\") || h.length > 500) return null;
  return h;
}

export function networkName(platform: string): string {
  const known = (PLATFORMS as Record<string, { label: string } | undefined>)[platform]?.label;
  if (known) return known;
  return platform.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export type PostResultFacts = {
  target_id: string;
  post_id: string;
  platform: string;
  caption: string | null;
  account_username: string | null;
  error: string | null;
};

/** The bell entry for a post target that went live or failed for good. */
export function postResultNotification(t: PostResultFacts, type: "post.published" | "post.failed"): NewNotification {
  const network = networkName(t.platform);
  const where = t.account_username ? `${network} (${t.account_username})` : network;
  const excerpt = clip(t.caption, 120);
  if (type === "post.published") {
    return {
      kind: "post_published",
      title: `Your post went live on ${where}`,
      body: excerpt || null,
      href: "/app/publish?view=list&status=published",
      dedupeKey: `post:${t.target_id}:published`,
    };
  }
  return {
    kind: "post_failed",
    title: `A post failed on ${where}`,
    body: clip(t.error, 200) || excerpt || null,
    href: `/app/publish?draft=${t.post_id}`,
    dedupeKey: `post:${t.target_id}:failed`,
  };
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a short date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const sec = Math.max(0, Math.round((now.getTime() - then) / 1000));
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
