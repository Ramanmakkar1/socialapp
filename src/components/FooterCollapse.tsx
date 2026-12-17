"use client";

import { useEffect } from "react";

// Phones only: the footer link groups (native <details>, rendered open) are closed after load so the
// footer is a short list of accordions instead of sixty stacked links. Nothing is removed from the page.
export function FooterCollapse() {
  useEffect(() => {
    if (!window.matchMedia("(max-width: 760px)").matches) return;
    document.querySelectorAll<HTMLDetailsElement>("footer.rich details.fdet").forEach((d) => { d.open = false; });
  }, []);
  return null;
}
