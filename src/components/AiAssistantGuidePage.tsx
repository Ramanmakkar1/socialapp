import type { ReactNode } from "react";
import Link from "next/link";
import { Wrench } from "lucide-react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE, type Media } from "@/components/site/media";
import { MockChart, MockConnect, MockQueue } from "@/components/home/HomeMocks";
import { MockApiKey, MockChatToQueue, MockDraftReview } from "@/components/product/ProductMocks";
import { Checks, Faq, FinalPanel, Head, MediaRow, RelatedChips, StepsPanel } from "@/components/product/ProductSections";
import { CodeCard } from "@/components/product/CodeCard";
import p from "@/components/product/product.module.css";
import { BRAND } from "@/lib/brand";
import { faqJsonLd, ldJson, publisherRef } from "@/lib/tool-schema";
import {
  ASSISTANT_GUIDES,
  ASSISTANT_LIMITS,
  ASSISTANT_ORDER,
  ASSISTANT_TOOLS,
  MCP_URL,
  type AssistantSlug,
} from "@/lib/aiAssistantGuides";

// One template for the "schedule social media posts with <assistant>" pages, in the homepage vocabulary: a
// photo hero with an assistant chat turning into scheduled posts, a photo row for who it suits, the setup as the
// numbered steps panel with the snippets in dark code cards (copy button), prompts as chat bubbles, the tools as
// a card grid, the limits as checklist cards, FAQ and the dark final panel. Copy lives in src/lib/aiAssistantGuides.ts.

// A different picture per assistant (hero, then the "who this is for" row).
const PICS: Record<AssistantSlug, [Media, Media]> = {
  chatgpt: [SITE.planningLaptopAndNotepad, MEDIA.replyingAtDesk],
  claude: [MEDIA.replyingAtDesk, SITE.blueskyLaptopOnSofa],
  "claude-code": [SITE.linkedinLaptopBrightOffice, SITE.planningLaptopAndNotepad],
  cursor: [SITE.blueskyLaptopOnSofa, SITE.linkedinLaptopBrightOffice],
};

/** The first lines of a snippet as a decorative preview in a setup step (the full code card follows the steps). */
function Peek({ code }: { code: string }) {
  return <pre className={p.peek} aria-hidden="true">{code.split("\n").slice(0, 7).join("\n")}</pre>;
}

