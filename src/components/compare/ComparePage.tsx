import Link from "next/link";
import type { ReactNode } from "react";
import PublicShell from "@/components/PublicShell";
import { CompareAlternativesNav, type ComparePageKey } from "@/components/CompareAlternativesNav";
import { CompareNote } from "@/components/CompareNote";
import { MediaBlock } from "@/components/site/MediaBlock";
import { FinalCta } from "@/components/site/FinalCta";
import { ALTERNATIVE_MEDIA, type Media } from "@/components/site/media";
import { MockVersus } from "@/components/home/HomeMocks";
import s from "@/components/site.module.css";
import c from "./compare.module.css";

// Shared layout of the competitor "<tool> alternative" pages (2026-12-18 redesign), in the homepage's vocabulary:
// photo hero with the "Poskoo vs <tool>" card, an at-a-glance row of checklist cards, the comparison table,
// page-specific rows (photo + steps, honest take, switch steps) passed as children, related comparisons as
// pills and cards, the homepage FAQ and the dark final panel. Pages keep their own words, ids and JSON-LD.

export type Faq = { q: string; a: ReactNode };
type Card = { no: string; title: string; text: ReactNode };

const Tick = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/** One comparison-table value: "Yes" and "No" get a mark, "Check their site" style notes read quieter. */
export function CompareCell({ v }: { v: ReactNode }) {
  if (v === "Yes") return <span className={c.yes}><span className={c.yesMark}><Tick /></span>Yes</span>;
  if (v === "No") return <span className={c.no}><span className={c.noMark} aria-hidden="true">–</span>No</span>;
  if (typeof v === "string" && /^(Check their site|Check the provider|Not listed|Not available|Check Meta|See their site)/i.test(v)) return <span className={c.muted}>{v}</span>;
  if (typeof v === "string" && /launching soon|coming soon/i.test(v)) return <span className={c.soon}>{v}</span>;
  return <>{v}</>;
}

/**
 * Comparison table in the site's table style: the Poskoo column highlighted, a header that sticks under the
 * nav while you scroll, and (through StackTables) one card per row on phones.
 */
