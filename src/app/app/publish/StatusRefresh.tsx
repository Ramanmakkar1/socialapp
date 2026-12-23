"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { nextStatusRefresh } from "@/lib/statusRefresh";

/** Reloads the page's data when a scheduled post is due, so "Scheduled" turns into "Published" on its own. */
export default function StatusRefresh({ dueAt }: { dueAt: number[] }) {
  const router = useRouter();
  const key = dueAt.join(",");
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
  return null;
}
