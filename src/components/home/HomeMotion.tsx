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

    const onScroll = () => root.classList.toggle("ipScrolled", window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
      const below = Array.from(root.querySelectorAll<HTMLElement>(BLOCKS)).filter((el) => el.getBoundingClientRect().top > window.innerHeight);
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("ipIn");
            observer?.unobserve(entry.target);
          }
        },
        { rootMargin: "0px 0px -8% 0px" }
      );
      for (const el of below) {
        // Position among the siblings that are revealed with it, for the 60ms stagger (capped).
        const sibs = el.parentElement ? Array.from(el.parentElement.children).filter((c) => below.includes(c as HTMLElement)) : [el];
        el.style.setProperty("--ri", String(Math.min(sibs.indexOf(el), 5)));
        el.setAttribute("data-reveal", "");
        observer.observe(el);
      }
      root.classList.add("ipRevealOn");
    }

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, []);
  return null;
}
