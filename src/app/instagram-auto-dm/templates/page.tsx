import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE, type Media } from "@/components/site/media";
import { MockKeyword } from "@/components/home/HomeMocks";
import { Faq, Footage, FinalPanel } from "@/components/product/ProductSections";
import p from "@/components/product/product.module.css";
import { DM_TEMPLATES, type DmTemplate } from "@/lib/dmTemplates";
import TemplateChooser from "./TemplateChooser";
import CopyButton from "./CopyButton";

export const metadata: Metadata = withSocial({
  title: "Instagram Comment-to-DM Templates (Copy & Paste)",
  description:
    "Copy-and-paste Instagram auto DM templates for comment keywords like GUIDE, LINK, PRICE and CODE, with public replies, email and follow gates.",
  alternates: { canonical: "/instagram-auto-dm/templates" },
});

const anchor = (useCase: string) => useCase.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const groups = DM_TEMPLATES.reduce<{ useCase: string; items: DmTemplate[] }[]>((acc, t) => {
  const group = acc.find((g) => g.useCase === t.useCase);
  if (group) group.items.push(t);
  else acc.push({ useCase: t.useCase, items: [t] });
  return acc;
}, []);

// One picture per use case so the gallery has imagery beside each group (none repeats on the page).
const GROUP_MEDIA: Record<string, Media> = {
  "Lead magnets": SITE.creatorsTalkingToCameraTall,
  "Selling products": SITE.ordersPackingTogether,
  "Events and calls": SITE.teamStickyNoteSession,
  "Content and downloads": SITE.planningAtDeskTall,
  "Engaging your audience": MEDIA.friendsOnPhones,
  "Booking clients": SITE.coachesHomeWorkoutFilming,
};

const preview = (text: string) => text.replace(/\{\{username\}\}/g, "@username").replace(/\{\{link\}\}/g, "[your link]");

const faqs = [
  { q: "What should I write in an Instagram auto DM?", a: "Greet the person by name, thank them for commenting, give them exactly what the post promised (the link, code or guide) and end with one clear next step, such as replying with a question. Keep it short and friendly so it reads like a real message." },
  { q: "What are the best keywords for comment-to-DM?", a: "Short, single words that match the offer, such as GUIDE, LINK, PRICE, CODE or BOOK. Put the keyword in the caption and on screen, and use a different word for each offer so you can see which one works." },
  { q: "How long can an Instagram auto DM be?", a: `${BRAND.name} lets you write up to 1,000 characters per DM. Most good auto DMs are only two or three short lines with the link on its own line.` },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default function DmTemplatesPage() {
  return (
    <PublicShell className={s.sched} breadcrumbs={[{ name: "Instagram auto-DM", path: "/instagram-auto-dm" }, { name: "DM templates", path: "/instagram-auto-dm/templates" }]}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }} />
      <header className="hero">
        <div className={s.heroText}>
        <span className="pill">Copy &amp; paste · {DM_TEMPLATES.length} templates</span>
        <p className="eyebrow">Auto-DM templates</p>
        <h1>
          Instagram comment-to-DM <em className="s mark">templates</em>
        </h1>
        <p className="lede">
          {DM_TEMPLATES.length} ready-made auto DM messages for the keywords people actually comment. Copy one, add your link and turn it on in {BRAND.name}.
        </p>
        <nav aria-label="Use cases" className={`chips ${p.tplChips}`}>
          {groups.map((g) => (
            <a key={g.useCase} href={`#${anchor(g.useCase)}`} className="chip">
              {g.useCase}
            </a>
          ))}
        </nav>
        </div>
        <div className="hero-art"><MediaBlock priority media={MEDIA.creatorAtHome} mock={<MockKeyword />} /></div>
      </header>

      <section style={{ paddingTop: 40 }}>
        <div className="wrap">
          <TemplateChooser />
        </div>
      </section>

      {groups.map((g, gi) => (
        <section key={g.useCase} id={anchor(g.useCase)} style={{ scrollMarginTop: 24 }}>
          <div className={`wrap ${p.tplGroup}`}>
            <div className={p.tplAside}>
              <div className="head" style={{ marginBottom: 0 }}>
                <p className="eyebrow">{String(gi + 1).padStart(2, "0")} / Use case</p>
                <h2>{g.useCase}</h2>
              </div>
              {GROUP_MEDIA[g.useCase] ? <div className={p.tplPic}><Footage media={GROUP_MEDIA[g.useCase]} sizes="(max-width: 960px) 94vw, 30vw" /></div> : null}
            </div>
            <div className={p.tplGrid}>
              {g.items.map((t) => (
                <article key={t.slug} id={t.slug} className={p.tplCard} style={{ scrollMarginTop: 80 }}>
                  <div className={p.tplTop}>
                    <h3>{t.title}</h3>
                    <CopyButton text={t.dmMessage} />
                  </div>
                  <p className={p.tplTrigger}>
                    {t.slug === "story-freebie" ? "Story reply" : "Comment"}:
                    {t.keywords.map((k) => (
                      <span key={k} className={p.tplKey}>{k}</span>
                    ))}
                  </p>
                  <pre className={p.tplBubble}>
                    {preview(t.dmMessage)}
                  </pre>
                  {t.publicReply && (
                    <p className={p.tplNote}>
                      <strong>Public reply:</strong> {t.publicReply}
                    </p>
                  )}
                  {(t.askEmail || t.requireFollow) && (
                    <div className={p.tplGates}>
                      {t.askEmail && <span>Email gate</span>}
                      {t.requireFollow && <span>Follow gate</span>}
                    </div>
                  )}
                  <p className={p.tplNote}>
                    <strong>Tip:</strong> {t.tip}
                  </p>
                  <Link href={`/app/auto-dm?template=${t.slug}`} className="go">
                    Use this template <span aria-hidden="true">→</span>
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      ))}

      <Faq title="Auto DM template questions" faqs={faqs} />

      <FinalPanel title={<>Put a template to work <em className="s">on your next post</em></>}>
        <p>Start free. No credit card. Connect Instagram in one tap.</p>
        <Link className="btn" href="/signup">Start free <span aria-hidden="true">→</span></Link>
      </FinalPanel>
    </PublicShell>
  );
}
