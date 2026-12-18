import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { HelpSection, Toc, slugOf, textOf, type TocItem } from "@/components/help/HelpArticle";
import h from "@/components/help/help.module.css";
import l from "./legal.module.css";

// One layout for /privacy, /terms and /data-deletion (2026-12-18): a short text header (no visual), the page in a
// readable centred column with a sticky "On this page" list built from its LegalSection headings. Pages keep
// their own breadcrumb nav, JSON-LD and words.
export const LegalSection = HelpSection;

export function LegalPage({
  crumbs,
  jsonLd,
  eyebrow = "Legal",
  title,
  meta,
  intro,
  children,
}: {
  /** The page's own breadcrumb <nav>. */
  crumbs: ReactNode;
  /** Serialized JSON-LD, exactly as the page produced it before. */
  jsonLd: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  /** A line under the title, e.g. "Last updated: …". */
  meta?: ReactNode;
  /** Paragraphs before the first section. */
  intro?: ReactNode;
  children: ReactNode;
}) {
  const toc: TocItem[] = [];
  Children.forEach(children, (c) => {
    if (isValidElement(c) && c.type === HelpSection) {
      const p = (c as ReactElement<{ title: ReactNode; id?: string }>).props;
      const label = textOf(p.title);
      toc.push({ id: p.id ?? slugOf(label), label });
    }
  });
  return (
    <PublicShell className={s.sched}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      {crumbs}
      <header className={l.head}>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {meta ? <p className={l.meta}>{meta}</p> : null}
      </header>
      <section className={h.body}>
        <div className="wrap">
          <div className={h.layout}>
            <aside className={h.rail}><Toc items={toc} /></aside>
            <article className={`${h.article} ${l.article}`}>
              {intro ? <div className={l.intro}>{intro}</div> : null}
              {children}
            </article>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
