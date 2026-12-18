import Image from "next/image";
import { GUIDES } from "@/content/guides/registry";
import g from "./guides.module.css";

// Cover for a guide (2026-12-17 rebrand): a real photo from the site's library with the category as a small
// white pill, instead of the old illustrated covers. Every guide gets its own photo (picked by its place in
// the registry, so the hub and the article always show the same one and no photo repeats on /guides).
// Photos only, no video posters, so homepage clips are not reused here. Decorative: the title is right beside
// it. People shown are anonymous stock models.
const S = "/landing/photos/site/";
const P = "/landing/photos/";
const COVERS: [string, number, number][] = [
  [`${S}planning-laptop-and-notepad-card.webp`, 1120, 1400], [`${S}instagram-creator-setting-up-tripod-card.webp`, 1120, 1400],
  [`${S}threads-phone-and-coffee-card.webp`, 1120, 1400], [`${S}orders-packing-boxes-card.webp`, 1120, 1400],
  [`${S}facebook-florist-on-phone-card.webp`, 1120, 1400], [`${S}team-around-laptop-card.webp`, 1120, 1400],
  [`${S}tiktok-creator-neon-tripod-card.webp`, 1120, 1400], [`${S}pinterest-photographing-breakfast-card.webp`, 1120, 1400],
  [`${S}bluesky-laptop-at-outdoor-cafe-card.webp`, 1120, 1400], [`${S}google-business-owners-open-sign-card.webp`, 1120, 1400],
  [`${S}instagram-mounting-phone-on-tripod-card.webp`, 1120, 1400], [`${S}threads-phone-on-balcony-card.webp`, 1120, 1400],
  [`${S}facebook-florist-phone-and-tablet-card.webp`, 1120, 1400], [`${S}linkedin-presenting-to-team.webp`, 1800, 1202],
  [`${P}replying-at-desk.webp`, 1800, 1200], [`${P}team-at-laptop.webp`, 1600, 1053],
  [`${P}baker-boxing-order.webp`, 1200, 800], [`${P}photo-coach.webp`, 1120, 1400],
  [`${P}photo-online-shop.webp`, 1120, 1400], [`${P}photo-restaurant.webp`, 1120, 1400],
  [`${P}photo-agency.webp`, 1120, 1400], [`${P}photo-real-estate.webp`, 1120, 1400],
  [`${P}photo-shop-owner.webp`, 1120, 1400], [`${P}net-tiktok.webp`, 1600, 1067],
  [`${P}net-pinterest.webp`, 1600, 1067], [`${P}net-youtube.webp`, 1600, 900],
];

const hash = (title: string) => [...title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

export function GuideCover({ title, category, large, priority }: { title: string; category: string; tone?: number; large?: boolean; priority?: boolean }) {
  const i = GUIDES.findIndex((x) => x.h1 === title);
  const [src, w, h] = COVERS[(i >= 0 ? i : hash(title)) % COVERS.length];
  return (
    <div className={`${g.coverCard}${large ? ` ${g.coverLarge}` : ""}`} aria-hidden="true">
      <Image src={src} width={w} height={h} alt="" sizes={large ? "(max-width: 899px) 92vw, 640px" : "(max-width: 640px) 92vw, 420px"} {...(priority ? { priority: true } : { loading: "lazy" as const })} />
      <span className={g.coverEyebrow}>{category}</span>
    </div>
  );
}
