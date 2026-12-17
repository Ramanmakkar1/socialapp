import Image from "next/image";
import g from "./guides.module.css";

// Cover for a guide (2026-12-17 rebrand): a real photo from the site's library with the category as a small
// white pill, instead of the old illustrated covers. The photo is picked from the title so a guide always
// gets the same one. Decorative: the title is right beside it. People shown are anonymous stock models.
const COVERS: [string, number, number][] = [
  ["/landing/photos/replying-at-desk.webp", 1800, 1200], ["/landing/photos/team-at-laptop.webp", 1600, 1053],
  ["/landing/photos/net-youtube.webp", 1600, 900], ["/landing/photos/net-pinterest.webp", 1600, 1067],
  ["/landing/photos/net-tiktok.webp", 1600, 1067], ["/landing/photos/baker-boxing-order.webp", 1200, 800],
  ["/landing/video/planning-at-desk-poster.webp", 1280, 960], ["/landing/video/posting-from-sofa-poster.webp", 1280, 960],
  ["/landing/video/packing-orders-laptop-poster.webp", 1280, 720], ["/landing/video/creator-filming-at-home-poster.webp", 1440, 810],
  ["/landing/video/smiling-at-phone-poster.webp", 1280, 960], ["/landing/video/shop-owner-pleased-phone-poster.webp", 1280, 960],
  ["/landing/video/hands-replying-on-phone-poster.webp", 1280, 720],
];

export function GuideCover({ title, category, large, priority }: { title: string; category: string; tone?: number; large?: boolean; priority?: boolean }) {
  const [src, w, h] = COVERS[[...title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % COVERS.length];
  return (
    <div className={`${g.coverCard}${large ? ` ${g.coverLarge}` : ""}`} aria-hidden="true">
      <Image src={src} width={w} height={h} alt="" sizes={large ? "(max-width: 899px) 92vw, 640px" : "(max-width: 640px) 92vw, 360px"} {...(priority ? { priority: true } : { loading: "lazy" as const })} />
      <span className={g.coverEyebrow}>{category}</span>
    </div>
  );
}
