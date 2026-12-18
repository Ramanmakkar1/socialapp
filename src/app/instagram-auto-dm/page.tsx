import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { priceSummary, softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { publisherRef } from "@/lib/tool-schema";
import { CompareNote } from "@/components/CompareNote";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import AutoDmDemo from "@/components/AutoDmDemo";
import FlowDemo from "./FlowDemo";
import type { ReactNode } from "react";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE, type Media } from "@/components/site/media";
import { MockChart, MockCommentToDm, MockConnect, MockEmailAsk, MockKeyword, MockNetworkPost, MockThread, MockWeek } from "@/components/home/HomeMocks";
import { MockInbox, MockInboxReply } from "@/components/product/ProductMocks";
import { Bento, Faq, FinalPanel, Head, MediaRow, StepsPanel } from "@/components/product/ProductSections";
import p from "@/components/product/product.module.css";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: "Instagram Auto DM: DM Everyone Who Comments",
  description:
    "Auto-DM everyone who comments a keyword on your Instagram posts and reels. Official Meta API, email capture, follow gate and a simpler ManyChat alternative.",
  alternates: { canonical: "/instagram-auto-dm" },
});

const steps = [
  { n: "1", title: "Pick a post or reel", text: "Choose any post or reel on your Instagram Business or Creator account, or one you are about to schedule." },
  { n: "2", title: "Set a keyword like GUIDE", text: "Tell followers to comment a word such as GUIDE, LINK or PRICE. Match it exactly or anywhere in the comment." },
  { n: "3", title: "The DM goes out within a few minutes", text: "Everyone who comments the keyword gets your message and link in their DMs, day and night." },
];

const automations = [
  { no: "01 / Keywords", title: "Keyword replies", text: "Send a different DM for each keyword, on one post or across all of them." },
  { no: "02 / Leads", title: "Email capture", text: "Ask for an email before the link is sent, so every comment becomes a lead." },
  { no: "03 / Growth", title: "Follow gate", text: "Only send the freebie once the person follows you, to grow your audience with every post." },
  { no: "04 / Stories", title: "Story replies", text: "Reply automatically when someone answers your story with a keyword." },
  { no: "05 / DMs", title: "DM keyword replies", text: "Reply automatically when someone sends you a DM with your keyword, once per conversation." },
  { no: "06 / Insights", title: "Click + lead tracking", text: "See DMs sent, link clicks and leads collected for every post." },
];

// Pictures and mock-ups for the sections below (none repeats on the page; the hero uses MockThread).
const STEP_MOCKS: Record<string, ReactNode> = {
  "1": <MockNetworkPost id="instagram" network="Instagram" kind="Reel" />,
  "2": <MockKeyword />,
  "3": <MockCommentToDm />,
};
const AUTOMATION_ART: Record<string, { media?: Media; mock?: ReactNode }> = {
  "Keyword replies": { media: SITE.threadsHandsTypingPhone },
  "Follow gate": { media: MEDIA.smilingAtPhone },
  "Email capture": { mock: <MockEmailAsk /> },
  "Story replies": { mock: <MockInboxReply /> },
  "DM keyword replies": { mock: <MockInbox /> },
  "Click + lead tracking": { mock: <MockChart /> },
};

const compare: [string, string, string][] = [
  ["Price", priceSummary(planReadiness()), "Varies with contacts"],
  ["Post scheduling included", "Yes", "No"],
  ["Comment-to-DM automation", "Yes", "Yes"],
  ["AI-written DM message ideas", "Yes", "Check their site"],
  ["Official Meta API", "Yes", "Yes"],
];