export function CompareTable({ head, labels, rows, oursCol = 1, oursRow, plain }: {
  head: ReactNode[];
  /** Phone-card labels for headers that are not plain text (links). */
  labels?: string[];
  rows: ReactNode[][];
  /** Column index of Poskoo (-1 for none). */
  oursCol?: number;
  /** Highlight whole rows instead (plans tables). */
  oursRow?: (row: ReactNode[], i: number) => boolean;
  /** Show values as they are (no Yes/No marks). */
  plain?: boolean;
}) {
  const lab = head.map((h, i) => labels?.[i] ?? (typeof h === "string" ? h : undefined));
  return (
    <div className={c.tableCard}>
      <table className={`${c.table} ${s.stack}`}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={i === oursCol ? `${c.ours} ${s.oursCol}` : undefined}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => {
            const hl = oursRow?.(row, r);
            return (
              <tr key={r} className={hl ? c.oursRow : undefined}>
                {row.map((v, i) => i === 0 ? (
                  <th key={i} scope="row" className={hl ? s.oursCol : undefined}>{v}</th>
                ) : (
                  <td key={i} data-label={lab[i]} className={i === oursCol ? `${c.ours} ${s.oursCol}` : undefined}>{plain ? v : <CompareCell v={v} />}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "Why switch": the page's reasons as a row of checklist cards (dark, mint, beige), not pale text boxes. */
export function CompareGlance({ eyebrow = "Why switch", title, cards, after }: { eyebrow?: string; title: ReactNode; cards: Card[]; after?: ReactNode }) {
  return (
    <section>
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <ul className={c.glance}>
          {cards.map((card) => (
            <li key={card.title} className={c.glanceCard}>
              <span className={c.glanceTop}>
                <span className={c.glanceTick}><Tick /></span>
                <span className={c.glanceNo}>{card.no}</span>
              </span>
              <h3>{card.title.replace(/-/g, "\u2011")}</h3>
              <p>{card.text}</p>
            </li>
          ))}
        </ul>
        {after ? <div className={c.after}>{after}</div> : null}
      </div>
    </section>
  );
}

const stepNo = (t: string) => t.match(/^(\d+)\.\s*/)?.[1];

/** A photo-and-text row: footage or a photo with a mock-up, the copy, and numbered point cards. */
export function CompareRow({ eyebrow, title, text, extra, points, media, mock, flip }: {
  eyebrow?: string;
  title: ReactNode;
  text?: ReactNode;
  extra?: ReactNode;
  points?: { title: string; text: ReactNode }[];
  media: Media;
  mock?: ReactNode;
  flip?: boolean;
}) {
  return (
    <section>
      <div className={`wrap split ipRow ${c.row}${flip ? ` ${c.rowFlip}` : ""}`}>
        <MediaBlock media={media} mock={mock} className={c.rowMedia} />
        <div className={`copy ${c.rowCopy}`}>
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h2>{title}</h2>
          {text ? <p>{text}</p> : null}
          {extra ? <p className={c.rowExtra}>{extra}</p> : null}
          {points?.length ? (
            <ol className={c.points}>
              {points.map((p, i) => (
                <li key={p.title}>
                  <span className={c.pointNo} aria-hidden="true">{String(stepNo(p.title) ?? i + 1).padStart(2, "0")}</span>
                  <span className={c.pointBody}><b>{p.title.replace(/^\d+\.\s*/, "")}</b><span>{p.text}</span></span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Numbered steps in the homepage's steps panel (beige to mint), one product mock-up per step. */
export function CompareSteps({ eyebrow, title, steps, mocks, label = (i) => `Step ${i + 1}` }: {
  eyebrow: string;
  title: ReactNode;
  steps: { title: string; text: ReactNode }[];
  mocks: ReactNode[];
  label?: (i: number) => string;
}) {
  return (
    <section className="howSection ipPanel ipGrad">
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <ol className={`howGrid ${c.stepList}`}>
          {steps.map((st, i) => (
            <li key={st.title} className="howStep">
              {mocks[i] ? <div className="howArt">{mocks[i]}</div> : null}
              <span className="howHead"><span className="howNum" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><span className="howNo">{label(i)}</span></span>
              <h3>{st.title.replace(/^\d+\.\s*/, "").replace(/-/g, "\u2011")}</h3>
              <p>{st.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function CompareFaq({ title, items, after }: { title: ReactNode; items: Faq[]; after?: ReactNode }) {
  return (
    <section>
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">Questions</p>
          <h2>{title}</h2>
        </div>
        <div className="faq">
          {items.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
      {after ? <div className={`wrap ${c.after}`}>{after}</div> : null}
    </section>
  );
}

/** Related pages: the page's own links as pills, then every comparison as a card grid. */
export function CompareRelated({ links, current }: { links?: { href: string; label: string }[]; current?: ComparePageKey }) {
  return (
    <section className={c.related}>
      <div className="wrap">
        {links?.length ? (
          <nav className={`relChips ${c.pills}`} aria-label="Related pages">
            {links.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
          </nav>
        ) : null}
        <CompareAlternativesNav current={current} />
      </div>
    </section>
  );
}

export function ComparePage({ slug, nav, versus, media, breadcrumbs, jsonLd, hero, why, compare, faq, cta, links, children }: {
  /** Slug before "-alternative": picks the hero photo. */
  slug: string;
  /** Key of this page in the comparison card grid. */
  nav: ComparePageKey;
  /** Tool name on the "Poskoo vs <tool>" card. */
  versus: string;
  /** Override the hero photo. */
  media?: Media;
  breadcrumbs: { name: string; path: string }[];
  /** Serialized JSON-LD documents, in page order. */
  jsonLd: string[];
  hero: { pill: ReactNode; title: ReactNode; lede: ReactNode };
  why: { eyebrow?: string; title: ReactNode; cards: Card[]; after?: ReactNode };
  compare: { title: ReactNode; intro?: ReactNode; before?: ReactNode; head: ReactNode[]; rows: ReactNode[][]; after?: ReactNode };
  faq: { title: ReactNode; items: Faq[]; after?: ReactNode };
  cta: { title: ReactNode; text: ReactNode };
  /** The page's own related links (shown as pills). */
  links?: { href: string; label: string }[];
  /** Page-specific sections between the table and the related links. */
  children?: ReactNode;
}) {
  const heroMedia = media ?? ALTERNATIVE_MEDIA[slug];
  return (
    <PublicShell className={`${s.sched} ${s.pub} ${c.page}`} breadcrumbs={breadcrumbs}>
      {jsonLd.map((json, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
      ))}

      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">{hero.pill}</span>
          <h1>{hero.title}</h1>
          <p className="lede">{hero.lede}</p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">Start free <span aria-hidden="true">→</span></Link>
            <a className="btn btn-line" href="#compare">Compare features</a>
          </div>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={heroMedia} mock={<MockVersus other={versus} />} />
        </div>
      </header>

      <CompareGlance {...why} />

      <section id="compare">
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Comparison</p>
            <h2>{compare.title}</h2>
            {compare.intro ? <p>{compare.intro}</p> : null}
          </div>
          {compare.before ? <div className={c.before}>{compare.before}</div> : null}
          <CompareTable head={compare.head} rows={compare.rows} />
          <div className={c.note}>
            <CompareNote />
            {compare.after}
          </div>
        </div>
      </section>

      {children}

      <CompareRelated links={links} current={nav} />

      <CompareFaq {...faq} />

      <FinalCta title={cta.title} text={cta.text} />
    </PublicShell>
  );
}
