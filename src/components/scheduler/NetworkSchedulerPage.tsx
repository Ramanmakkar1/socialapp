// One layout for every network scheduler page (WP2, 2026-12-18), modelled on /instagram-scheduler and the
// homepage: hero with the network's footage and its own post mock-up, a footage bento for the features, the
// numbered steps panel, photo-and-text rows with checklist cards, the comparison table, tall footage tiles,
// a tidy "Keep exploring" list for the tool links, the homepage FAQ and the dark final panel.
// Pages pass their own copy (unchanged words, links and ids); the pictures and mock-ups per network come
// from ./networks.tsx, so no page shows the same clip or mock-up twice.
import Image from "next/image";
import type { ReactNode } from "react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { LoopVideo } from "@/components/home/LoopVideo";
import { MediaBlock } from "@/components/site/MediaBlock";
import type { Media } from "@/components/site/media";
import { ldJson } from "@/lib/tool-schema";
import { NETWORK_VISUALS, type NetworkKey } from "./networks";
import c from "./scheduler.module.css";

export type SchedFeature = { no?: string; title: string; text: ReactNode; soon?: ReactNode };
export type SchedStep = { n: string; title: string; text: ReactNode };
export type SchedFaq = { q: string; a: string };
/** A copy row: a heading with paragraphs (`body`) and/or numbered items, set beside a photo. */
export type SchedRow = { eyebrow?: ReactNode; title: ReactNode; body?: ReactNode; items?: SchedFeature[]; beforeSteps?: boolean; id?: string };
export type SchedTable = { eyebrow?: ReactNode; title: ReactNode; intro?: ReactNode; head: ReactNode[]; rows: ReactNode[][]; after?: ReactNode };

export type NetworkSchedulerProps = {
  network: NetworkKey;
  breadcrumbs: { name: string; path: string }[];
  jsonLd: object[];
  hero: { pill?: ReactNode; eyebrow?: ReactNode; title: ReactNode; lede: ReactNode; actions: ReactNode; fine?: ReactNode; note?: ReactNode };
  features: { eyebrow: ReactNode; title: ReactNode; intro?: ReactNode; items: SchedFeature[]; links?: ReactNode[] };
  steps: { eyebrow: ReactNode; title: ReactNode; items: SchedStep[]; after?: ReactNode };
  rows?: SchedRow[];
  table?: SchedTable;
  /** Three short lines already on the page (feature list), shown on the tall footage tiles. */
  tall: [string, string, string];
  faq: { eyebrow: ReactNode; title: ReactNode; items: SchedFaq[]; links?: ReactNode[] };
  cta: { title: ReactNode; text: ReactNode; actions: ReactNode; alt: string };
};

const nbsp = (t: string) => t.replace(/-/g, "\u2011");

export function OkSymbol() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true"><defs>
      <symbol id="sched-ok" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--green)" /><path d="M5 9.3l2.6 2.5L13 6.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></symbol>
    </defs></svg>
  );
}
export const Ok = () => <svg width="18" height="18" aria-hidden="true"><use href="#sched-ok" /></svg>;

/** Footage or a photo filling its box (big bento tiles, tall tiles). */
export function Footage({ media, sizes = "(max-width: 760px) 92vw, 46vw" }: { media: Media; sizes?: string }) {
  if (media.kind === "clip") return <LoopVideo name={media.name} width={media.w} height={media.h} />;
  return (
    <div className="ipVid" aria-hidden="true">
      <Image src={`/landing/photos/${media.name}.webp`} width={media.w} height={media.h} sizes={sizes} alt="" loading="lazy" />
    </div>
  );
}

/** The original sentences that carry the tool and guide links, set as a tidy list instead of a paragraph. */
export function KeepExploring({ items, label = "Keep exploring" }: { items: ReactNode[]; label?: string }) {
  return (
    <nav className={c.linksWrap} aria-label={label}>
      <ul className={items.length < 4 ? `${c.links} ${c.linksOne}` : c.links}>
        {items.map((it, i) => <li key={i}><span aria-hidden="true">→</span><span>{it}</span></li>)}
      </ul>
    </nav>
  );
}