export function AiAssistantGuidePage({ slug }: { slug: AssistantSlug }) {
  const g = ASSISTANT_GUIDES[slug];
  const others = ASSISTANT_ORDER.filter((o) => o !== slug).map((o) => ASSISTANT_GUIDES[o]);
  const [heroPic, rowPic] = PICS[slug];
  // Step art: connect, API key, then a peek at the step's snippet (or the queue when the step has none).
  const stepArt = (i: number, code?: string): ReactNode => (code ? <Peek code={code} /> : i === 0 ? <MockConnect /> : i === 1 ? <MockApiKey /> : <MockQueue />);
  const snippets = g.steps.filter((step) => step.code);

  const howToJsonLd = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: `How to schedule social media posts with ${g.name} and ${BRAND.name}`,
    description: g.description,
    url: `${BRAND.canonicalUrl}${g.path}`,
    step: g.steps.map((step, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: step.title,
      text: step.text,
    })),
    publisher: publisherRef(),
  };

  return (
    <PublicShell className={`${s.sched} ${s.pub}`} breadcrumbs={[{ name: "Developers", path: "/developers" }, { name: `Schedule posts with ${g.name}`, path: g.path }]}>
      {[howToJsonLd, faqJsonLd(g.faqs)].map((data) => (
        <script key={data["@type"]} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />
      ))}

      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">MCP server · API key · official platform APIs</span>
          <h1>
            {g.h1Lead} <em className="s mark">{g.h1Em}</em>
          </h1>
          <p className="lede">{g.lede}</p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">Start free <span aria-hidden="true">→</span></Link>
            <a className="btn btn-line" href="#setup">See the setup</a>
          </div>
        </div>
        <div className="hero-art"><MediaBlock priority media={heroPic} mock={<MockChatToQueue assistant={g.name} />} /></div>
      </header>

      <MediaRow media={rowPic} mock={<MockDraftReview />}>
        <p className="eyebrow">Who this is for</p>
        <h2>Write with {g.name}, publish with {BRAND.name}</h2>
        <p>{g.fit}</p>
      </MediaRow>

      <StepsPanel
        id="setup"
        ordered
        eyebrow="Setup"
        title={<>Connect {g.name} to {BRAND.name} in {g.steps.length} steps</>}
        intro={
          <p>
            {BRAND.name}&apos;s MCP server lives at <strong>{MCP_URL}</strong> and signs in with your {BRAND.name} API key
            sent as <code className={p.inlineCode}>Authorization: Bearer poskoo_…</code>.
          </p>
        }
        steps={g.steps.map((step, i) => ({ key: step.title, title: step.title, text: step.text, mock: stepArt(i, step.code) }))}
      />

      <section aria-label="Setup snippets and notes">
        <div className="wrap">
          {snippets.length ? (
            <div className={p.codeGrid} style={{ marginTop: 0 }}>
              {snippets.map((step) => (
                <div key={step.title} className={p.codeItem}>
                  <p>{step.codeLabel}:</p>
                  <CodeCard label={step.codeLabel ?? step.title} code={step.code!} />
                </div>
              ))}
            </div>
          ) : null}
          <div className={p.grid2} style={{ marginTop: 28 }}>
            {g.notes.map((note) => (
              <div key={note} className={`${p.card} ${p.note}`}>
                <i aria-hidden="true">i</i>
                <div><b>Good to know</b><span>{note}</span></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <Head eyebrow="Example prompts" title={<>What to ask {g.name}</>}>
            <p>Each prompt uses one of {BRAND.name}&apos;s MCP tools. Swap in your own captions, times and links.</p>
          </Head>
          <div className={p.grid2}>
            {g.prompts.map((pr) => (
              <article key={pr.prompt} className={p.prompt}>
                <p className={p.bubble}>“{pr.prompt}”</p>
                <span className={p.reply}><Wrench width={14} height={14} aria-hidden="true" />{pr.tool}</span>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <Head eyebrow="What the assistant can do" title={<>The {ASSISTANT_TOOLS.length} tools {g.name} gets</>} />
          <div className={p.grid4}>
            {ASSISTANT_TOOLS.map((t) => (
              <article key={t.name} className={p.tool}>
                <h3>{t.name}</h3>
                <p>{t.text}</p>
              </article>
            ))}
            {/* One link card completes a row that would otherwise end with a gap. */}
            {ASSISTANT_TOOLS.length % 4 !== 0 && (
              <article className={p.tool}>
                <h3>Full reference</h3>
                <p>Every tool in one list, API key setup and what the assistant can and can&apos;t touch.</p>
                <Link className="go" href="/developers">Open the developers page <span aria-hidden="true">→</span></Link>
              </article>
            )}
          </div>
        </div>
      </section>

      <MediaRow media={MEDIA.planningAtDesk} mock={<MockChart />} rev>
        <p className="eyebrow">Honest limits</p>
        <h2>What it does not do today</h2>
        <Checks items={ASSISTANT_LIMITS.map((limit) => ({ key: limit, body: limit }))} className={p.checks1} />
        <p className="small" style={{ marginTop: 18 }}>
          Full reference on the <Link className={s.vlink} href="/developers">{BRAND.name} developers page</Link>. Prefer to schedule by hand? Use the{" "}
          <Link className={s.vlink} href="/social-media-scheduler">social media scheduler</Link> or see{" "}
          <Link className={s.vlink} href="/ai-social-media-manager">{BRAND.name}&apos;s AI features</Link>.
        </p>
      </MediaRow>

      <Faq title={<>Scheduling posts with {g.name}</>} faqs={g.faqs} />

      <section>
        <div className="wrap">
          <RelatedChips
            aria="Other AI assistants"
            label="Other assistants"
            links={others.map((o) => ({ href: o.path, label: `Schedule posts with ${o.name}` }))}
          />
        </div>
      </section>
      <FinalPanel title={<>Let {g.name} fill your <em className="s">content calendar</em></>}>
        <p>Start free, connect a channel, create an API key and add {BRAND.name} to {g.name}.</p>
        <Link className="btn" href="/signup">Start free <span aria-hidden="true">→</span></Link>
      </FinalPanel>

    </PublicShell>
  );
}
