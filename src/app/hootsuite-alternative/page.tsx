import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { LIVE_PLATFORMS_TEXT, OFFICIAL_API_ANSWER, PLATFORMS_ANSWER } from "@/lib/platform-support";
import { priceSummary } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";
import { ComparePage, CompareRow } from "@/components/compare/ComparePage";
import { MockCommentToDm } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: "Hootsuite Alternative for Instagram Auto-DM | Poskoo" },
  description:
    "An Instagram scheduler with comment-to-DM automation, email capture and a link-in-bio page on a free plan. A simpler Hootsuite alternative for Instagram.",
  alternates: { canonical: "/hootsuite-alternative" },
});

const whySwitch = [
  { no: "01 / Instagram", title: "Built for Instagram growth", text: "Schedule your posts and reply to every keyword comment with a DM from the same place, instead of a big suite plus a separate chatbot tool." },
  { no: "02 / Pricing", title: "Simple, clear pricing", text: `Scheduling, comment-to-DM, a link-in-bio page and lead capture live in one ${BRAND.name} account. Start on the Free plan and upgrade when you need more.` },
  { no: "03 / Leads", title: "Leads from every post", text: "Ask for an email in the DM before the link is sent, so every comment on a scheduled post can become a lead." },
];

const compare: [string, string, string, string][] = [
  ["Post scheduling", "Yes", "Yes", "No"],
  ["Calendar view", "Yes", "Yes", "No"],
  ["Instagram publishing", "Yes", "Yes", "No"],
  ["Facebook publishing", "Yes", "Yes", "No"],
  ["Threads publishing", "Yes", "Yes", "No"],
  ["Comment-to-DM automation", "Yes", "Check their site", "Yes"],
  ["Email capture in DMs", "Yes", "Check their site", "Yes"],
  ["AI DM message ideas", "Built, launching soon", "Check their site", "Yes"],
  ["Price", priceSummary(planReadiness()), "Check their site", "Check their site"],
];

const faqs = [
  { q: `Is ${BRAND.name} a Hootsuite alternative?`, a: `Yes, especially for Instagram. ${BRAND.name} schedules and publishes to ${LIVE_PLATFORMS_TEXT} on one calendar, and also sends an automatic DM to everyone who comments a keyword, with email capture built in. Hootsuite covers more networks and team features today.` },
  { q: "Can I import my Hootsuite schedule?", a: `Not yet. Add your upcoming posts in the ${BRAND.name} calendar and recreate your schedule there.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Does it use the official APIs only?", a: OFFICIAL_API_ANSWER },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Hootsuite alternative`,
    description:
      "An Instagram scheduler with comment-to-DM automation, email capture and a link-in-bio page on a free plan. A simpler Hootsuite alternative for Instagram.",
    url: `${BRAND.canonicalUrl}/hootsuite-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/hootsuite-alternative#software`,
  featureList: [
    "Post scheduling with a calendar view",
    `Publishing to ${LIVE_PLATFORMS_TEXT}`,
    "Comment-to-DM automation",
    "Email capture in DMs",
  ],
};

export default async function HootsuiteAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const compareRows = compare.map(row => row[0].startsWith("AI ") && ai ? [row[0], "Yes", row[2], row[3]] : row);
  return (
    <ComparePage
      slug="hootsuite"
      nav="hootsuite"
      versus="Hootsuite"
      breadcrumbs={[{ name: "Hootsuite alternative", path: "/hootsuite-alternative" }]}
      jsonLd={[ldJson(faqJsonLd), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>The Hootsuite alternative for Instagram that <em className="s">turns comments into leads</em></>,
        lede: <>{BRAND.name} is a Hootsuite alternative that schedules your posts to {LIVE_PLATFORMS_TEXT} and also DMs everyone who comments a keyword, so you can capture their email and track every lead. It starts on a $0 Free plan with no credit card; email capture is on Pro and Agency.</>,
      }}
      why={{ title: "Why Instagram creators switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs Hootsuite vs ManyChat</>,
        intro: <>Hootsuite is a social media management suite from Vancouver, Canada, founded in 2008. Teams use it to schedule posts, answer messages in one inbox and report on many networks, including Instagram, Facebook, LinkedIn, X, TikTok, Pinterest and YouTube, on paid plans. ManyChat automates DMs but does not schedule posts. {BRAND.name} does Instagram scheduling and comment-to-DM in one tool.</>,
        head: ["Feature", BRAND.name, "Hootsuite", "ManyChat"],
        rows: compareRows,
        after: <p className="small">Competitor features and prices change. Check their websites for current plans.</p>,
      }}
      faq={{ title: "Hootsuite alternative questions", items: faqs }}
      cta={{ title: <>Schedule your posts and turn comments into <em className="s">leads</em></>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[
        { href: "/instagram-scheduler", label: "Instagram scheduler" },
        { href: "/instagram-auto-dm", label: "Instagram auto DM" },
        { href: "/", label: "See the full product" },
      ]}
    >
      <CompareRow
        eyebrow="How it works"
        title={<>Plan a post, attach an <em className="s">auto-DM rule</em></>}
        text={<>When you schedule a post in the {BRAND.name} calendar, you can attach a comment-to-DM rule to it. The rule stays off until the post goes live, then switches on by itself, so the first people who comment get your link straight away.</>}
        points={[
          { title: "1. Schedule the post", text: "Pick the time and write a caption that asks people to comment a keyword such as GUIDE." },
          { title: "2. Attach the DM rule", text: "Set the keyword and the message with your link. It switches on when the post is published." },
        ]}
        media={SITE.agenciesTeamMeeting}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
