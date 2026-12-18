import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { LoopVideo } from "@/components/home/LoopVideo";
import type { Media } from "@/components/site/media";

/** A link shown as a pill. `label` is the exact anchor text. */
export type SectionLink = { href: string; label: ReactNode };

/** The homepage's thin check mark (the `#ipOk` symbol), inline so it works on any page. */
export function CheckIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3.5 9.6l3.4 3.3L14.5 5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A photo or a looping clip filling its box (the box sets the aspect ratio through CSS). */
export function MediaFill({ media, sizes = "(max-width: 960px) 94vw, 50vw", priority }: { media: Media; sizes?: string; priority?: boolean }) {
  if (media.kind === "clip") return <LoopVideo name={media.name} width={media.w} height={media.h} />;
  return (
    <div className="ipVid">
      <Image src={`/landing/photos/${media.name}.webp`} width={media.w} height={media.h} sizes={sizes} alt={media.alt} {...(priority ? { priority: true } : { loading: "lazy" as const })} />
    </div>
  );
}

/** Pill link (internal links use next/link). */
export function PillLink({ href, label, className = "go" }: SectionLink & { className?: string }) {
  return /^(https?:|mailto:)/.test(href) ? <a className={className} href={href}>{label}</a> : <Link className={className} href={href}>{label}</Link>;
}

/** Section heading block in the homepage style: eyebrow, h2, optional lede. */
export function SectionHead({ eyebrow, title, lede, id, left }: { eyebrow?: ReactNode; title?: ReactNode; lede?: ReactNode; id?: string; left?: boolean }) {
  if (!eyebrow && !title && !lede) return null;
  return (
    <div className={left ? "head ipHeadLeft" : "head"}>
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      {title ? <h2 id={id}>{title}</h2> : null}
      {lede ? <p>{lede}</p> : null}
    </div>
  );
}
