"use client";

import { useEffect } from "react";

// Homepage motion, enhancement only. Everything is visible by default: this component marks the blocks
// that are still below the fold, and they fade and rise once as they scroll into view (cards in a row
// are staggered). It also flags the page as "scrolled" so the sticky header can gain its shadow.
// Does nothing for people who ask for reduced motion (apart from the header flag, which does not move).
const BLOCKS = ".head, .howStep, .ipJob, .ipPhotoCard, .split.ipRow > *, .vs > div, .ipShow, .ipShowCard, .ipTile, .ipTall li, .ipFact, .plan, .faqV2 > *, .cta";

export function HomeMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("main.ipHome");
    if (!root) return;

    // Blocks still waiting to be revealed. A block is revealed as soon as its top edge is above the
    // bottom of the viewport, so arriving by an anchor link, the End key or a fast scroll never
    // leaves anything hidden above the reader.
    let pending: HTMLElement[] = [];
    const reveal = (all = false) => {
      if (!pending.length) return;
      const limit = window.innerHeight * 0.94;
      pending = pending.filter((el) => {
        if (!all && el.getBoundingClientRect().top > limit) return true;
        el.classList.add("ipIn");
        return false;
      });
    };

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        root.classList.toggle("ipScrolled", window.scrollY > 24);
        reveal();
      });
    };
    const onHash = () => reveal(true);

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const below = Array.from(root.querySelectorAll<HTMLElement>(BLOCKS)).filter((el) => el.getBoundingClientRect().top > window.innerHeight);
      for (const el of below) {
        // Position among the siblings that are revealed with it, for the 60ms stagger (capped).
        const sibs = el.parentElement ? Array.from(el.parentElement.children).filter((c) => below.includes(c as HTMLElement)) : [el];
        el.style.setProperty("--ri", String(Math.min(sibs.indexOf(el), 5)));
        el.setAttribute("data-reveal", "");
      }
      pending = below;
      root.classList.add("ipRevealOn");
    }

    root.classList.toggle("ipScrolled", window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  return null;
}
