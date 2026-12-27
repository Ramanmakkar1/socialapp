"use client";

import { useEffect, type RefObject } from "react";

/** True when `panel` is the window in front: no other modal window is open on top of it. */
export function isFrontDialog(panel: HTMLElement | null): boolean {
  if (!panel) return false;
  if (document.querySelector("dialog[open]:modal")) return false; // a native dialog handles its own keys
  const open = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].filter((el) => el.checkVisibility());
  return open[open.length - 1] === panel;
}

/**
 * Tab and Shift+Tab stay in the window while it is open: past the last control they go on at the first one,
 * and the other way round. Only the front window acts, so windows can open on top of each other.
 */
export function useKeepTabInside(panel: RefObject<HTMLElement | null>, open = true): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = panel.current;
      if (e.key !== "Tab" || !el || !isFrontDialog(el)) return;
      const stops = [...el.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex="0"]')].filter(
        (s) => s.tabIndex >= 0 && !s.matches(":disabled, [type=hidden]") && s.checkVisibility({ visibilityProperty: true }),
      );
      if (stops.length === 0) return;
      const active = document.activeElement;
      const first = stops[0];
      const last = stops[stops.length - 1];
      const outside = !el.contains(active);
      if (e.shiftKey ? outside || active === first || active === el : outside || active === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panel, open]);
}
