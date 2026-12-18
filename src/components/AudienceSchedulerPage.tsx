import Link from "next/link";
import type { ReactNode } from "react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import type { AnimName } from "@/components/AnimArt";
import { StaySection } from "@/components/CompareSections";
import { MediaBlock } from "@/components/site/MediaBlock";
import { AUDIENCE_MEDIA, MEDIA, SITE, type Media } from "@/components/site/media";
import { MockBio, MockChart, MockCommentToDm, MockConnect, MockEmailAsk, MockKeyword, MockLeads, MockNetworkPost, MockPickTime, MockQueue, MockThread, MockWeek } from "@/components/home/HomeMocks";
import { MockInbox } from "@/components/product/ProductMocks";
import { Bento, Checks, Faq, FinalPanel, Head, MediaRow, RelatedChips, StepsPanel } from "@/components/product/ProductSections";
import { BRAND } from "@/lib/brand";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { faqJsonLd, ldJson, toolSoftwareJsonLd } from "@/lib/tool-schema";

// Layout for the "social media scheduler for <audience>" pages, in the homepage vocabulary: a footage hero with a
// mock-up, the jobs to be done as a footage bento, the example workflow as the numbered steps panel, the
// "built for" list as a photo row with checklist cards, the honest limits note, FAQ and the dark final panel.
// Each page passes its own copy; the pictures and mock-ups per audience are chosen below (none repeats on a page).

export type AudiencePageContent = {
  path: string;
  crumb: string;
  description: string;
  pill: string;
  h1Lead: string;
  h1Em: string;
  lede: string;
  /** Legacy illustration names (no longer shown: the art per audience is chosen in ART below). */
  heroArt: AnimName;
  heroArtLabel: string;
  jobsTitle: string;
  jobsIntro: string;
  jobs: { title: string; text: string }[];
  workflowTitle: string;
  workflow: { title: string; text: string }[];
  featuresEyebrow: string;
  featuresTitle: string;
  featuresEm: string;
  featuresIntro: string;
  features: { name: string; text: string }[];
  featuresArt: AnimName;
  featuresArtLabel: string;
  limitsTitle: string;
  limits: string;
  faqs: { q: string; a: string }[];
  related: { href: string; label: string }[];
  ctaTitle: string;
  ctaEm: string;
  ctaText: string;
  featureList: string[];
};

type Art = { hero: ReactNode; tiles: [Media, Media]; jobs: ReactNode[]; steps: ReactNode[]; row: Media; rowMock: ReactNode };

// Per audience: hero mock, footage for the first two jobs, mocks for every job and step, and the row picture.
const ART: Record<string, Art> = {
  "/social-media-scheduler-for-creators": {
    hero: <MockPickTime />,
    tiles: [MEDIA.creatorAtHome, SITE.replyingTypingCloseup],
    jobs: [<MockNetworkPost key="a" id="youtube" network="YouTube" kind="Short" />, <MockCommentToDm key="b" />, <MockThread key="c" />, <MockEmailAsk key="d" />],
    steps: [<MockWeek key="a" />, <MockQueue key="b" />, <MockKeyword key="c" />, <MockLeads key="d" />],
    row: SITE.youtubeCreatorTalkingToCamera,
    rowMock: <MockBio />,
  },
  "/social-media-scheduler-for-coaches": {
    hero: <MockLeads />,
    tiles: [SITE.linkedinLaptopBrightOffice, SITE.replyingTypingCloseup],
    jobs: [<MockNetworkPost key="a" id="linkedin" network="LinkedIn" kind="Post" />, <MockEmailAsk key="b" />, <MockThread key="c" />, <MockChart key="d" />],
    steps: [<MockPickTime key="a" />, <MockKeyword key="b" />, <MockCommentToDm key="c" />, <MockInbox key="d" />],
    row: MEDIA.coach,
    rowMock: <MockWeek />,
  },
  "/social-media-scheduler-for-ecommerce": {
    hero: <MockWeek />,
    tiles: [SITE.ordersPackingTogether, MEDIA.handsReplying],
    jobs: [<MockQueue key="a" />, <MockCommentToDm key="b" />, <MockChart key="c" />, <MockEmailAsk key="d" />],
    steps: [<MockNetworkPost key="a" id="threads" network="Threads" kind="Thread" />, <MockPickTime key="b" />, <MockThread key="c" />, <MockLeads key="d" />],
    row: SITE.ordersPackingBoxes,
    rowMock: <MockInbox />,
  },
};
const FALLBACK: Art = {
  hero: <MockQueue />,
  tiles: [SITE.planningNotebookAndLaptop, SITE.replyingTypingCloseup],
  jobs: [<MockWeek key="a" />, <MockCommentToDm key="b" />, <MockLeads key="c" />, <MockChart key="d" />],
  steps: [<MockConnect key="a" />, <MockPickTime key="b" />, <MockKeyword key="c" />, <MockEmailAsk key="d" />],
  row: MEDIA.creatorRingLight,
  rowMock: <MockBio />,
};

