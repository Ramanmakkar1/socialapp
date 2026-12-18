import { isValidElement, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, BookOpen } from "lucide-react";
import PublicShell from "@/components/PublicShell";
import { AnimArt, type AnimName } from "@/components/AnimArt";
import { BRAND } from "@/lib/brand";
import { LIVE_PLATFORMS_TEXT } from "@/lib/platform-support";
import { networkAvailability, availabilityPhrase } from "@/components/ChannelStatusNote";
import { LoopVideo } from "@/components/home/LoopVideo";
import { MediaBlock } from "@/components/site/MediaBlock";
import { StackTables } from "@/components/site/StackTables";
import { TOOLS, categoryLabel, toolByHref, toolPlatform, type ToolEntry, type ToolIconName, type ToolPlatform } from "./registry";
import { ToolIcon } from "./ToolIcon";
import { HeroMock, StepVisual, pickStepKinds, spareKinds, type VisualCtx } from "./ToolVisuals";
import { toolKind, toolMedia, toolNet } from "./toolKind";
import { faqJsonLd, howToJsonLd, ldJson, webAppJsonLd, webPageJsonLd, type AppCategory, type ToolFaq } from "./seo";
import t from "./tools.module.css";

export { toolMetadata } from "./seo";

/**
 * Typed config for one free-tool page. Every tool page under src/app/tools/** is
 * `export const metadata = toolMetadata(config)` plus `<ToolPageTemplate config={config}><TheTool /></ToolPageTemplate>`.
 */
export type ToolPageConfig = {
  /** Route path, e.g. "/tools/instagram-hashtag-generator". */
  path: string;
  /** Full tool name for schema and the tool card, e.g. "Instagram hashtag generator". */
  name: string;
  /** Short breadcrumb label. Defaults to the registry name, then `name`. */
  crumb?: string;
  /** <title>, max 60 characters. Unique across tools. */
  title: string;
  /** Meta description, 140–155 characters. Unique across tools. */
  description: string;
  /** Small pill above the H1. */
  pill: string;
  /** H1 split so one phrase gets the lime highlight. Only one H1 per page. */
  h1: { before?: string; mark: string; after?: string };
  /** Optional answer-first paragraph shown directly under the H1, before the lede. */
  answer?: ReactNode;
  lede: ReactNode;
  /** Hero animation and its alt text (describe what the drawing shows). */
  art: AnimName;
  artLabel: string;
  /** Up to three short facts under the lede ("No signup", "Runs in your browser"…). */
  heroPoints?: string[];
  /** Header line of the tool card. */
  toolTitle: string;
  toolNote?: string;
  /** Exactly three "How to use" steps, each with optional art. Also feeds HowTo JSON-LD. */
  steps: { title: string; text: string; art?: AnimName; artLabel?: string }[];
  /** Section heading for the steps, e.g. "How to generate Instagram hashtags". */
  stepsTitle: string;
  /** Three (or six) benefit cards with art. */
  features: { title: string; text: string; art: AnimName; artLabel?: string }[];
  featuresTitle: string;
  /** SEO guide: one H2 and H3 sections. Bodies may contain links, lists and tables. */
  guide: { title: string; intro?: ReactNode; sections: { title: string; body: ReactNode }[] };
  /** FAQ items. Rendered and emitted as FAQPage JSON-LD from the same array. */
  faqs: ToolFaq[];
  faqTitle?: string;
  /** Hrefs of related tools from the registry (3–6). Scheduler, auto-DM and the hub are always added. */
  related: string[];
  /** Schema options. */
  schema?: { category?: AppCategory; features?: string[]; howTo?: boolean };
  /** Dark CTA band copy. */
  cta?: { title: string; mark: string; text: string; art?: AnimName; artLabel?: string };
};

