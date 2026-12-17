"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";

// Short silent background loop for the homepage (stock clips, see NOTICE.md). The poster is a lazy
// image, so nothing is fetched until the box is near the viewport; the video file is only requested
// then, plays only while it is on screen and pauses when it leaves. With "reduce motion" the poster
// is all that is shown. Decorative: hidden from assistive tech (captions are separate text).
// The box keeps the clip's aspect ratio (--ip-ar, which a parent rule may override), so there is no layout shift.
export function LoopVideo({ name, width, height, className }: { name: string; width: number; height: number; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const base = `/landing/video/${name}`;

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const show = () => { video.style.opacity = "1"; };
    video.addEventListener("playing", show, { once: true });
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          // Phones and small tablets get the smaller rendition (about a third of the bytes).
          if (!video.getAttribute("src")) video.src = `${base}${window.matchMedia("(max-width: 860px)").matches ? "-sm" : ""}.mp4`;
          video.play().catch(() => {});
        } else if (video.getAttribute("src")) {
          video.pause();
        }
      },
      { rootMargin: "150px" }
    );
    observer.observe(video);
    return () => { observer.disconnect(); video.removeEventListener("playing", show); };
  }, [base]);

  return (
    <div className={className ? `ipVid ${className}` : "ipVid"} style={{ "--ip-ar": `${width} / ${height}` } as CSSProperties} aria-hidden="true">
      <Image src={`${base}-poster.webp`} width={width} height={height} alt="" loading="lazy" unoptimized />
      <video ref={ref} width={width} height={height} muted loop playsInline preload="none" tabIndex={-1} />
    </div>
  );
}
