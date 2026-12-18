"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { MockLeads } from "@/components/home/HomeMocks";

// The visual of the black final call-to-action panel on every public page: a real photo (Pexels, see
// NOTICE.md) with the "New leads" contacts card floating over its lower-left corner. Two photos rotate by
// page family so the panel is not identical everywhere. Styles: .ctaPhoto in src/app/landing.module.css.
const PHOTOS = {
  highFive: { src: "/landing/photos/site/cta-high-five-at-laptop.webp", w: 1800, h: 1304, pos: "50% 40%", alt: "Two colleagues smile and high-five across a laptop at a bright table" },
  friends: { src: "/landing/photos/site/cta-friends-smiling-at-phone.webp", w: 1800, h: 1364, pos: "35% 45%", alt: "Two friends smile at a phone together beside a laptop" },
};

export function CtaPhoto() {
  const path = usePathname() ?? "";
  const p = /^\/(tools|help|guides|about|contact|developers|blog|legal|privacy|terms)(\/|$)/.test(path) ? PHOTOS.friends : PHOTOS.highFive;
  return (
    <div className="ctaPhoto">
      <Image src={p.src} width={p.w} height={p.h} sizes="(max-width: 960px) 92vw, 45vw" loading="lazy" alt={p.alt} style={{ objectPosition: p.pos }} />
      <div className="ctaPhotoCard">
        <MockLeads />
      </div>
    </div>
  );
}
