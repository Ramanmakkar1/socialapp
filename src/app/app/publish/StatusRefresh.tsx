"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { finishedNotice, nextStatusRefresh, type FinishedPost } from "@/lib/statusRefresh";
import styles from "./calendar.module.css";

/**
 * Reloads the page's data while a post is going out, so "Publishing" turns into "Published" on its
 * own, and says so when a post is done.
 */
export default function StatusRefresh({ waiting, finished }: { waiting: { id: string; dueAt: number }[]; finished: FinishedPost[] }) {
  const router = useRouter();
  const key = waiting.map((w) => w.dueAt).join(",");
  const ids = waiting.map((w) => w.id).join(",");
  const [seenIds, setSeenIds] = useState(ids);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // The list of waiting posts changed since the last render: did one of them finish?
  if (ids !== seenIds) {
    setSeenIds(ids);
    const news = finishedNotice(seenIds ? seenIds.split(",") : [], ids ? ids.split(",") : [], finished);
    if (news) setNotice(news);
  }

  useEffect(() => {
    const due = key ? key.split(",").map(Number) : [];
    let timer: number | undefined;
    const plan = () => {
      const wait = nextStatusRefresh(due, Date.now());
      if (wait === null) return;
      timer = window.setTimeout(() => {
        // Not while someone is writing a post, and not in a background tab.
        if (!document.hidden && !new URLSearchParams(window.location.search).has("compose")) router.refresh();
        plan();
      }, wait);
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [key, router]);

  // Good news goes away by itself; a failure stays until it is closed.
  useEffect(() => {
    if (!notice?.ok) return;
    const t = window.setTimeout(() => setNotice(null), 8_000);
    return () => window.clearTimeout(t);
  }, [notice]);

  return (
    <div role="status" className={styles.doneToastWrap}>
      {notice && (
        <p className={styles.doneToast}>
          {notice.ok
            ? <CheckCircle2 width={18} height={18} className={styles.statusIco_published} aria-hidden="true" />
            : <AlertCircle width={18} height={18} className={styles.statusIco_failed} aria-hidden="true" />}
          {notice.text}
          <button type="button" className={styles.iconBtn} onClick={() => setNotice(null)} aria-label="Dismiss">
            <X width={16} height={16} aria-hidden="true" />
          </button>
        </p>
      )}
    </div>
  );
}