/** Honest CTA for tool pages whose platform is not live yet (TikTok, X, Pinterest). */
export function ctaForPlatform(config: ToolPageConfig): ToolPageConfig["cta"] {
  const tool = toolByHref(config.path);
  if (!tool) return config.cta;
  const platform = toolPlatform(tool);
  if (platform !== "tiktok" && platform !== "x" && platform !== "pinterest") return config.cta;
  const state = networkAvailability(platform);
  if (state === "live") return config.cta;
  const name = platform === "tiktok" ? "TikTok" : platform === "x" ? "X" : "Pinterest";
  const base = config.cta ?? {
    title: "Post it on time,",
    mark: "then DM every commenter",
    text: `Schedule the post with ${BRAND.name}, and send your link to everyone who comments a keyword, on the official Meta API.`,
  };
  return {
    ...base,
    text: `${name} publishing in ${BRAND.name} is ${availabilityPhrase(state, name)}. Until then, schedule posts to ${LIVE_PLATFORMS_TEXT} on one calendar.`,
  };
}

/** Platform hubs that exist under /tools; the breadcrumb goes through one when the tool has it. */
const PLATFORM_HUBS: Partial<Record<ToolPlatform, { name: string; path: string }>> = {
  instagram: { name: "Instagram tools", path: "/tools/instagram-tools" },
  tiktok: { name: "TikTok tools", path: "/tools/tiktok-tools" },
  x: { name: "X tools", path: "/tools/x-tools" },
  youtube: { name: "YouTube tools", path: "/tools/youtube-tools" },
  facebook: { name: "Facebook tools", path: "/tools/facebook-tools" },
  threads: { name: "Threads tools", path: "/tools/threads-tools" },
};

/** "Free social media tools" › platform hub (if any) › tool. */
export function toolBreadcrumbs(path: string, crumb: string): { name: string; path: string }[] {
  const tool = toolByHref(path);
  const hub = tool ? PLATFORM_HUBS[toolPlatform(tool)] : undefined;
  return [{ name: "Free social media tools", path: "/tools" }, ...(hub && hub.path !== path ? [hub] : []), { name: crumb, path }];
}

const slug = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

const ok = (
  <svg width="16" height="16" aria-hidden="true">
    <use href="#tool-ok" />
  </svg>
);

/* ---------- Subcomponents (exported so pages with unusual needs can compose them) ---------- */

/** What the page's visuals are built from: the tool's kind and network, its icon and media. */
function visualCtx(path: string, fallbackName: string): VisualCtx & { media: ReturnType<typeof toolMedia> } {
  const tool = toolByHref(path);
  return {
    kind: toolKind(path),
    net: toolNet(path),
    icon: tool?.icon ?? "sparkles",
    name: tool?.name ?? fallbackName,
    media: toolMedia(path, tool?.category),
  };
}

/** Title, lede and a real photo with the tool's own output floating over it. */
export function ToolHero({ config }: { config: ToolPageConfig }) {
  const { h1 } = config;
  const ctx = visualCtx(config.path, config.name);
  return (
    <header className={`hero ${t.hero}`}>
      <span className="pill">{config.pill}</span>
      <h1>
        {h1.before ? `${h1.before} ` : null}
        <em className="s mark">{h1.mark}</em>
        {h1.after ? ` ${h1.after}` : null}
      </h1>
      {config.answer && <p className={t.answer}>{config.answer}</p>}
      <p className="lede">{config.lede}</p>
      {config.heroPoints && config.heroPoints.length > 0 && (
        <ul className={t.points}>
          {config.heroPoints.map((p) => (
            <li key={p}>{ok}{p}</li>
          ))}
        </ul>
      )}
      <div className={t.heroCtas}>
        <a className="btn btn-dark" href="#tool">
          Use the free tool <ArrowDown size={17} aria-hidden="true" />
        </a>
        <Link className={t.textLink} href="/instagram-scheduler">
          Schedule posts with {BRAND.name} <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className={`hero-art ${t.heroArt}`}>
        <MediaBlock media={ctx.media.hero} mock={<HeroMock ctx={ctx} />} priority ratio="4 / 3" />
      </div>
    </header>
  );
}

