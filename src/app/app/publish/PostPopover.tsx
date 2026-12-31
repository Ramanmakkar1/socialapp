"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { BarChart3, ExternalLink, Loader2, Maximize2, MoreVertical, PencilLine, Play, X } from "lucide-react";
import { deletePost, removeFailedPosts } from "./actions";
import { duplicatePost } from "./duplicateActions";
import { retryPost } from "./retryActions";
import RescheduleControl from "./RescheduleControl";
import FailureDetails, { hasFailureDetails } from "./FailureDetails";
import SharePreviewControl from "./SharePreviewControl";
import { PLATFORM_ICON, PLATFORM_LABEL, STATUS_LABEL, engagementRateOf, formatDateTime, isMovable, type AccountNames, type CalendarPost } from "./calendarUtils";
import { retryWithConfirm } from "@/lib/retryConfirm";
import { isReminderNetwork } from "@/lib/networks/reminder";
import styles from "./calendar.module.css";

type Props = {
  post: CalendarPost;
  anchor: HTMLElement;
  tz: string;
  accounts: AccountNames;
  onClose: () => void;
};

const BUSY_TEXT: Record<string, string> = { retry: "Retrying…", duplicate: "Duplicating…", delete: "Deleting…" };

function fmt(n: number | null | undefined): string {
  return n == null ? "–" : n.toLocaleString("en-US");
}