export function AudienceSchedulerPage({ c }: { c: AudiencePageContent }) {
  const art = ART[c.path] ?? FALLBACK;
  const slug = c.path.replace("/social-media-scheduler-for-", "");
  const appJsonLd = {
    ...toolSoftwareJsonLd({
      name: `${BRAND.name} ${c.crumb.toLowerCase()}`,
      description: c.description,
      url: `${BRAND.canonicalUrl}${c.path}`,
    }),
    featureList: c.featureList,
    offers: softwareOffers(planReadiness()),
  };

  return (
    <PublicShell className={s.sched} breadcrumbs={[{ name: c.crumb, path: c.path }]}>
      {[appJsonLd, faqJsonLd(c.faqs)].map((data) => (
        <script key={data["@type"]} type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data) }} />
      ))}

      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">{c.pill}</span>
          <p className="eyebrow">{c.crumb}</p>
          <h1>
            {c.h1Lead} <em className="s mark">{c.h1Em}</em>
          </h1>
          <p className="lede">{c.lede}</p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">Start free <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-line" href="/pricing">See plans and pricing</Link>
          </div>
          <p className="small">Free plan included. No credit card needed.</p>
        </div>
        <div className="hero-art"><MediaBlock priority media={AUDIENCE_MEDIA[slug] ?? MEDIA.planningAtDesk} mock={art.hero} /></div>
      </header>

      <section>
        <div className="wrap">
          <Head eyebrow="Jobs to be done" title={c.jobsTitle}><p>{c.jobsIntro}</p></Head>
          <Bento
            tiles={c.jobs.map((job, i) => ({
              key: job.title,
              no: String(i + 1).padStart(2, "0"),
              title: job.title,
              text: job.text,
              media: i < 2 ? art.tiles[i] : undefined,
              mock: art.jobs[i],
            }))}
          />
        </div>
      </section>

      <StepsPanel
        ordered
        eyebrow="Example workflow"
        title={c.workflowTitle}
        steps={c.workflow.map((step, i) => ({ key: step.title, title: step.title, text: step.text, mock: art.steps[i] }))}
      />

      <MediaRow media={art.row} mock={art.rowMock}>
        <p className="eyebrow">{c.featuresEyebrow}</p>
        <h2>{c.featuresTitle} <em className="s mark">{c.featuresEm}</em></h2>
        <p>{c.featuresIntro}</p>
        <Checks items={c.features.map((f) => ({ key: f.name, body: <><strong>{f.name}:</strong> {f.text}</> }))} />
      </MediaRow>

      <StaySection name={BRAND.name} title={c.limitsTitle}>{c.limits}</StaySection>

      <Faq
        title={`${c.crumb} FAQs`}
        faqs={c.faqs}
        openFirst
        after={<RelatedChips label="Related:" links={c.related} />}
      />

      <FinalPanel title={<>{c.ctaTitle} <em className="s">{c.ctaEm}</em></>}>
        <p>{c.ctaText}</p>
        <Link className="btn" href="/signup">Start free <span aria-hidden="true">→</span></Link>
      </FinalPanel>
    </PublicShell>
  );
}