const faqs = [
  { q: "How do I auto DM people who comment on Instagram?", a: `Connect your Instagram Business or Creator account to ${BRAND.name}, pick a post, set a keyword and write your message. Everyone who comments that keyword gets the DM automatically.` },
  { q: "Will auto DMs get my Instagram account banned?", a: "Not when you use the official Meta API. We never ask for your password, we respect Meta's rate limits and we only message people who commented first." },
  { q: `Is ${BRAND.name} a ManyChat alternative?`, a: `Yes. ${BRAND.name} does comment-to-DM automation, Story-reply and DM-keyword replies and email capture, and also schedules your posts, so you can use one tool instead of two.` },
  { q: "Do I need an Instagram business account?", a: "Yes, Meta only allows DM automation on Business or Creator accounts. Switching is free and takes about a minute in the Instagram app." },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

const webPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": `${BRAND.canonicalUrl}/instagram-auto-dm#webpage`,
  url: `${BRAND.canonicalUrl}/instagram-auto-dm`,
  name: "They comment. You get the lead",
  description:
    "Auto-DM everyone who comments a keyword on your Instagram posts and reels. Official Meta API, email capture, follow gate and a simpler ManyChat alternative.",
  isPartOf: { "@id": `${BRAND.canonicalUrl}#website` },
};

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: BRAND.name,
  url: `${BRAND.canonicalUrl}/instagram-auto-dm`,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "Auto-DM everyone who comments a keyword on your Instagram posts and reels. Official Meta API, email capture, follow gate and a simpler ManyChat alternative.",
  offers: softwareOffers(planReadiness()),
  publisher: publisherRef(),
};

function Cell({ v }: { v: string }) {
  if (v === "Yes") return <span className={s.yes}>Yes</span>;
  if (v === "No") return <span style={{ color: "var(--poskoo-muted)" }}>No</span>;
  return <>{v}</>;
}

