"use client";

import { useRef } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

// Horizontal row of cards with CSS scroll-snap. The two arrow buttons scroll it by one card; the row is
// also scrollable by touch, trackpad and keyboard (it is focusable). Nothing moves on its own.
export function HomeCarousel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const card = el.querySelector("li");
    const step = card ? card.getBoundingClientRect().width + 20 : el.clientWidth * 0.8;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * step, behavior: smooth ? "smooth" : "auto" });
  };
  return (
    <div className="ipCar">
      <div className="ipCarNav">
        <button type="button" onClick={() => move(-1)} aria-label={`${label}: previous`}><ArrowLeft width={18} height={18} aria-hidden="true" /></button>
        <button type="button" onClick={() => move(1)} aria-label={`${label}: next`}><ArrowRight width={18} height={18} aria-hidden="true" /></button>
      </div>
      <ul className="ipCarTrack" ref={ref} tabIndex={0} aria-label={label}>{children}</ul>
    </div>
  );
}