export function SchedRowSection({ row, media, mock, flip }: { row: SchedRow; media: Media; mock?: ReactNode; flip?: boolean }) {
  return (
    <section id={row.id}>
      <div className={`wrap split ipRow${flip ? ` ${c.rowFlip}` : ""}`}>
        <MediaBlock media={media} mock={mock} />
        <div className={`copy ${c.rowCopy}`}>
          {row.eyebrow ? <p className="eyebrow">{row.eyebrow}</p> : null}
          <h2>{row.title}</h2>
          {row.body}
          {row.items?.length ? (
            <ul className={c.checks}>
              {row.items.map((it) => (
                <li key={it.title}><Ok /><div>{it.no ? <span className={c.itemNo}>{it.no}</span> : null}<h3>{it.title}</h3>{it.text}</div></li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function SchedTableSection({ table }: { table: SchedTable }) {
  return (
    <section>
      <div className="wrap">
        <div className="head">
          {table.eyebrow ? <p className="eyebrow">{table.eyebrow}</p> : null}
          <h2>{table.title}</h2>
          {table.intro}
        </div>
        <div className="cmpWrap">
          <table className="cmpTable">
            <thead><tr>{table.head.map((h, i) => <th key={i} scope="col" className={i === table.head.length - 1 ? "cmpPop" : undefined}>{h}</th>)}</tr></thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>{r.map((cell, j) => j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j} className={j === r.length - 1 ? "cmpPop" : undefined}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        {table.after ? <div className={c.note}><p className="small">{table.after}</p></div> : null}
      </div>
    </section>
  );
}

export function SchedFaqSection({ faq }: { faq: NetworkSchedulerProps["faq"] }) {
  return (
    <section>
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">{faq.eyebrow}</p>
          <h2>{faq.title}</h2>
        </div>
        <div className="faq">
          {faq.items.map((f, i) => (
            <details key={f.q} open={i === 0}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
      {/* Outside the FAQ grid: the sticky FAQ heading must not slide over this list. */}
      {faq.links?.length ? <div className="wrap">{faq.links.length === 1 ? <div className={c.note}><p className="small">{faq.links[0]}</p></div> : <KeepExploring items={faq.links} label="Guides and free tools" />}</div> : null}
    </section>
  );
}

export function SchedCta({ cta }: { cta: NetworkSchedulerProps["cta"] }) {
  return (
    <section>
      <div className="wrap">
        <div className="cta">
          <div className="ctaCopy">
            <h2>{cta.title}</h2>
            <p>{cta.text}</p>
            <div className="ctas">{cta.actions}</div>
          </div>
          <Image sizes="(max-width: 960px) 100vw, 50vw" src="/landing/card-leads.webp" width={900} height={900} loading="lazy" alt={cta.alt} />
        </div>
      </div>
    </section>
  );
}

export function TallTiles({ media, captions, label }: { media: Media[]; captions: string[]; label: string }) {
  return (
    <section aria-label={label}>
      <div className="wrap">
        <ul className="ipTall">
          {captions.map((cap, i) => <li key={cap}><Footage media={media[i]} sizes="(max-width: 760px) 76vw, 31vw" /><p>{cap}</p></li>)}
        </ul>
      </div>
    </section>
  );
}

export function NetworkSchedulerPage(p: NetworkSchedulerProps) {
  const v = NETWORK_VISUALS[p.network];
  const feats = p.features.items;
  const bigCount = feats.length >= 4 ? 2 : 1;
  const rows = p.rows ?? [];
  const before = rows.filter((r) => r.beforeSteps);
  const after = rows.filter((r) => !r.beforeSteps);
  let rowIdx = 0;
  const renderRow = (row: SchedRow) => {
    const i = rowIdx++;
    return <SchedRowSection key={i} row={row} media={v.rows[i % v.rows.length]} mock={v.rowMocks[i]} flip={i % 2 === 1} />;
  };
  return (
    <PublicShell className={s.sched} breadcrumbs={p.breadcrumbs}>
      {p.jsonLd.map((data, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />
      ))}
      <OkSymbol />

      <header className="hero">
        <div className={s.heroText}>
          {p.hero.pill ? <span className="pill">{p.hero.pill}</span> : null}
          {p.hero.eyebrow ? <p className="eyebrow">{p.hero.eyebrow}</p> : null}
          <h1>{p.hero.title}</h1>
          {p.hero.lede}
          <div className="ctas">{p.hero.actions}</div>
          {p.hero.fine ? <p className="heroFine schedFine"><Ok />{p.hero.fine}</p> : null}
          {p.hero.note}
        </div>
        <div className="hero-art">
          <MediaBlock priority media={v.hero} mock={v.heroMock} />
        </div>
      </header>

      <section id="features">
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">{p.features.eyebrow}</p>
            <h2>{p.features.title}</h2>
            {p.features.intro}
          </div>
          <div className={`ipBento ${c.bento}`} data-n={feats.length}>
            {feats.map((f, i) => i < bigCount ? (
              <article key={f.title} className="ipTile ipTileBig">
                <Footage media={v.big[i]} />
                <div className="ipTileMock">{v.featureMocks[i]}</div>
                <div className="ipTileCap">{f.no ? <span className={c.capNo}>{f.no}</span> : null}<h3>{nbsp(f.title)}{f.soon}</h3><p>{f.text}</p></div>
              </article>
            ) : (
              <article key={f.title} className={`ipTile${["", " ipTileDark", " ipTileMint", " ipTileSoft"][(i - bigCount) % 4]}`}>
                <div className="ipTileArt">{v.featureMocks[i]}</div>
                {f.no ? <span className={c.no}>{f.no}</span> : null}
                <h3>{nbsp(f.title)}{f.soon}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
          {p.features.links?.length ? (p.features.links.length === 1 ? <div className={c.note}><p className="small">{p.features.links[0]}</p></div> : <KeepExploring items={p.features.links} />) : null}
        </div>
      </section>

      {before.map(renderRow)}

      <section id="how-it-works" className="howSection ipPanel ipGrad">
        <div className="wrap">
          <div className="head"><p className="eyebrow">{p.steps.eyebrow}</p><h2>{p.steps.title}</h2></div>
          <div className="howGrid">
            {p.steps.items.map((st, i) => (
              <article key={st.n} className="howStep">
                <div className="howArt">{v.stepMocks[i]}</div>
                <span className="howHead"><span className="howNum" aria-hidden="true">0{st.n}</span><span className="howNo">Step {st.n}</span></span>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </article>
            ))}
          </div>
          {p.steps.after ? <div className={c.note}><p className="small">{p.steps.after}</p></div> : null}
        </div>
      </section>

      {after.map(renderRow)}

      {p.table ? <SchedTableSection table={p.table} /> : null}

      <TallTiles media={v.tall} captions={p.tall} label={`${v.net.name} scheduling at work`} />

      <SchedFaqSection faq={p.faq} />

      <SchedCta cta={p.cta} />
    </PublicShell>
  );
}
