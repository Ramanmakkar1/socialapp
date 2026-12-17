"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Link2, MessageSquareText } from "lucide-react";
import type { ShareState } from "@/lib/postShare";
import { createShareLink, loadShareState, turnOffShareLink } from "./shareActions";
import styles from "./sharePreview.module.css";

// "Share preview" row of the post popover: creates / shows the post's secret review link
// (/share/<token>), copies it, turns it off, and shows how many review comments are still open.
export default function SharePreviewControl({ postId, onLayout }: { postId: string; onLayout?: () => void }) {
  const [state, setState] = useState<ShareState | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState<"create" | "off" | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    loadShareState(postId).then(
      (next) => {
        if (live) setState(next);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [postId]);

  // The popover re-places itself when this row grows.
  useEffect(() => {
    onLayout?.();
  }, [state, msg, onLayout]);

  if (!state?.available) return null;

  const url = state.path ? `${window.location.origin}${state.path}` : null;
  const open = state.openComments;
  const countText = `${open} open comment${open === 1 ? "" : "s"}`;

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setMsg({ text: "Preview link copied. Anyone with it can view and comment." });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg({ text: "Could not copy. Select the link and copy it by hand.", error: true });
    }
  }

  function create() {
    setMsg(null);
    setBusy("create");
    startTransition(async () => {
      try {
        const res = await createShareLink(postId);
        if (!res.ok) return setMsg({ text: res.error, error: true });
        setState((s) => (s ? { ...s, path: res.path } : s));
        await copy(`${window.location.origin}${res.path}`);
      } catch {
        setMsg({ text: "Could not create the preview link. Please try again.", error: true });
      } finally {
        setBusy(null);
      }
    });
  }

  function turnOff() {
    if (!window.confirm("Turn off this preview link? People who have it will no longer be able to open it. Comments are kept.")) return;
    setMsg(null);
    setBusy("off");
    startTransition(async () => {
      try {
        const res = await turnOffShareLink(postId);
        if (!res.ok) return setMsg({ text: res.error, error: true });
        setState((s) => (s ? { ...s, path: null } : s));
        setMsg({ text: "Preview link turned off." });
      } catch {
        setMsg({ text: "Could not turn the link off. Please try again.", error: true });
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div className={styles.share}>
      {url ? (
        <>
          <div className={styles.head}>
            <span className={styles.title}><Link2 width={14} height={14} aria-hidden="true" /> Preview link is on</span>
            {open > 0 && (
              <a href={url} target="_blank" rel="noopener noreferrer" className={styles.count} title="Open the preview to read the comments">
                <MessageSquareText width={13} height={13} aria-hidden="true" /> {countText}
              </a>
            )}
          </div>
          <div className={styles.linkRow}>
            <label htmlFor={`share-${postId}`} className="sr-only">Preview link</label>
            <input id={`share-${postId}`} className={styles.url} type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className={styles.btn} onClick={() => copy(url)}>
              {copied ? <Check width={14} height={14} aria-hidden="true" /> : <Copy width={14} height={14} aria-hidden="true" />}
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <div className={styles.foot}>
            <a href={url} target="_blank" rel="noopener noreferrer" className={styles.text}>
              Open preview <ExternalLink width={12} height={12} aria-hidden="true" />
            </a>
            {state.canTurnOff && (
              <button type="button" className={`${styles.text} ${styles.danger}`} disabled={pending} onClick={turnOff}>
                {busy === "off" ? "Turning off…" : "Turn off link"}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className={styles.head}>
          <button type="button" className={styles.btn} disabled={pending} aria-busy={busy === "create" || undefined} onClick={create}>
            <Link2 width={14} height={14} aria-hidden="true" /> {busy === "create" ? "Creating link…" : "Share preview"}
          </button>
          {open > 0 && (
            <span className={styles.count} title="Share the preview again to read the comments">
              <MessageSquareText width={13} height={13} aria-hidden="true" /> {countText}
            </span>
          )}
        </div>
      )}
      {msg && <p role={msg.error ? "alert" : "status"} className={`${styles.msg} ${msg.error ? styles.msgError : ""}`}>{msg.text}</p>}
    </div>
  );
}