export default async function InstagramAutoDm() {
  // "AI-written DM message ideas" says Soon until AI is switched on.
  const aiReady = await isFeatureReadyNow("ai");
  const compareRows = compare.map((row): [string, string, string] => (row[0] === "AI-written DM message ideas" && !aiReady ? [row[0], "Coming soon", row[2]] : row));
  return (
    <PublicShell className={`${s.sched} ${s.pub}`} breadcrumbs={[{ name: "Instagram auto-DM", path: "/instagram-auto-dm" }]}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webPageJsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd).replace(/</g, "\\u003c") }} />
      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">Official Meta API · no password needed</span>
          <p className="eyebrow">Instagram auto DM</p>
          <h1>
            They comment. <em className="s mark">You get the lead</em>
          </h1>
          <p className="lede">
            Someone comments a keyword on your post or reel, and {BRAND.name} sends them your link in a DM, usually within a few minutes. Capture their email and track every lead.
          </p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">Start free <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-line" href="#how">How it works</Link>
          </div>
          <p className="small">
            <Link href="/tools/instagram-comment-keyword-tester" className={s.vlink}>
              Test your keywords free
            </Link>
          </p>
        </div>
        <div className="hero-art"><MediaBlock priority media={MEDIA.handsReplying} mock={<MockThread />} /></div>
      </header>

      <section style={{ paddingTop: 40 }}>
        <div className="wrap">
          <AutoDmDemo />
        </div>
      </section>

      <StepsPanel
        id="how"
        eyebrow="How it works"
        title={<>How <span className={s.nowrap}>comment-to-DM</span> <em className="s">works</em></>}
        steps={steps.map((st) => ({ key: st.n, title: st.title.replace(/-/g, "\u2011"), text: st.text, mock: STEP_MOCKS[st.n] }))}
      />

      <section>
        <div className="wrap">
          <FlowDemo />
          <div
            style={{
              marginTop: 22,
              display: "grid",
              gap: 14,
              justifyItems: "center",
              textAlign: "center",
            }}
          >
            <p className="small">
              The preview above is a local simulation. Your live rules run on your own connected account, day and night.
            </p>
            <div className="ctas">
              <Link className="btn btn-dark" href="/signup">
                Start free — connect Instagram <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <Head eyebrow="Automations" title={<>What you can <em className="s mark">automate</em></>} />
          <Bento
            tiles={automations.map((a) => ({
              key: a.title,
              no: a.no,
              title: a.title.replace(/-/g, "\u2011"),
              text: a.text,
              media: AUTOMATION_ART[a.title]?.media,
              mock: AUTOMATION_ART[a.title]?.mock,
            }))}
          />
          <p className="small" style={{ textAlign: "center", marginTop: 24 }}>
            <Link href="/instagram-auto-dm/templates" className={s.vlink}>Browse DM templates →</Link>
          </p>
          <div style={{ marginTop: 32 }}>
            <p className="eyebrow" style={{ textAlign: "center" }}>Learn how to set it up</p>
            <div className={p.linkCards}>
              <Link href="/help/instagram-auto-dm-not-working" className={p.linkCard}>
                <span className="font-medium">Instagram auto DM not working?</span>
                <p>A checklist to find why a DM did not send.</p>
              </Link>
              <Link href="/tools/instagram-comment-keyword-tester" className={p.linkCard}>
                <span className="font-medium">Free comment keyword tester</span>
                <p>See which comments your keywords will match.</p>
              </Link>
              <Link href="/tools/instagram-comment-to-dm-calculator" className={p.linkCard}>
                <span className="font-medium">Comment-to-DM campaign calculator</span>
                <p>Estimate comments, DMs and link clicks from your views and rates.</p>
              </Link>
              <Link href="/instagram-dm-automation" className={p.linkCard}>
                <span className="font-medium">Instagram DM automation explained</span>
                <p>See what comment keywords, Story replies, DM keywords and email capture can automate.</p>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap" style={{ maxWidth: 960 }}>
          <div className="head">
            <p className="eyebrow">Comparison</p>
            <h2>{BRAND.name} vs ManyChat</h2>
            <p>Both send comment-to-DM messages. {BRAND.name} also schedules your posts.</p>
          </div>
          <div className={s.tableWrap}>
            <table className={`${s.table} ${s.stack}`}>
              <thead>
                <tr>
                  <th className={s.th}>Feature</th>
                  <th className={`${s.th} ${s.oursCol}`} style={{ color: "var(--poskoo-ink)" }}>{BRAND.name}</th>
                  <th className={s.th}>ManyChat</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map(([label, ours, theirs]) => (
                  <tr key={label} className={s.tr}>
                    <td className={s.td}>{label}</td>
                    <td data-label={BRAND.name} className={`${s.td} ${s.oursCol}`} style={{ fontWeight: 700 }}><Cell v={ours} /></td>
                    <td data-label="ManyChat" className={s.td} style={{ color: "var(--poskoo-muted)" }}><Cell v={theirs} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CompareNote />
        </div>
      </section>

      <MediaRow media={SITE.planningNotebookAndLaptop} mock={<MockWeek />}>
        <h2>Auto-DM commenters and <em className="s">schedule the posts</em> behind them</h2>
        <p className="small">
          {BRAND.name} runs <Link className={s.vlink} href="/help/auto-dm-instagram-comments">Instagram comment-to-DM automation</Link> and a full <Link className={s.vlink} href="/instagram-scheduler">Instagram scheduler</Link>, so you can attach a rule to a post before it goes live. Follow the <Link className={s.vlink} href="/help/schedule-instagram-reels">schedule Instagram Reels</Link> guide, fix issues with <Link className={s.vlink} href="/help/instagram-auto-dm-not-working">auto-DM not working</Link>, set up <Link className={s.vlink} href="/help/instagram-story-reply-auto-dm">Story reply auto-DMs</Link>, then check <Link className={s.vlink} href="/pricing">pricing</Link> and <Link className={s.vlink} href="/features">all features</Link>.
        </p>
      </MediaRow>

      <MediaRow rev media={MEDIA.replyingAtDesk} mock={<MockConnect />}>
        <p className="eyebrow">Safety</p>
        <h2>Is Instagram auto DM <em className="s">safe?</em></h2>
        <p>
          Yes, when it runs on the official Meta API. {BRAND.name} connects through Meta&apos;s own login, so we never see or store your Instagram password. We only message people who commented or replied first, we respect Meta&apos;s rate limits, and we follow the 24-hour messaging window: replies are sent while the conversation is open, never as cold spam.
        </p>
      </MediaRow>

      <Faq title="Instagram auto DM questions" faqs={faqs} />

      <FinalPanel title={<>Turn your next comment section <em className="s">into leads</em></>}>
        <p>Start free. No credit card. Connect Instagram in one tap.</p>
        <Link className="btn" href="/signup">Start free <span aria-hidden="true">→</span></Link>
      </FinalPanel>
    </PublicShell>
  );
}
