"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { AlertTriangle, Bell, CheckCircle2, Info, Monitor, Moon, Sun } from "lucide-react";
import { timeAgo, type NotificationView } from "@/lib/notificationsShared";
import { nextTheme, THEME_COOKIE, THEME_LABEL, type ThemeChoice } from "@/lib/theme";
import { openNotificationsAction } from "./notificationActions";
import styles from "./shellTools.module.css";

const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } as const;
const TONE_ICON = { success: CheckCircle2, danger: AlertTriangle, info: Info } as const;

/** Light / dark / system. The choice is a cookie (server-rendered, so no flash) plus data-theme on the shell. */
function ThemeToggle({ initial }: { initial: ThemeChoice }) {
  const [theme, setTheme] = useState<ThemeChoice>(initial);
  const Icon = THEME_ICON[theme];
  const next = nextTheme(theme);

  function apply() {
    setTheme(next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    for (const el of document.querySelectorAll<HTMLElement>("[data-shell]")) {
      if (next === "system") el.removeAttribute("data-theme");
      else el.setAttribute("data-theme", next);
    }
  }

  return (
    <button type="button" className={styles.tool} onClick={apply} aria-label={`Theme: ${THEME_LABEL[theme]}. Switch to ${THEME_LABEL[next]}.`} title={`Theme: ${THEME_LABEL[theme]}`}>
      <Icon width={18} height={18} aria-hidden="true" />
    </button>
  );
}

function NotificationBell({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(unread);
  const [seenProp, setSeenProp] = useState(unread);
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // A new count from the server (navigation) replaces the local one.
  if (seenProp !== unread) {
    setSeenProp(unread);
    setCount(unread);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setFailed(false);
    startTransition(async () => {
      try {
        setItems(await openNotificationsAction());
        setCount(0);
      } catch {
        setFailed(true);
      }
    });
  }

  const label = count > 0 ? `Notifications, ${count} new` : "Notifications";
  return (
    <div className={styles.bellWrap} ref={wrapRef}>
      <button ref={btnRef} type="button" className={styles.tool} onClick={toggle} aria-label={label} aria-expanded={open} aria-controls={panelId} title="Notifications">
        <Bell width={18} height={18} aria-hidden="true" />
        {count > 0 && <span className={styles.badge} aria-hidden="true">{count > 9 ? "9+" : count}</span>}
      </button>
      {open && (
        <div id={panelId} className={styles.panel} role="dialog" aria-label="Notifications">
          <p className={styles.panelTitle}>Notifications</p>
          <div className={styles.list} aria-live="polite" aria-busy={pending}>
            {failed ? (
              <p className={styles.empty}>Couldn&apos;t load notifications. Close this and try again.</p>
            ) : items === null ? (
              <ul className={styles.skeleton} aria-label="Loading notifications">
                <li /><li /><li />
              </ul>
            ) : items.length === 0 ? (
              <div className={styles.empty}>
                <Bell width={22} height={22} aria-hidden="true" />
                <p><b>You&apos;re all caught up</b></p>
                <p>Published posts, failures and approvals show up here.</p>
              </div>
            ) : (
              <ul className={styles.items}>
                {items.map((n) => {
                  const Icon = TONE_ICON[n.tone];
                  const inner = (
                    <>
                      <span className={`${styles.itemIcon} ${styles[`tone_${n.tone}`]}`}><Icon width={16} height={16} aria-hidden="true" /></span>
                      <span className={styles.itemText}>
                        <span className={styles.itemTitle}>{n.title}</span>
                        {n.body && <span className={styles.itemBody}>{n.body}</span>}
                        <time className={styles.itemTime} dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
                      </span>
                      {n.unread && <span className={styles.unreadDot} aria-label="New" />}
                    </>
                  );
                  return (
                    <li key={n.id}>
                      {n.href ? (
                        <Link href={n.href} className={styles.item} onClick={() => setOpen(false)}>{inner}</Link>
                      ) : (
                        <div className={styles.item}>{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Top-bar tools: theme toggle and the notifications bell. */
export default function ShellTools({ theme, unread }: { theme: ThemeChoice; unread: number }) {
  return (
    <div className={styles.tools}>
      <ThemeToggle initial={theme} />
      <NotificationBell unread={unread} />
    </div>
  );
}
