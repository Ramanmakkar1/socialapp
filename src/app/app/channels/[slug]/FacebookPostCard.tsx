"use client";

import { useState } from "react";
import { ExternalLink, Pencil, Trash2 } from "lucide-react";
import type { FacebookChange, FacebookPagePost } from "@/lib/facebookPagePosts";
import styles from "./channel.module.css";

export default function FacebookPostCard({ post, pageName, changeAction }: {
  post: FacebookPagePost;
  pageName: string;
  changeAction?: (id: string, change: FacebookChange) => Promise<{ error: string | null }>;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "delete" | "deleted">("view");
  const [message, setMessage] = useState(post.message);
  const [draft, setDraft] = useState(post.message);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);

  async function submit() {
    if (!changeAction || busy || (mode !== "edit" && mode !== "delete")) return;
    setBusy(true);
    setError("");
    try {
      const result = await changeAction(post.id, mode === "edit" ? { kind: "edit", message: draft } : { kind: "delete" });
      if (result.error) return setError(result.error);
      if (mode === "delete") return setMode("deleted");
      setMessage(draft.trim());
      setUpdated(true);
      setMode("view");
    } catch {
      setError("Change not confirmed. Check Facebook before retrying.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "deleted") return <p role="status" className={styles.created}>Post deleted from {pageName} on Facebook.</p>;
  return (
    <article className={styles.card}>
      <div className={styles.cardBody}>
        <div className={styles.cardMain}>
          <strong className={styles.cardWho}>{pageName}</strong>
          <time className={styles.created} dateTime={post.created}>
            {new Date(post.created).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
          </time>
          {mode === "edit" ? (
            <textarea aria-label="Facebook post message" className="w-full rounded-lg border border-[var(--app-border-strong)] p-3"
              rows={5} maxLength={63206} value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value)} />
          ) : message && <p className="whitespace-pre-wrap break-words">{message}</p>}
          {mode === "delete" && <p role="alert" className={styles.failed}>Permanently delete this live post from {pageName} on Facebook? This cannot be undone.</p>}
          {updated && mode === "view" && <p role="status" className={styles.created}>Updated on Facebook.</p>}
          {error && <p role="alert" className={styles.failed}>{error}</p>}
        </div>
        {post.picture && mode !== "edit" && (
          <a href={post.permalink} className={styles.media} target="_blank" rel="noopener noreferrer" aria-label="View post media on Facebook">
            {/* eslint-disable-next-line @next/next/no-img-element -- Facebook returns short-lived CDN URLs */}
            <img src={post.picture} alt="" loading="lazy" referrerPolicy="no-referrer" />
          </a>
        )}
      </div>
      <div className={styles.cardFoot}>
        <span className={styles.created}>Reactions: {post.reactions ?? "—"} · Comments: {post.comments ?? "—"} · Shares: {post.shares ?? "—"}</span>
        <div className={styles.actions}>
          <a className={styles.footBtn} href={post.permalink} target="_blank" rel="noopener noreferrer">View on Facebook <ExternalLink size={14} /></a>
          {changeAction && (mode === "view" ? <>
            <button className={styles.footBtn} onClick={() => { setDraft(message); setMode("edit"); }}><Pencil size={14} /> Edit</button>
            <button className={styles.footBtn} onClick={() => setMode("delete")}><Trash2 size={14} /> Delete</button>
          </> : <>
            <button className={styles.footBtn} disabled={busy} onClick={() => { setMode("view"); setError(""); }}>Cancel</button>
            <button className={styles.footBtn} disabled={busy || (mode === "edit" && (!draft.trim() || draft.trim() === message))}
              onClick={submit}>{busy ? "Please wait…" : mode === "delete" ? "Delete from Facebook" : "Save changes"}</button>
          </>)}
        </div>
      </div>
    </article>
  );
}
