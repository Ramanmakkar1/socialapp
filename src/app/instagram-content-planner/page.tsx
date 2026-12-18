import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { faqJsonLd, ldJson } from "@/lib/tool-schema";
import { howToJsonLd } from "@/components/tools/seo";
import { MockComposer, MockPickTime } from "@/components/home/HomeMocks";
import { MediaBlock } from "@/components/site/MediaBlock";
import { SITE } from "@/components/site/media";
import { OkSymbol, SchedCta, SchedFaqSection } from "@/components/scheduler/NetworkSchedulerPage";
import { NetDetails, NetFormats, NetMedia, NetPost, type NetMock } from "@/components/scheduler/SchedulerMocks";
import c from "@/components/scheduler/scheduler.module.css";

const PATH = "/instagram-content-planner";
const PAGE_TITLE = "Instagram Content Planner: Hook to Scheduled Post";
const PAGE_DESCRIPTION =
  "Plan one Instagram post in five steps: draft a hook, write the caption, check image dimensions, preview the post, then schedule it with Poskoo.";

export const metadata: Metadata = withSocial({
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  alternates: { canonical: PATH },
});

const steps = [
  {
    no: "01 / Hook",
    title: "Draft a hook",
    text: "Get ready-to-copy hooks for your topic across eight styles — curiosity, mistake, how-to, myth, story, list, contrarian and result.",
    href: "/tools/instagram-hook-generator",
    cta: "Open the hook generator",
  },
  {
    no: "02 / Caption",
    title: "Write a caption",
    text: "Generate a caption with a hook, clean line breaks and a comment CTA, then tweak it until it sounds like you.",
    href: "/tools/instagram-caption-generator",
    cta: "Open the caption generator",
  },
  {
    no: "03 / Image",
    title: "Check image dimensions",
    text: "Confirm the right sizes for feed posts, Reels and Stories so your media is never cropped or compressed on upload.",
    href: "/tools/instagram-image-size",
    cta: "Open the image size guide",
  },
  {
    no: "04 / Preview",
    title: "Preview the post",
    text: "Drop in your photo and caption to see the post in a feed mockup and compare the square and portrait crops.",
    href: "/tools/instagram-post-preview",
    cta: "Open the post preview",
  },
  {
    no: "05 / Schedule",
    title: "Schedule it",
    text: "Pick a time on the calendar and Poskoo publishes the post for you — and can auto-DM everyone who comments.",
    href: "/instagram-scheduler",
    cta: "Open the Instagram scheduler",
  },
];

const faqs = [
  {
    q: "What is the best order to plan an Instagram post?",
    a: "Start with the hook, write the caption around it, check the image dimensions for the format you picked, preview the finished post, and schedule it last so nothing changes after you have seen it.",
  },
  {
    q: "Are the planning tools free?",
    a: "Yes. The hook generator, caption generator, image size guide and post preview are free and run in your browser — no sign-up needed.",
  },
  {
    q: "Do I need an account to schedule the post?",
    a: `No account is needed for the free tools. To schedule, create a free ${BRAND.name} account, connect Instagram with Meta's official login, and pick a publish time.`,
  },
  {
    q: "Can scheduling also trigger auto-DMs?",
    a: `Yes. In ${BRAND.name} you can attach a comment-to-DM rule to a scheduled post, so everyone who comments a keyword gets your link in their DMs right after it goes live.`,
  },
];

const faq = faqJsonLd(faqs);
const howTo = howToJsonLd({
  name: "How to plan an Instagram post in five steps",
  path: PATH,
  steps,
});

// WebPage + HowTo built from the same title, description and five steps the page renders.
const pageJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${BRAND.canonicalUrl}${PATH}#webpage`,
      url: `${BRAND.canonicalUrl}${PATH}`,
      name: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      inLanguage: "en",
      isPartOf: {
        "@type": "WebSite",
        "@id": `${BRAND.canonicalUrl}#website`,
        name: BRAND.name,
        url: BRAND.canonicalUrl,
      },
    },
    { "@type": howTo["@type"], name: howTo.name, step: howTo.step },
    { "@type": faq["@type"], mainEntity: faq.mainEntity },
  ],
};

