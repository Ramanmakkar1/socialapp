// Homepage-vocabulary sections for the feature, audience and AI-assistant pages (WP4): a footage bento, the
// numbered steps panel, photo-and-text rows, checklist cards, tall footage tiles, related-page chips, the
// homepage FAQ and the dark final panel. Markup and classes follow src/app/instagram-scheduler/page.tsx; the
// few extra rules live in product.module.css. Presentation only: every page passes its own copy.
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { LoopVideo } from "@/components/home/LoopVideo";
import { MediaBlock } from "@/components/site/MediaBlock";
import type { Media } from "@/components/site/media";
import p from "./product.module.css";

/** Footage or photo that fills its box (decorative: the text beside it carries the meaning). */
export function Footage({ media, sizes = "(max-width: 960px) 94vw, 50vw" }: { media: Media; sizes?: string }) {
  if (media.kind === "clip") return <LoopVideo name={media.name} width={media.w} height={media.h} />;
  return (
    <div className="ipVid" aria-hidden="true">
      <Image src={`/landing/photos/${media.name}.webp`} width={media.w} height={media.h} sizes={sizes} alt="" loading="lazy" />
    </div>
  );
}

export function Head({ eyebrow, title, children, id }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <div className="head">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h2 id={id}>{title}</h2>
      {children}
    </div>
  );
}

export type Tile = { key: string; title: ReactNode; text?: ReactNode; mock?: ReactNode; media?: Media; extra?: ReactNode; no?: ReactNode };

// Rows of 2-4 small tiles that always fill the 12-column grid (no orphans).
function rowSizes(n: number): number[] {
  if (n <= 4) return n ? [n] : [];
  if (n === 5) return [3, 2];
  if (n === 7) return [4, 3];
  if (n === 8) return [4, 4];
  return [3, ...rowSizes(n - 3)];
}
const SPAN: Record<number, string> = { 1: p.s12, 2: p.s6, 3: p.s4, 4: p.s3 };
const TONES = ["", " ipTileDark", " ipTileMint", " ipTileSoft"];

/** Footage bento: tiles with `media` become large footage tiles with their mock floating over them; the
 *  rest are tinted tiles with the mock on top. Big tiles come first, in pairs. */
export function Bento({ tiles }: { tiles: Tile[] }) {
  const big = tiles.filter((t) => t.media);
  const small = tiles.filter((t) => !t.media);
  const spans = rowSizes(small.length).flatMap((n) => Array.from({ length: n }, () => SPAN[n]));
  return (
    <div className={`ipBento ${p.bento}`}>
      {big.map((t, i) => (
        <article key={t.key} className={`ipTile ipTileBig${big.length % 2 === 1 && i === big.length - 1 ? ` ${p.s12}` : ""}`}>
          <Footage media={t.media!} />
          {t.mock ? <div className="ipTileMock">{t.mock}</div> : null}
          <div className="ipTileCap">
            {t.no ? <span className={p.capNo}>{t.no}</span> : null}
            <h3>{t.title}</h3>
            {t.text ? <p>{t.text}</p> : null}
            {t.extra}
          </div>
        </article>
      ))}
      {small.map((t, i) => (
        <article key={t.key} className={`ipTile${TONES[i % TONES.length]} ${spans[i]}`}>
          {t.mock ? <div className="ipTileArt"><div className="ipArt">{t.mock}</div></div> : null}
          {t.no ? <span className={p.no}>{t.no}</span> : null}
          <h3>{t.title}</h3>
          {t.text ? <p>{t.text}</p> : null}
          {t.extra ? <div className={p.tileExtra}>{t.extra}</div> : null}
        </article>
      ))}
    </div>
  );
}

export type Step = { key: string; title: ReactNode; text: ReactNode; mock?: ReactNode; extra?: ReactNode };

