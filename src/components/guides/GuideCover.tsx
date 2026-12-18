import Image from "next/image";
import { GUIDES } from "@/content/guides/registry";
import type { Photo } from "@/components/site/media";
import { guidePhoto } from "./guidePhotos";
import g from "./guides.module.css";

// Photo cover for a guide card (2026-12-18): the guide's own photo (guidePhotos.ts, the same one as its article
// hero) with the category as a small white pill. Decorative: the title is right beside it.
export function GuideCover({ slug, title, photo, category, large, priority }: { slug?: string; title?: string; photo?: Photo; category: string; large?: boolean; priority?: boolean }) {
  const p = photo ?? guidePhoto(slug ?? GUIDES.find((x) => x.h1 === title)?.slug ?? "");
  return (
    <div className={`${g.coverCard}${large ? ` ${g.coverLarge}` : ""}`} aria-hidden="true">
      <Image src={`/landing/photos/${p.name}.webp`} width={p.w} height={p.h} alt="" sizes={large ? "(max-width: 899px) 92vw, 760px" : "(max-width: 640px) 92vw, 440px"} {...(priority ? { priority: true } : { loading: "lazy" as const })} />
      <span className={g.coverEyebrow}>{category}</span>
    </div>
  );
}