// Floating card for one calendar post (Buffer-style): opens next to the clicked card,
// closes on Escape / click outside and gives focus back to the card.
export default function PostPopover({ post, anchor, tz, accounts, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  // Bumped when the share-preview row changes height, so the popover re-places itself.
  const [shareTick, setShareTick] = useState(0);
  const onShareLayout = useCallback(() => setShareTick((n) => n + 1), []);
  const titleId = `pp-${post.id}`;

  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el || window.innerWidth < 640) {
        setPos(null);
        return;
      }
      const r = anchor.getBoundingClientRect();
      const w = Math.min(360, window.innerWidth - 24); // offsetWidth is the sheet width before the first placement
      const h = el.offsetHeight;
      let left = r.right + 8;
      if (left + w > window.innerWidth - 12) left = Math.max(12, r.left - w - 8);
      const top = Math.min(Math.max(12, r.top), Math.max(12, window.innerHeight - h - 12));
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, expanded, menuOpen, shareTick]);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchor.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.contains(t)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [anchor, onClose]);

  function run(label: string, fn: () => Promise<{ ok: boolean; error?: string }>, closeAfter = false) {
    setMsg(null);
    setMenuOpen(false);
    setBusy(label);
    startTransition(async () => {
      try {
        const res = await fn();
        if (!res.ok) {
          setMsg(res.error ?? `Could not ${label}.`);
          return;
        }
        // The actions revalidate the calendar: the change is visible when this transition ends.
        if (closeAfter) onClose();
        else setMsg(label === "duplicate" ? "Duplicated as a draft." : "Done.");
      } catch {
        setMsg(`Could not ${label}. Please try again.`);
      }
    });
  }

  const platforms = post.platforms.length ? post.platforms : ["instagram"];
  const main = platforms[0];
  const Icon = PLATFORM_ICON[main] ?? PLATFORM_ICON.threads;
  const handle = post.account_names?.[main] ?? accounts[main] ?? PLATFORM_LABEL[main] ?? main;
  const editable = isMovable(post.status);
  const editHref = `/app/publish?draft=${post.id}`;
  const caption = post.caption.trim() || "(no caption)";
  const long = caption.length > 160;
  const published = post.status === "published";
  const rate = engagementRateOf(post.insights);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={styles.popover}
      style={pos ? { top: pos.top, left: pos.left } : undefined}
      data-sheet={pos ? undefined : "true"}
    >
      <div className={styles.popHead}>
        <p id={titleId} className={styles.popTitle} suppressHydrationWarning>
          {post.scheduled_at ? formatDateTime(post.scheduled_at, tz) : "No time set"}
          <span className={`${styles.statusTag} ${styles[`status_${post.status}`] ?? ""}`}>{STATUS_LABEL[post.status] ?? post.status}</span>
        </p>
        <div className={styles.popIcons}>
          {editable && (
            <Link href={editHref} scroll={false} className={styles.iconBtn} aria-label="Edit in composer" title="Edit in composer">
              <PencilLine width={16} height={16} aria-hidden="true" />
            </Link>
          )}
          <Link href={published ? "/app/insights" : `/app/publish?view=list${post.status === "failed" ? "&status=failed" : ""}`} className={styles.iconBtn} aria-label="Post details" title="Post details">
            <Maximize2 width={16} height={16} aria-hidden="true" />
          </Link>
          <button type="button" className={styles.iconBtn} onClick={() => { onClose(); anchor.focus(); }} aria-label="Close">
            <X width={16} height={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles.popBody}>
        <div className={styles.popMain}>
          <p className={styles.popAccount}>
            <span className={styles.avatarSm} aria-hidden="true">
              {handle.replace(/^@/, "").slice(0, 1).toUpperCase()}
              <span className={`${styles.netBadge} ${styles[`net_${main}`] ?? ""}`}><Icon width={9} height={9} /></span>
            </span>
            <span className={styles.popHandle}>{handle}</span>
            {platforms.length > 1 && <span className={styles.popMore}>+{platforms.length - 1}</span>}
          </p>
          <p className={styles.popCaption}>
            {long && !expanded ? `${caption.slice(0, 160)}… ` : `${caption} `}
            {long && (
              <button type="button" className={styles.linkBtn} onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
                {expanded ? "see less" : "see more"}
              </button>
            )}
          </p>
        </div>
        {post.thumb && (
          <span className={styles.popThumb}>
            {/* eslint-disable-next-line @next/next/no-img-element -- user media from arbitrary hosts */}
            <img src={post.thumb} alt="" loading="lazy" />
            {post.thumbIsVideo && <Play className={styles.playIcon} width={18} height={18} aria-hidden="true" />}
          </span>
        )}
      </div>

      {post.status === "publishing" && !post.platforms.some(isReminderNetwork) && (
        <p role="status" className={styles.popPublishing}>
          <Loader2 width={16} height={16} className={styles.spin} aria-hidden="true" />
          Publishing now. Videos can take a few minutes; this updates by itself.
        </p>
      )}

      {hasFailureDetails(post) && <FailureDetails post={post} tz={tz} onDone={onClose} />}

      {published && (
        <div className={styles.popMetrics}>
          <dl>
            <div><dt>Likes</dt><dd>{fmt(post.insights?.likes)}</dd></div>
            <div><dt>Comments</dt><dd>{fmt(post.insights?.comments)}</dd></div>
            <div><dt>Eng. rate</dt><dd>{rate == null ? "–" : `${rate}%`}</dd></div>
            <div><dt>Reach</dt><dd>{fmt(post.insights?.reach)}</dd></div>
          </dl>
          <Link href="/app/insights" className={styles.iconBtn} aria-label="Open analytics" title="Open analytics">
            <BarChart3 width={16} height={16} aria-hidden="true" />
          </Link>
        </div>
      )}

      {editable && post.scheduled_at && (
        <RescheduleControl key={tz} id={post.id} scheduledAt={post.scheduled_at} caption={post.caption} tz={tz} onMoved={onClose} />
      )}

      <SharePreviewControl postId={post.id} onLayout={onShareLayout} />

      {pending && busy ? (
        <p role="status" className={styles.popMsg}>{BUSY_TEXT[busy] ?? "Working…"}</p>
      ) : (
        msg && <p role="status" className={styles.popMsg}>{msg}</p>
      )}

      <div className={styles.popFoot}>
        {post.permalink ? (
          <a href={post.permalink} target="_blank" rel="noopener noreferrer" className={styles.popPrimary}>
            Go to post <ExternalLink width={14} height={14} aria-hidden="true" />
          </a>
        ) : editable ? (
          <Link href={editHref} scroll={false} className={styles.popPrimary}>
            {post.status === "draft" ? "Edit draft" : "Edit post"}
          </Link>
        ) : post.status === "failed" && !post.error ? (
          <button type="button" className={styles.popPrimary} disabled={pending} onClick={() => run("retry", () => retryWithConfirm((confirm) => retryPost(post.id, confirm)), true)}>
            {pending && busy === "retry" ? "Retrying…" : "Retry now"}
          </button>
        ) : (
          <span />
        )}
        <div className={styles.menuWrap}>
          <button
            type="button"
            className={styles.iconBtn}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="More actions"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <MoreVertical width={16} height={16} aria-hidden="true" />
          </button>
          {menuOpen && (
            <div role="menu" className={styles.menu} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setMenuOpen(false); } }}>
              {editable && <Link role="menuitem" href={editHref} scroll={false} className={styles.menuItem}>Post details</Link>}
              <button role="menuitem" type="button" className={styles.menuItem} disabled={pending} onClick={() => run("duplicate", () => duplicatePost(post.id))}>Duplicate post</button>
              <button
                role="menuitem"
                type="button"
                className={styles.menuItem}
                onClick={() => {
                  const link = post.permalink ?? `${window.location.origin}${editable ? editHref : published ? "/app/insights" : "/app/publish?view=list"}`;
                  navigator.clipboard?.writeText(link).then(() => setMsg("Link copied."), () => setMsg("Could not copy the link."));
                  setMenuOpen(false);
                }}
              >
                Copy link
              </button>
              {post.status === "failed" && (
                <button role="menuitem" type="button" className={styles.menuItem} disabled={pending} onClick={() => run("retry", () => retryWithConfirm((confirm) => retryPost(post.id, confirm)), true)}>Retry</button>
              )}
              {["draft", "scheduled", "failed"].includes(post.status) && (
                <button
                  role="menuitem"
                  type="button"
                  className={`${styles.menuItem} ${styles.menuDanger}`}
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm("Delete this post?")) return;
                    run("delete", () => (post.status === "failed" ? removeFailedPosts([post.id]) : deletePost(post.id)), true);
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
