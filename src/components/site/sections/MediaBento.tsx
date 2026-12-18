import Image from "next/image";
import type { ReactNode } from "react";
import type { Media } from "@/components/site/media";
import { MediaFill, PillLink, SectionHead, type SectionLink } from "./parts";

export type BentoBig = { media: Media; mock?: ReactNode; title: ReactNode; text?: ReactNode; link?: SectionLink };
export type BentoSmall = {
  /** Mock-up shown in the tile's visual area. */
  art?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  /** Whole tile becomes clickable through this link (anchor text unchanged). */
  link?: SectionLink;
  /** "dark" | "mint" | "soft" | "plain" (white), or "photo" with `photo` as the backdrop behind the mock. */
  tone?: "dark" | "mint" | "soft" | "plain" | "photo";
  photo?: { name: string; w: number; h: number };
};

const TONE: Record<NonNullable<BentoSmall["tone"]>, string> = { dark: " ipTileDark", mint: " ipTileMint", soft: " ipTileSoft", plain: "", photo: " ipTilePhoto" };
const AUTO_TONES: NonNullable<BentoSmall["tone"]>[] = ["dark", "mint", "plain", "soft"];

/**
 * The homepage "What you get" bento: two large footage tiles with a floating mock-up card and a caption, then
 * small tiles with a mock each (up to four fill one row on desktop; 2-up on tablets, 1-up on phones).
 * Tones default to dark, mint, white, soft in order, like the homepage.
 */
export function MediaBento({ id, eyebrow, title, lede, big, small = [], after }: {
  id?: string; eyebrow?: ReactNode; title?: ReactNode; lede?: ReactNode;
  big: BentoBig[]; small?: BentoSmall[];
  /** Rendered under the grid (e.g. a PillLinks row). */
  after?: ReactNode;
}) {
  return (
    <section id={id} className="ipSecBento"><div className="wrap">
      <SectionHead eyebrow={eyebrow} title={title} lede={lede} />
      <div className="ipBento">
        {big.map((b, i) => (
          <article key={i} className="ipTile ipTileBig">
            <MediaFill media={b.media} sizes="(max-width: 1100px) 94vw, 50vw" />
            {b.mock ? <div className={i % 2 ? "ipTileMock ipTileMockCard" : "ipTileMock"}>{b.mock}</div> : null}
            <div className="ipTileCap">
              <h3>{b.title}</h3>
              {b.text ? <p>{b.text}</p> : null}
              {b.link ? <PillLink className="bentoLink ipStretch" {...b.link} /> : null}
            </div>
          </article>
        ))}
        {small.map((t, i) => {
          const tone = t.tone ?? AUTO_TONES[i % AUTO_TONES.length];
          return (
            <article key={i} className={`ipTile${TONE[tone]}`}>
              {t.art || t.photo ? (
                <div className="ipTileArt">
                  {tone === "photo" && t.photo ? <Image className="ipTileBg" src={`/landing/photos/${t.photo.name}.webp`} width={t.photo.w} height={t.photo.h} sizes="(max-width: 600px) 92vw, (max-width: 1100px) 46vw, 340px" loading="lazy" alt="" /> : null}
                  {t.art}
                </div>
              ) : null}
              <h3>{t.title}</h3>
              {t.text ? <p>{t.text}</p> : null}
              {t.link ? <PillLink className="bentoLink ipStretch" {...t.link} /> : null}
            </article>
          );
        })}
      </div>
      {after}
    </div></section>
  );
}
