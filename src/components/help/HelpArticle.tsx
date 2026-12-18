import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, Info, Lightbulb, TriangleAlert } from "lucide-react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import type { Media } from "@/components/site/media";
import { SiteCta } from "./SiteCta";
import h from "./help.module.css";

// One layout for every help article (2026-12-18): a short media hero (photo or clip by topic + the matching
// product mock), the article centred at a reading measure with a sticky "On this page" list built from its own
// section headings, numbered step cards, checklist and callout cards, the homepage FAQ, related articles as a
// card grid and the dark closing panel. Pages pass their own words; nothing here adds or rewrites copy.

/** Plain text of a heading, for the table of contents and the section id. */
export function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}
export const slugOf = (text: string) => text.toLowerCase().replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

type SectionProps = { title: ReactNode; id?: string; children: ReactNode };

/** One article section: an h2 (anchored) and its content. */
export function HelpSection({ title, id, children }: SectionProps) {
  return (
    <section className={h.section} id={id ?? slugOf(textOf(title))}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** "What you need"-style list as a checklist card. Children are the original <li> items. */
export function HelpChecklist({ children }: { children: ReactNode }) {
  return (
    <ul className={h.checks}>
      {Children.map(children, (li) =>
        isValidElement(li) ? (
          <li className={h.checkItem}>
            <span className={h.checkIcon} aria-hidden="true"><Check width={14} height={14} strokeWidth={2.6} /></span>
            <span>{(li.props as { children?: ReactNode }).children}</span>
          </li>
        ) : li,
      )}
    </ul>
  );
}

export type HelpStep = { name: ReactNode; body: ReactNode };

/** Numbered step cards. Heading text stays "Step N: name"; `ids` keeps the step-N anchors. */
export function HelpSteps({ steps, ids = true }: { steps: HelpStep[]; ids?: boolean }) {
  return (
    <ol className={h.steps}>
      {steps.map((st, i) => (
        <li key={i} id={ids ? `step-${i + 1}` : undefined} className={h.step}>
          <span className={h.stepNum} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
          <div className={h.stepBody}>
            <h3>Step {i + 1}: {st.name}</h3>
            <p>{st.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A tip, warning or note as a soft card with an icon. */
export function HelpCallout({ tone = "note", children }: { tone?: "note" | "tip" | "warn"; children: ReactNode }) {
  const Icon = tone === "tip" ? Lightbulb : tone === "warn" ? TriangleAlert : Info;
  return (
    <div className={`${h.callout} ${h[tone]}`}>
      <span className={h.calloutIcon} aria-hidden="true"><Icon width={18} height={18} /></span>
      <div className={h.calloutBody}>{children}</div>
    </div>
  );
}

/** A list of short tips or ideas as a two-column card grid. Children are the original <li> items. */
export function HelpCards({ children }: { children: ReactNode }) {
  return <ul className={h.cards}>{children}</ul>;
}

/** Wraps an existing <table> so it reads as a homepage comparison card. */
export function HelpTable({ children }: { children: ReactNode }) {
  return <div className={h.table}>{children}</div>;
}

const kindOf = (href: string) =>
  href.startsWith("/help") ? "Help" : href.startsWith("/guides") ? "Guide" : href.startsWith("/tools") ? "Free tool" : "Poskoo";

/** Columns for a card grid so the last row is never a lone card: 4 → 4, 6 → 3, 7 → 4, 5 → 3. */
export const gridCols = (n: number) => (n <= 4 ? n : n % 4 === 0 || n % 4 === 3 ? 4 : 3);

export function HelpRelated({ title = "Related guides", items, id = "related" }: { title?: ReactNode; items: { href: string; label: ReactNode }[]; id?: string }) {
  return (
    <section className={h.relSection} id={id}>
      <div className="wrap">
        <h2 className={h.relTitle}>{title}</h2>
        <ul className={h.relGrid} style={{ ["--cols" as string]: gridCols(items.length) }}>
          {items.map((r) => (
            <li key={r.href}>
              <Link className={h.relCard} href={r.href}>
                <span className={h.relKind}>{kindOf(r.href)}</span>
                <span className={h.relLabel}>{r.label}</span>
                <span className={h.relGo} aria-hidden="true"><ArrowRight width={18} height={18} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function HelpFaq({ faqs, title = "FAQ", eyebrow = "Questions" }: { faqs: { q: string; a: ReactNode }[]; title?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <section id="faq" className={h.faqSection}>
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <div className="faq">
          {faqs.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export type TocItem = { id: string; label: string };

export function Toc({ items }: { items: TocItem[] }) {
  if (items.length < 2) return null;
  const list = (
    <ol>
      {items.map((t) => (
        <li key={t.id}><a href={`#${t.id}`}>{t.label}</a></li>
      ))}
    </ol>
  );
  return (
    <>
      <nav className={h.toc} aria-label="On this page">
        <p className={h.tocTitle}>On this page</p>
        {list}
      </nav>
      <details className={h.tocMobile}>
        <summary>On this page</summary>
        {list}
      </details>
    </>
  );
}

export function HelpArticle({
  breadcrumbs,
  jsonLd,
  eyebrow = "Guide",
  title,
  lede,
  intro,
  media,
  mock,
  faqs,
  faqTitle,
  related,
  relatedTitle,
  footnote,
  ctaId,
  ctaTitle,
  ctaText,
  children,
}: {
  breadcrumbs: { name: string; path: string }[];
  jsonLd: object[];
  eyebrow?: ReactNode;
  title: ReactNode;
  /** The first hero paragraph (content of the <p className="lede">). */
  lede: ReactNode;
  /** Further hero paragraphs: shown as a summary card at the top of the article. Pass <p> elements. */
  intro?: ReactNode;
  media: Media;
  mock?: ReactNode;
  faqs?: { q: string; a: ReactNode }[];
  faqTitle?: ReactNode;
  related?: { href: string; label: ReactNode }[];
  relatedTitle?: ReactNode;
  /** Closing line (e.g. "New to Poskoo? Create a free account…"). */
  footnote?: ReactNode;
  ctaId: string;
  ctaTitle?: ReactNode;
  ctaText?: ReactNode;
  children: ReactNode;
}) {
  const toc: TocItem[] = [];
  Children.forEach(children, (c) => {
    if (isValidElement(c) && c.type === HelpSection) {
      const p = (c as ReactElement<SectionProps>).props;
      const label = textOf(p.title);
      toc.push({ id: p.id ?? slugOf(label), label });
    }
  });
  if (faqs?.length) toc.push({ id: "faq", label: textOf(faqTitle ?? "FAQ") });
  if (related?.length) toc.push({ id: "related", label: textOf(relatedTitle ?? "Related guides") });

  return (
    <PublicShell className={s.sched} breadcrumbs={breadcrumbs}>
      {jsonLd.map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      ))}
      <header className={`hero ${h.hero}`}>
        <div className={s.heroText}>
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="lede">{lede}</p>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={media} mock={mock} />
        </div>
      </header>

      <section className={h.body}>
        <div className="wrap">
          <div className={h.layout}>
            <aside className={h.rail}><Toc items={toc} /></aside>
            <article className={h.article}>
              {intro ? <div className={h.intro}>{intro}</div> : null}
              {children}
            </article>
          </div>
        </div>
      </section>

      {faqs?.length ? <HelpFaq faqs={faqs} title={faqTitle} /> : null}
      {related?.length ? <HelpRelated items={related} title={relatedTitle} /> : null}
      {footnote ? (
        <div className="wrap">
          <p className={h.footnote}>{footnote}</p>
        </div>
      ) : null}
      <SiteCta id={ctaId} title={ctaTitle} text={ctaText} />
    </PublicShell>
  );
}
