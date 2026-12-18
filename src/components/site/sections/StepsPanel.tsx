import type { ReactNode } from "react";
import { SectionHead } from "./parts";

export type Step = { art?: ReactNode; title: ReactNode; text?: ReactNode; /** Extra content under the text (a link, a note). */ extra?: ReactNode };

/**
 * The homepage "How it works" panel: a beige-to-mint rounded panel with numbered white step cards (01, 02, 03),
 * each with a mock-up on a tinted visual area and arrow connectors between cards on desktop.
 * Works with 2 to 4 steps (connectors are hidden from 5).
 */
export function StepsPanel({ id, eyebrow, title, lede, steps, label = "Step", after }: {
  id?: string; eyebrow?: ReactNode; title?: ReactNode; lede?: ReactNode; steps: Step[];
  /** Word in the small step tag ("Step 1"). */
  label?: string;
  after?: ReactNode;
}) {
  return (
    <section id={id} className="howSection ipPanel ipGrad">
      <div className="wrap">
        <SectionHead eyebrow={eyebrow} title={title} lede={lede} />
        <div className="howGrid">
          {steps.map((st, i) => (
            <article key={i} className="howStep">
              {st.art ? <div className="howArt">{st.art}</div> : null}
              <span className="howHead"><span className="howNum" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><span className="howNo">{label} {i + 1}</span></span>
              <h3>{st.title}</h3>
              {st.text ? <p>{st.text}</p> : null}
              {st.extra}
            </article>
          ))}
        </div>
        {after}
      </div>
    </section>
  );
}
