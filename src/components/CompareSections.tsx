import type { ReactNode } from "react";
import s from "./site.module.css";
import c from "./compare/compare.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import type { Media } from "@/components/site/media";
import { MockConnect, MockKeyword, MockQueue } from "@/components/home/HomeMocks";
import { CompareSteps } from "@/components/compare/ComparePage";

// Shared sections for the competitor alternative pages, styled like the rest of
// the site (eyebrow + heading, then cards/steps), so every page reads the same.

const Badge = () => (
  <span className={s.stayBadge} aria-hidden="true">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  </span>
);

/**
 * "Who should stay on X": an honest note as a card, not a bare paragraph. With `media` (comparison pages) it
 * becomes a photo-and-text row: the picture on one side, the heading and the card on the other.
 */
export function StaySection({ name, title, children, media }: { name: string; title?: string; children: ReactNode; media?: Media }) {
  if (media) {
    return (
      <section>
        <div className={`wrap split ipRow ${c.row} ${c.rowFlip}`}>
          <MediaBlock media={media} className={c.rowMedia} />
          <div className={`copy ${c.rowCopy}`}>
            <p className="eyebrow">Honest take</p>
            <h2>{title ?? `Who should stay on ${name}`}</h2>
            <div className={`${s.stayCard} ${c.stayCard}`}>
              <Badge />
              <p className={s.stayText}>{children}</p>
            </div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section style={{ paddingTop: 20 }}>
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">Honest take</p>
          <h2>{title ?? `Who should stay on ${name}`}</h2>
        </div>
        <div className={s.stayCard}>
          <Badge />
          <p className={s.stayText}>{children}</p>
        </div>
      </div>
    </section>
  );
}

/** "How to switch": the homepage steps panel, one mock-up per step (connect, rebuild the queue, the DM rule). */
export function SwitchSteps({ steps, title = "How to switch in 10 minutes" }: { steps: { title: string; text: string }[]; title?: string }) {
  return <CompareSteps eyebrow="Switching" title={title} steps={steps} mocks={[<MockConnect key="c" />, <MockQueue key="q" />, <MockKeyword key="k" />]} />;
}
