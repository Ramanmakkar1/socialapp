"use client";

import { Children, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

// Horizontal row of cards with CSS scroll-snap. The two arrow buttons scroll it by one card; the row is
// also scrollable by touch, trackpad and keyboard (it is focusable). Nothing moves on its own.
// A small "1 / 4" counter and dots follow the scroll position.
export function HomeCarousel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const total = Children.count(children);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const card = el.querySelector("li");
      if (!card) return;
      const step = card.getBoundingClientRect().width + 20;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      setAt(atEnd ? total - 1 : Math.min(total - 1, Math.round(el.scrollLeft / step)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [total]);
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
        <span className="ipCarDots" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i === at ? "on" : undefined} />)}</span>
        <span className="ipCarCount" aria-hidden="true">{at + 1} / {total}</span>
        <button type="button" onClick={() => move(-1)} aria-label={`${label}: previous`}><ArrowLeft width={18} height={18} aria-hidden="true" /></button>
        <button type="button" onClick={() => move(1)} aria-label={`${label}: next`}><ArrowRight width={18} height={18} aria-hidden="true" /></button>
      </div>
      <ul className="ipCarTrack" ref={ref} tabIndex={0} aria-label={label}>{children}</ul>
    </div>
  );
}