export function ToolCard({
  title,
  note,
  icon,
  children,
}: {
  title: string;
  note?: string;
  /** Optional registry icon shown beside the title. */
  icon?: ToolIconName;
  children: ReactNode;
}) {
  return (
    <section id="tool" className={t.toolSection} aria-labelledby="tool-title">
      <div className={t.toolCard}>
        <div className={t.toolHead}>
          <div className={t.toolTitle}>
            {icon && (
              <span className={t.toolIcon} aria-hidden="true">
                <ToolIcon name={icon} size={18} />
              </span>
            )}
            <h2 id="tool-title">{title}</h2>
          </div>
          <span className={t.toolBadge}>
            <i className={t.liveDot} aria-hidden="true" />
            {note ?? "Free · runs in your browser"}
          </span>
        </div>
        <div className={t.toolBody}>{children}</div>
      </div>
    </section>
  );
}

/** "How to use it": the homepage steps panel, each step showing the tool in that state. */
export function HowItWorks({ title, steps, path }: { title: string; steps: ToolPageConfig["steps"]; path: string; features?: ToolPageConfig["features"] }) {
  const ctx = visualCtx(path, title);
  const kinds = pickStepKinds(steps);
  return (
    <section id="how-to" className={`howSection ipPanel ipGrad ${t.how}`}>
      <div className="wrap">
        <div className="head">
          <p className="eyebrow">How to use it</p>
          <h2>{title}</h2>
        </div>
        <ol className={`howGrid ${t.howGrid}`}>
          {steps.map((st, i) => (
            <li key={st.title} className="howStep">
              <div className={`howArt ${t.howArt}`}>
                <StepVisual kind={kinds[i]} ctx={ctx} />
              </div>
              <span className="howHead">
                <span className="howNum" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="howNo">Step {i + 1}</span>
              </span>
              <h3>{st.title}</h3>
              <p>{st.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Grid spans for the bento: one or two footage tiles, then rows of tiles that always fill the row. */
function bentoSpans(n: number): number[] {
  const bigs = n >= 6 ? 2 : n >= 2 ? 1 : 0;
  const spans: number[] = Array(bigs).fill(6);
  let left = n - bigs;
  if (bigs === 1) {
    const first = Math.min(2, left);
    spans.push(...Array(first).fill(first === 2 ? 3 : 6));
    left -= first;
  }
  while (left > 0) {
    const row = left >= 4 ? 4 : left;
    spans.push(...Array(row).fill(12 / row));
    left -= row;
  }
  return spans;
}

const TILE_TONES = ["ipTileDark", "ipTileMint", "", "ipTileSoft"];

/** "Why use it": the homepage bento. Footage tiles carry a floating mock-up; the rest show the tool's UI. */
export function ToolFeatures({ title, features, path, steps = [] }: { title: string; features: ToolPageConfig["features"]; path?: string; steps?: ToolPageConfig["steps"] }) {
  const ctx = visualCtx(path ?? "", title);
  const spare = spareKinds(pickStepKinds(steps));
  const spans = bentoSpans(features.length);
  let small = 0;
  return (
    <section className={`${t.section} ${t.features}`}>
      <div className="head">
        <p className="eyebrow">Why use it</p>
        <h2>{title}</h2>
      </div>
      <div className={`ipBento ${t.bento}`}>
        {features.map((f, i) => {
          const kind = spare[i % spare.length];
          const style = { ["--span" as string]: spans[i] } as CSSProperties;
          if (spans[i] === 6 && i < 2 && features.length >= 2 && (i === 0 || features.length >= 6)) {
            const clip = ctx.media.clips[i];
            return (
              <article key={f.title} className="ipTile ipTileBig" style={style}>
                {clip.kind === "clip" ? (
                  <LoopVideo name={clip.name} width={clip.w} height={clip.h} />
                ) : (
                  <div className="ipVid"><Image src={`/landing/photos/${clip.name}.webp`} width={clip.w} height={clip.h} sizes="(max-width: 1100px) 94vw, 50vw" alt="" loading="lazy" /></div>
                )}
                <div className="ipTileMock"><StepVisual kind={kind} ctx={ctx} /></div>
                <div className="ipTileCap"><h3>{f.title}</h3><p>{f.text}</p></div>
              </article>
            );
          }
          const tone = TILE_TONES[small++ % TILE_TONES.length];
          return (
            <article key={f.title} className={`ipTile${tone ? ` ${tone}` : ""}`} style={style}>
              <div className="ipTileArt"><StepVisual kind={kind} ctx={ctx} /></div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** True when a guide body contains a table (those chapters get the full width). */
function hasTable(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some(hasTable);
  if (!isValidElement(node)) return false;
  const props = node.props as { className?: string; children?: ReactNode };
  if (node.type === "table" || (typeof props.className === "string" && props.className.includes(t.tableWrap))) return true;
  return hasTable(props.children);
}

/** The SEO guide, broken up: an "On this page" chip row, photo-and-text rows and numbered chapter cards. */
export function ToolGuide({ guide, path }: { guide: ToolPageConfig["guide"]; path?: string }) {
  const items = guide.sections.map((s, i) => ({ ...s, id: slug(s.title), no: String(i + 1).padStart(2, "0"), wide: hasTable(s.body) }));
  const ctx = path ? visualCtx(path, guide.title) : null;
  // Rows: the first chapter without a table, and a second one halfway down on long guides.
  const rowIdx: number[] = [];
  const first = items.findIndex((s) => !s.wide);
  if (ctx && first >= 0) rowIdx.push(first);
  if (ctx && items.length >= 6) {
    const mid = items.findIndex((s, i) => i >= Math.floor(items.length / 2) && !s.wide);
    if (mid > first + 1) rowIdx.push(mid);
  }
  const blocks: ReactNode[] = [];
  let cards: typeof items = [];
  const flush = () => {
    if (!cards.length) return;
    blocks.push(
      <div key={`c${cards[0].id}`} className={t.gCards}>
        {cards.map((s) => (
          <article key={s.id} className={`${t.gCard}${s.wide ? ` ${t.gWide}` : ""}`}>
            <span className={t.gNo} aria-hidden="true">{s.no}</span>
            <h3 id={s.id}>{s.title}</h3>
            {typeof s.body === "string" ? <p>{s.body}</p> : s.body}
          </article>
        ))}
      </div>,
    );
    cards = [];
  };
  items.forEach((s, i) => {
    const r = rowIdx.indexOf(i);
    if (r < 0 || !ctx) {
      cards.push(s);
      return;
    }
    flush();
    blocks.push(
      <div key={s.id} className={`split ipRow ${t.gRow}${r === 1 ? ` rev ${t.gRowRev}` : ""}`}>
        <MediaBlock media={ctx.media.rows[r]} ratio="4 / 3" />
        <div className={`copy ${t.gCopy}`}>
          <span className={t.gNo} aria-hidden="true">{s.no}</span>
          <h3 id={s.id}>{s.title}</h3>
          {typeof s.body === "string" ? <p>{s.body}</p> : s.body}
        </div>
      </div>,
    );
  });
  flush();
  return (
    <section id="guide" className={`${t.section} ${t.guideSec}`} aria-labelledby="guide-title">
      <div className={`head ${t.guideHead}`}>
        <p className="eyebrow">Guide</p>
        <h2 id="guide-title">{guide.title}</h2>
        {guide.intro && <div className={t.intro}>{typeof guide.intro === "string" ? <p>{guide.intro}</p> : guide.intro}</div>}
      </div>
      <nav className={t.toc} aria-label="On this page">
        <ol>
          {items.map((s) => (
            <li key={s.id}><a href={`#${s.id}`}><span aria-hidden="true">{s.no}</span>{s.title}</a></li>
          ))}
        </ol>
      </nav>
      <div className={t.prose}>{blocks}</div>
    </section>
  );
}

export function ToolFaqSection({ title, faqs }: { title: string; faqs: ToolFaq[] }) {
  return (
    <section id="faq" className={t.section}>
      <div className={t.faqLayout}>
        <div className="head">
          <p className="eyebrow">Questions</p>
          <h2>{title}</h2>
          <p className={t.faqNote}>
            <BookOpen size={16} aria-hidden="true" />
            {faqs.length} quick answers. Tap a question to open it.
          </p>
        </div>
        <div className="faq">
          {faqs.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.aNode ?? f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Related tools as icon-tile cards, like the hub. */
export function ToolCardGrid({ tools, label }: { tools: ToolEntry[]; label: string }) {
  return (
    <ul className={t.relGrid} aria-label={label}>
      {tools.map((tool) => (
        <li key={tool.href}>
          <Link href={tool.href} className={t.relCard}>
            <span className={t.relTop}>
              <span className={`${t.relIcon} ${t[`cat_${tool.category}`]}`} aria-hidden="true"><ToolIcon name={tool.icon} size={22} /></span>
              <span className={t.carChip}>{categoryLabel(tool.category)}</span>
            </span>
            <b>{tool.name}</b>
            <small>{tool.summary}</small>
            <span className={t.carGo}>Open tool <span aria-hidden="true">→</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function RelatedTools({ hrefs, self }: { hrefs: string[]; self: string }) {
  // Dedupe by href so a repeated entry in a page's related list can never render the same tool twice.
  const seen = new Set<string>([self]);
  const picked: ToolEntry[] = [];
  for (const href of hrefs) {
    if (seen.has(href)) continue;
    const tool = toolByHref(href);
    if (!tool) continue;
    seen.add(href);
    picked.push(tool);
  }
  // Top up with tools from the same category so the grid always has full rows of four.
  const own = toolByHref(self);
  const fill = TOOLS.filter((x) => !seen.has(x.href) && x.category === own?.category);
  const count = Math.max(8, Math.ceil(picked.length / 4) * 4);
  const tools = [...picked, ...fill].slice(0, count);
  return (
    <section className={`${t.section} ${t.related}`} aria-labelledby="related-title">
      <div className={t.relHead}>
        <div>
          <p className="eyebrow">Keep going</p>
          <h2 id="related-title">More free social media tools</h2>
        </div>
        <Link href="/tools" className={t.textLink}>See all tools <span aria-hidden="true">→</span></Link>
      </div>
      <ToolCardGrid tools={tools} label="Related free tools" />
      <nav className="relChips" aria-label="Keep exploring">
        <span>Ready to post?</span>
        <Link href="/instagram-scheduler">Instagram scheduler</Link>
        <Link href="/instagram-auto-dm">Instagram auto DM</Link>
        <Link href="/tools">All free social media tools</Link>
      </nav>
    </section>
  );
}

export function ToolCta({ cta }: { cta?: ToolPageConfig["cta"] }) {
  const c = cta ?? {
    title: "Post it on time,",
    mark: "then DM every commenter",
    text: `Schedule the post with ${BRAND.name}, and send your link to everyone who comments a keyword, on the official Meta API.`,
  };
  return (
    <section className={t.section}>
      <div className="cta">
        <div className="ctaCopy">
          <p className="ctaEyebrow">Free plan · no credit card</p>
          <h2>
            {/* Site rule: no trailing period on H1/H2. */}
            {c.title} <em className="s">{c.mark.replace(/\.$/, "")}</em>
          </h2>
          <p>{c.text}</p>
          <form className="glassBar ctaBar" action="/signup" method="get">
            <label className="sr-only" htmlFor="tool-cta-email">Email</label>
            <input id="tool-cta-email" name="email" type="email" placeholder="Enter your email..." autoComplete="email" required />
            <button type="submit">Get started free <ArrowRight size={18} aria-hidden="true" /></button>
          </form>
          <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
            <defs>
              <symbol id="tool-cta-ok" viewBox="0 0 18 18">
                <circle cx="9" cy="9" r="9" fill="var(--poskoo-green)" />
                <path d="M5 9.3l2.6 2.5L13 6.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </symbol>
            </defs>
          </svg>
          <ul className="ctaChecks">
            <li><svg width="18" height="18" aria-hidden="true"><use href="#tool-cta-ok" /></svg>Free plan</li>
            <li><svg width="18" height="18" aria-hidden="true"><use href="#tool-cta-ok" /></svg>No credit card</li>
            <li><svg width="18" height="18" aria-hidden="true"><use href="#tool-cta-ok" /></svg>Official Meta API</li>
          </ul>
        </div>
        <AnimArt name="card-leads" label="Two friends high-five next to a board of new leads" />
      </div>
    </section>
  );
}

/* ---------- The template ---------- */

export function ToolPageTemplate({
  config,
  children,
  beforeTool,
  afterTool,
  afterGuide,
  breadcrumbs,
  jsonLd: jsonLdOverride,
  related,
  cta,
}: {
  config: ToolPageConfig;
  /** The interactive tool. */
  children: ReactNode;
  /** Optional short note between the hero and the tool card (inside the hero panel). */
  beforeTool?: ReactNode;
  /** Optional block right after the tool card (e.g. a reference table). */
  afterTool?: ReactNode;
  /** Optional block after the guide. */
  afterGuide?: ReactNode;
  /** Pages with their own breadcrumb trail or structured data keep them. */
  breadcrumbs?: { name: string; path: string }[];
  jsonLd?: object[];
  /** Replaces the related-tools grid (same position, at the end). */
  related?: ReactNode;
  /** Replaces the final call-to-action panel. */
  cta?: ReactNode;
}) {
  const crumb = config.crumb ?? toolByHref(config.path)?.name ?? config.name;
  const jsonLd: object[] = jsonLdOverride ?? [
    webAppJsonLd({
      name: config.name,
      description: config.description,
      path: config.path,
      category: config.schema?.category,
      features: config.schema?.features,
    }),
    webPageJsonLd({
      name: config.name,
      description: config.description,
      path: config.path,
    }),
    faqJsonLd(config.faqs),
  ];
  if (!jsonLdOverride && config.schema?.howTo !== false) {
    jsonLd.push(howToJsonLd({ name: config.stepsTitle, path: config.path, steps: config.steps }));
  }
  return (
    <PublicShell
      breadcrumbs={breadcrumbs ?? toolBreadcrumbs(config.path, crumb)}
    >
      {jsonLd.map((data, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />
      ))}
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <symbol id="tool-ok" viewBox="0 0 18 18">
            <circle cx="9" cy="9" r="9" fill="var(--poskoo-green)" />
            <path d="M5 9.3l2.6 2.5L13 6.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </symbol>
        </defs>
      </svg>
      <StackTables />
      <div className={`${t.page} ${t.toolFirst}`}>
        <div className={t.heroPanel}>
          <ToolHero config={config} />
          {beforeTool}
          <ToolCard title={config.toolTitle} note={config.toolNote} icon={toolByHref(config.path)?.icon}>
            {children}
          </ToolCard>
        </div>
        {afterTool}
        <HowItWorks title={config.stepsTitle} steps={config.steps} path={config.path} features={config.features} />
        <ToolFeatures title={config.featuresTitle} features={config.features} path={config.path} steps={config.steps} />
        <ToolGuide guide={config.guide} path={config.path} />
        {afterGuide}
        <ToolFaqSection title={config.faqTitle ?? `${config.name} FAQ`} faqs={config.faqs} />
        {related ?? <RelatedTools hrefs={config.related} self={config.path} />}
        {cta ?? <ToolCta cta={ctaForPlatform(config)} />}
      </div>
    </PublicShell>
  );
}