const ig: NetMock = { id: "instagram", name: "Instagram", kind: "Post", photo: "photo-creator" };
// One mock-up per workflow step, in step order: hook, caption, image size, preview, schedule.
const stepArt = [
  <NetDetails key="hook" net={ig} fields={[["Curiosity", "The one setting nobody changes"], ["How-to", "Batch a week of posts in an hour"]]} />,
  <MockComposer key="caption" />,
  <NetFormats key="size" net={ig} formats={[["Feed post", "1080 × 1350"], ["Reel", "1080 × 1920"], ["Story", "1080 × 1920"]]} />,
  <NetMedia key="preview" net={ig} photos={["site/instagram-mounting-phone-on-tripod-card", "net-pinterest"]} count="Square and portrait" />,
  <MockPickTime key="schedule" />,
];

export default function InstagramContentPlannerPage() {
  return (
    <PublicShell className={`${s.sched} ${s.pub}`}
      breadcrumbs={[
        { name: "Tools", path: "/tools" },
        { name: "Instagram content planner", path: PATH },
      ]}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson(pageJsonLd) }}
      />
      <OkSymbol />
      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">Free planning toolkit</span>
          <p className="eyebrow">Instagram content planner</p>
          <h1>
            From hook to scheduled post, <em className="s mark">in five steps</em>
          </h1>
          <p className="lede">
            This free Instagram content planner walks you through one post in five steps — hook,
            caption, image size, preview, then schedule — with tools that run in your browser. When
            you are ready, a free {BRAND.name} account publishes the post at the time you pick.
          </p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/instagram-scheduler">
              Schedule a post <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn btn-line" href="#workflow">
              See the workflow
            </Link>
          </div>
        </div>
        <div className="hero-art"><MediaBlock priority media={SITE.instagramCreatorSettingUpTripod} mock={<NetPost net={ig} />} /></div>
      </header>

      <section id="workflow" className="howSection ipPanel ipGrad" style={{ scrollMarginTop: 24 }}>
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">The workflow</p>
            <h2>
              Five steps from <em className="s">idea to scheduled post</em>
            </h2>
          </div>
          <div className={`howGrid ${c.how5}`}>
            {steps.map((st, i) => (
              <article key={st.href} className="howStep">
                <div className="howArt">{stepArt[i]}</div>
                <span className="howHead"><span className="howNum" aria-hidden="true">{`0${i + 1}`}</span><span className="howNo">{st.no}</span></span>
                <h3>{st.title.replace(/-/g, "\u2011")}</h3>
                <p>{st.text}</p>
                <Link className="go" href={st.href}>
                  {st.cta} <span aria-hidden="true">→</span>
                </Link>
              </article>
            ))}
          </div>
          <div className={c.note}>
            <p className="small">
              Planning a comment keyword?{" "}
              <Link className={s.vlink} href="/tools/instagram-comment-to-dm-calculator">
                Estimate comments, DMs and link clicks →
              </Link>
            </p>
          </div>
        </div>
      </section>

      <SchedFaqSection faq={{ eyebrow: "Questions", title: "How do I plan an Instagram post?", items: faqs }} />

      <SchedCta cta={{
        title: <>Ready when the post is. <em className="s">Schedule it</em></>,
        text: <>Pick a time on the calendar and {BRAND.name} publishes it for you.</>,
        actions: (
          <Link className="btn" href="/instagram-scheduler">
            Open the Instagram scheduler <span aria-hidden="true">→</span>
          </Link>
        ),
        alt: "Two friends high-five next to a board of new leads",
      }} />
    </PublicShell>
  );
}
