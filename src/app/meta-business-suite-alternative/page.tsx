import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { StaySection } from "@/components/CompareSections";
import s from "@/components/site.module.css";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { ComparePage } from "@/components/compare/ComparePage";
import { SITE } from "@/components/site/media";
import { withoutAiClaims } from "@/lib/aiClaims";

export const metadata: Metadata = withSocial({
  title: { absolute: `Meta Business Suite Alternative for Instagram | ${BRAND.name}` },
  description:
    "Meta Business Suite alternative for Instagram: schedule posts on a calendar, auto-DM every keyword commenter, capture emails and export leads.",
  alternates: { canonical: "/meta-business-suite-alternative" },
});

export const revalidate = 600;

const whyLook = [
  {
    no: "01 / Reliability",
    title: "Posts stuck or failing",
    text: "Scheduled posts that sit in a failed or stuck state are the most common reason creators start looking for another scheduler. Most of the time the post never goes out and you only notice hours later.",
    body: <>Scheduled posts that sit in a failed or stuck state are the most common reason <Link className={s.vlink} href="/social-media-scheduler-for-creators">creators</Link> start looking for another scheduler. Most of the time the post never goes out and you only notice hours later.</>,
  },
  {
    no: "02 / Automation",
    title: "No keyword comment-to-DM",
    text: `Meta Business Suite has an inbox with automated replies; check Meta's help pages for what it can send when someone comments. ${BRAND.name} sends a DM with your link to everyone who comments your keyword, on every post you choose.`,
  },
  {
    no: "03 / Usability",
    title: "Clunky on mobile",
    text: "Planning on a phone can feel slow. Creators who plan on the go want a calendar and composer that stay quick and simple on a small screen.",
  },
];

const compare: [string, string, string][] = [
  ["Instagram scheduling", "Yes", "Yes"],
  ["Facebook Page publishing", "Yes", "Yes"],
  ["Comment→DM keyword automation with link delivery", "Yes", "Check their site"],
  ["Email capture in the DM", "Yes", "Check their site"],
  ["Lead / email list export (CSV)", "Yes", "Check their site"],
  ["AI caption ideas", "Built, launching soon", "Check their site"],
  ["Free plan", "Yes", "Yes"],
  ["Made by Meta", "No", "Yes"],
];

const faqs = [
  { q: `Is ${BRAND.name} a Meta Business Suite alternative?`, a: `Yes, for Instagram creators and small brands. ${BRAND.name} schedules your Instagram posts on a calendar and also sends an automatic DM with your link to everyone who comments a keyword, with email capture and AI caption ideas built in. Meta Business Suite is free and made by Meta; check Meta's help pages for its current automation options.` },
  { q: "Why do scheduled posts fail or get stuck in Meta Business Suite?", a: `Common causes are an expired Facebook or Instagram connection, a photo or video in a size or format Instagram does not accept, or a temporary sync problem between the Facebook Page and the Instagram account. Reconnecting the account and re-uploading the media in a supported format fixes most of them, and ${BRAND.name} publishes through the official Meta APIs.` },
  { q: "Can I use both tools at the same time?", a: `Yes. Many creators keep Meta Business Suite for ads and Page settings and use ${BRAND.name} for scheduling and comment-to-DM automation. Just avoid scheduling the same post in both tools so it is not published twice.` },
  { q: "Is there a free plan?", a: "Yes. The Free plan is $0 and includes Instagram scheduling and 500 auto-DMs a month. Every account starts on it, and you can upgrade to Pro or Agency any time." },
  { q: "Is it safe for my Instagram account?", a: "Poskoo uses Meta's official API and stays within its limits. We connect through the official Meta login and APIs, never ask for your password, never scrape, and follow Meta's messaging limits." },
];

const appJsonLd = {
  ...toolSoftwareJsonLd({ name: `${BRAND.name} Meta Business Suite alternative`, description: "A Meta Business Suite alternative that schedules Instagram and Facebook Page posts and auto-DMs keyword commenters, with email capture.", url: `${BRAND.canonicalUrl}/meta-business-suite-alternative` }),
  "@id": `${BRAND.canonicalUrl}/meta-business-suite-alternative#software`,
};

export default async function MetaBusinessSuiteAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const compareRows = compare.map((row): [string, string, string] => (row[0] === "AI caption ideas" && ai ? [row[0], "Yes", row[2]] : row));
  return (
    <ComparePage
      slug="meta-business-suite"
      nav="meta"
      versus="Meta Business Suite"
      breadcrumbs={[{ name: "Meta Business Suite alternative", path: "/meta-business-suite-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>Meta Business Suite alternative with Instagram <em className="s">auto-DM</em> built in</>,
        lede: <>Tired of posts that fail or get stuck in Meta Business Suite? {BRAND.name} schedules your Instagram and Facebook Page posts on a clear calendar and auto-DMs every keyword commenter, so you can {ai ? "capture emails, write captions with AI and export leads" : "capture emails and export leads"} in one place.</>,
      }}
      why={{
        title: "Why people look for a Meta Business Suite alternative",
        // Cards with a `body` show the linked version of their text (ComparePage renders `text` as-is).
        cards: whyLook.map((c) => ({ no: c.no, title: c.title, text: ("body" in c && c.body ? c.body : c.text) })),
        after: (
          <p className="small">
            See how the{" "}
            <Link className={s.vlink} href="/instagram-scheduler">Instagram scheduler</Link>
            {" "}and{" "}
            <Link className={s.vlink} href="/instagram-auto-dm">Instagram auto-DM</Link>
            {" "}work in {BRAND.name}.
          </p>
        ),
      }}
      compare={{
        title: <>{BRAND.name} vs Meta Business Suite</>,
        intro: <>Meta Business Suite is Meta&apos;s free tool for scheduling Facebook and Instagram posts, with an inbox that has basic automated replies. {BRAND.name} keeps Instagram scheduling and adds keyword comment-to-DM automation and lead capture. Here is an honest side-by-side.</>,
        head: ["Feature", BRAND.name, "Meta Business Suite"],
        rows: compareRows,
        after: <p className="small">Meta Business Suite features change over time. Check Meta&apos;s site for the current feature list.</p>,
      }}
      faq={{ title: "Meta Business Suite alternative questions", items: faqItems }}
      cta={{ title: <>Schedule without the stuck posts. <em className="s">Auto-DM every commenter</em></>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[{ href: "/", label: "See the full product" }]}
    >
      <StaySection name="Meta Business Suite" title="When Meta Business Suite is enough" media={SITE.restaurantsChefPlating}>
        Stay on Meta Business Suite if your posts publish without problems, you also run Meta ads from the same place, and you do not need comments turned into DMs with a link or an email list. It is free, made by Meta and covers basic Facebook and Instagram scheduling well. Switch when you want keyword comment-to-DM{ai ? ", lead capture and AI caption ideas" : " and lead capture"} in one tool.
      </StaySection>
    </ComparePage>
  );
}