/** The numbered steps panel (beige-to-mint panel, one card per step with its mock on top). */
export function StepsPanel({ eyebrow, title, intro, steps, id, ordered }: { eyebrow?: ReactNode; title: ReactNode; intro?: ReactNode; steps: Step[]; id?: string; ordered?: boolean }) {
  const List = ordered ? "ol" : "div";
  const Item = ordered ? "li" : "article";
  return (
    <section id={id} className={`howSection ipPanel ipGrad ${p.steps}`}>
      <div className="wrap">
        <Head eyebrow={eyebrow} title={title}>{intro}</Head>
        <List className={`howGrid${steps.length > 4 ? ` ${p.many}` : ""}`}>
          {steps.map((st, i) => (
            <Item key={st.key} className="howStep">
              {st.mock ? <div className="howArt">{st.mock}</div> : null}
              <span className="howHead"><span className="howNum" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><span className="howNo">Step {i + 1}</span></span>
              <h3>{st.title}</h3>
              {typeof st.text === "string" ? <p>{st.text}</p> : st.text}
              {st.extra}
            </Item>
          ))}
        </List>
      </div>
    </section>
  );
}

/** Photo-or-footage and text row, the mock floating over the picture. `rev` puts the picture on the right. */
export function MediaRow({ media, mock, rev, children, id, ratio }: { media: Media; mock?: ReactNode; rev?: boolean; children: ReactNode; id?: string; ratio?: string }) {
  return (
    <section id={id}>
      <div className={`wrap split ipRow${rev ? ` ${p.rev}` : ""}`}>
        <MediaBlock media={media} mock={mock} ratio={ratio} className={p.rowMedia} />
        <div className={`copy ${p.copy}`}>{children}</div>
      </div>
    </section>
  );
}

const Tick = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4.5 9.3l3 2.9 6-6.4" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** Checklist cards: one short card per item with a red tick. */
export function Checks({ items, className }: { items: { key: string; body: ReactNode }[]; className?: string }) {
  return (
    <ul className={`ipChecks${className ? ` ${className}` : ""}`}>
      {items.map((it) => <li key={it.key}><Tick /><span>{it.body}</span></li>)}
    </ul>
  );
}

/** Three (or more) tall footage tiles with a short caption each. */
export function TallTiles({ items, label }: { items: { media: Media; caption: ReactNode }[]; label: string }) {
  return (
    <section aria-label={label}>
      <div className="wrap">
        <ul className="ipTall">
          {items.map((it, i) => <li key={i}><Footage media={it.media} sizes="(max-width: 760px) 76vw, 33vw" /><p>{it.caption}</p></li>)}
        </ul>
      </div>
    </section>
  );
}

/** A tidy row of pill links (keeps every link and its anchor text). */
export function RelatedChips({ label = "Keep exploring", links, aria = "Related pages" }: { label?: ReactNode; links: { href: string; label: ReactNode }[]; aria?: string }) {
  return (
    <nav className={`relChips ${p.chips}`} aria-label={aria}>
      {label ? <span>{label}</span> : null}
      {links.map((l) => <Link key={l.href + String(l.label)} href={l.href}>{l.label}</Link>)}
    </nav>
  );
}

/** The homepage FAQ accordion. */
export function Faq({ eyebrow = "Questions", title, faqs, openFirst, after, id }: { eyebrow?: ReactNode; title: ReactNode; faqs: { q: string; a: ReactNode }[]; openFirst?: boolean; after?: ReactNode; id?: string }) {
  return (
    <section id={id}>
      <div className="wrap">
        <Head eyebrow={eyebrow} title={title} />
        <div className="faq">
          {faqs.map((f, i) => (
            <details key={f.q} open={openFirst && i === 0}>
              <summary>{f.q}</summary>
              {typeof f.a === "string" ? <p>{f.a}</p> : f.a}
            </details>
          ))}
        </div>
        {after}
      </div>
    </section>
  );
}

/** The dark final panel with the high-five art (the only place the cartoon is used). */
export function FinalPanel({ eyebrow, title, children }: { eyebrow?: ReactNode; title: ReactNode; children: ReactNode }) {
  return (
    <section className="ipFinal">
      <div className="wrap">
        <div className="cta">
          <div className="ctaCopy">
            {eyebrow ? <p className="ctaEyebrow">{eyebrow}</p> : null}
            <h2>{title}</h2>
            {children}
          </div>
          <Image sizes="(max-width: 960px) 100vw, 50vw" src="/landing/card-leads.webp" width={900} height={900} loading="lazy" alt="Two friends high-five next to a board of new leads" />
        </div>
      </div>
    </section>
  );
}

/** A plain white card (for lists, notes and tables that need one surface, never nested in another panel). */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`${p.card}${className ? ` ${className}` : ""}`}>{children}</div>;
}
