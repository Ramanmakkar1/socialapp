import { BrandLogo } from "@/components/BrandLogo";
import g from "./guides.module.css";

// Branded cover card for a guide (2026-12-17 rebrand): the category as a red eyebrow, the title in the heading
// face and a small Instagram mark on a soft panel. Replaces the illustrated covers on the page; the cover
// image files are still used for social previews and structured data.
export function GuideCover({ title, category, tone = 0, large }: { title: string; category: string; tone?: number; large?: boolean }) {
  return (
    <div className={`${g.coverCard} ${g[`coverTone${tone % 3}`]}${large ? ` ${g.coverLarge}` : ""}`} aria-hidden="true">
      <span className={g.coverEyebrow}>{category}</span>
      <span className={g.coverTitle}>{title}</span>
      <span className={g.coverMark}><BrandLogo id="instagram" size={18} />Poskoo guide</span>
    </div>
  );
}
