import type { ReactNode } from "react";
import type { Media } from "@/components/site/media";
import { ChecklistCards } from "./ChecklistCards";
import { PillLinks } from "./PillLinks";
import { MediaFill, PillLink, SectionHead, type SectionLink } from "./parts";

export type MediaRowItem = {
  media: Media;
  /** Mock-up floating over the picture's corner. */
  mock?: ReactNode;
  /** Small red label above the title, e.g. "01 / Schedule". */
  tag?: ReactNode;
  title: ReactNode;
  /** Paragraph(s). A string or node renders in a <p>; pass an array for several paragraphs. */
  text?: ReactNode | ReactNode[];
  /** Checklist lines rendered as check cards. */
  checks?: ReactNode[];
  /** Secondary links as a row of pills (anchor text kept). */
  links?: SectionLink[];
  /** One dark pill call to action. */
  cta?: SectionLink;
  /** Anything else under the copy (chips, a table, a details block). */
  extra?: ReactNode;
  /** Heading level of the row title (default 3; use 2 when the row is its own section). */
  level?: 2 | 3;
};

/**
 * The homepage "three jobs" rows: footage or a photo on one side with a mock-up floating over the corner, copy
 * on the other (tag, title, text, checklist cards, pill links, one dark pill button). Rows alternate sides.
 * Use one item for a single photo-and-text row.
 */
export function MediaRow({ id, eyebrow, title, lede, items, flip }: {
  id?: string; eyebrow?: ReactNode; title?: ReactNode; lede?: ReactNode;
  items: MediaRowItem[];
  /** Start with the picture on the right. */
  flip?: boolean;
}) {
  return (
    <section id={id} className="ipSecRows"><div className="wrap">
      <SectionHead eyebrow={eyebrow} title={title} lede={lede} />
      <div className={flip ? "ipJobs secRows secFlip" : "ipJobs secRows"}>
        {items.map((it, i) => {
          const H = it.level === 2 ? "h2" : "h3";
          const paras = Array.isArray(it.text) ? it.text : it.text ? [it.text] : [];
          return (
            <article key={i} className="ipJob">
              <div className="ipJobMedia">
                <MediaFill media={it.media} />
                {it.mock ? <div className="ipJobMock">{it.mock}</div> : null}
              </div>
              <div className="ipJobCopy">
                {it.tag ? <span className="no">{it.tag}</span> : null}
                <H>{it.title}</H>
                {paras.map((p, j) => <p key={j}>{p}</p>)}
                {it.checks?.length ? <ChecklistCards items={it.checks} /> : null}
                {it.links?.length ? <PillLinks links={it.links} /> : null}
                {it.extra}
                {it.cta ? <PillLink className="go ipJobCta" {...it.cta} /> : null}
              </div>
            </article>
          );
        })}
      </div>
    </div></section>
  );
}
