import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { PLATFORMS_ANSWER, LIVE_PLATFORMS_TEXT } from "@/lib/platform-support";
import { priceSummary } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { withoutAiClaims } from "@/lib/aiClaims";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";
import { ComparePage, CompareRow } from "@/components/compare/ComparePage";
import { MockCommentToDm } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: `Publer Alternative with Instagram Auto-DM | ${BRAND.name}` },
  description:
    "Poskoo is a Publer alternative that schedules Instagram, Facebook, Threads, LinkedIn, YouTube, Bluesky and Mastodon posts and auto-DMs keyword commenters.",
  alternates: { canonical: "/publer-alternative" },
});

const whySwitch = [
  { no: "01 / One tool", title: "Scheduling + auto-DM in one tool", text: `Plan and publish posts to ${LIVE_PLATFORMS_TEXT}, then reply to every keyword comment with a DM — without juggling a scheduler and a separate chatbot tool.` },
  { no: "02 / Free to start", title: "Start on the Free plan", text: `${BRAND.name} Free includes 2 social accounts, 10 scheduled posts / month and 500 auto-DMs / month.` },
  { no: "03 / Leads", title: "Leads from every post", text: "Ask for an email in the DM before the link is sent, so every comment on a scheduled post can become a lead." },
];

const compare: [string, string, string, string][] = [
  ["Social media scheduling", "Yes", "Yes", "Yes"],
  [`Publishing to ${LIVE_PLATFORMS_TEXT}`, "Yes", "Check their site", "Depends on the tools"],
  ["Instagram comment-to-DM automation", "Yes", "Check their site", "Depends on the DM tool"],
  ["Email capture in the DM", "Yes", "Check their site", "Depends on the DM tool"],
  ["AI caption ideas", "Built, launching soon", "Check their site", "Check their site"],
  ["AI DM message ideas", "Built, launching soon", "Check their site", "Depends on the DM tool"],
  ["Lead tracking from comment to DM", "Yes", "Check their site", "Depends on the DM tool"],
  ["Price", priceSummary(planReadiness()), "Check their site", "Two subscriptions"],
];

const faqs = [
  { q: `Is ${BRAND.name} a Publer alternative?`, a: `Yes. ${BRAND.name} schedules and publishes your posts, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "What is Publer?", a: "Publer is a social media scheduler that supports many social networks. For the details of its features and plans, see their site — this page focuses on what Poskoo does." },
  { q: "Can I import my existing Publer schedule?", a: `Not yet. Add your upcoming posts in the ${BRAND.name} calendar and recreate your queue there.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Does it use the official APIs?", a: "Yes. We connect through the official Meta login and APIs. We never ask for your password and never scrape." },
];

function faqJsonLdFor(items: typeof faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Publer alternative`,
    description:
      "Poskoo is a Publer alternative that schedules Instagram, Facebook, Threads, LinkedIn, YouTube, Bluesky and Mastodon posts and auto-DMs keyword commenters.",
    url: `${BRAND.canonicalUrl}/publer-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/publer-alternative#software`,
  featureList: ["Post scheduling with a calendar view", `Publishing to ${LIVE_PLATFORMS_TEXT}`, "Comment-to-DM automation", "Email capture in DMs"],
};

export default async function PublerAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const compareRows = compare.map(row => row[0].startsWith("AI ") && ai ? [row[0], "Yes", row[2], row[3]] : row);
  return (
    <ComparePage
      slug="publer"
      nav="publer"
      versus="Publer"
      breadcrumbs={[{ name: "Publer alternative", path: "/publer-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLdFor(faqItems)).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>A Publer alternative that also <em className="s">auto-DMs every comment</em></>,
        lede: <>Schedule your Instagram, Facebook Page and Threads posts, and let {BRAND.name} DM everyone who comments a keyword. {ai ? "Capture their email, write captions with AI and track every lead." : "Capture their email and track every lead."}</>,
      }}
      why={{ title: "Why people switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs Publer</>,
        intro: <>Publer is a social media scheduler for many networks. To auto-DM commenters you would add a separate chatbot tool. {BRAND.name} does both in one plan. See the Publer site for its exact features and plans.</>,
        head: ["Feature", BRAND.name, "Publer", "Publer + separate DM tool"],
        rows: compareRows,
      }}
      faq={{ title: "Publer alternative questions", items: faqItems }}
      cta={{ title: <>Schedule your posts and turn comments into <em className="s">leads</em></>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[
        { href: "/instagram-auto-dm", label: "Instagram auto DM" },
        { href: "/tools/instagram-caption-counter", label: "Instagram caption counter" },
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
        media={SITE.coachesHomeWorkoutFilming}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
