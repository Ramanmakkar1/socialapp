import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { PLATFORMS_ANSWER, LIVE_PLATFORMS_TEXT, OFFICIAL_API_ANSWER } from "@/lib/platform-support";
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
  title: { absolute: `SocialBee Alternative with Instagram Auto-DM | ${BRAND.name}` },
  description:
    "Poskoo is a SocialBee alternative that schedules Instagram, Facebook and Threads posts and auto-DMs every keyword commenter to capture leads. Free plan.",
  alternates: { canonical: "/socialbee-alternative" },
});

const whySwitch = [
  { no: "01 / One tool", title: "Scheduling + auto-DM in one tool", text: `Plan and publish posts to ${LIVE_PLATFORMS_TEXT}, then reply to every keyword comment with a DM — without juggling a scheduler and a separate chatbot tool.` },
  { no: "02 / Free to start", title: "Start on the Free plan", text: `${BRAND.name} Free includes 2 social accounts, 10 scheduled posts / month and 500 auto-DMs / month.` },
  { no: "03 / Leads", title: "Leads from every post", text: "Ask for an email in the DM before the link is sent, so every comment on a scheduled post can become a lead." },
];

const compare: [string, string, string, string][] = [
  ["Social media scheduling", "Yes", "Yes", "Yes"],
  [`Publishing to ${LIVE_PLATFORMS_TEXT}`, "Yes", "Check their site", "Check their site"],
  ["Instagram comment-to-DM automation", "Yes", "Check their site", "Check their site"],
  ["Email capture in the DM", "Yes", "Check their site", "Check their site"],
  ["AI caption ideas", "Built, launching soon", "Check their site", "Check their site"],
  ["AI DM message ideas", "Yes", "Check their site", "Check their site"],
  ["Lead tracking from comment to DM", "Yes", "Check their site", "Check their site"],
  ["Price", priceSummary(planReadiness()), "Check their site", "Check their site"],
];

const faqs = [
  { q: `Is ${BRAND.name} a SocialBee alternative?`, a: `Yes. ${BRAND.name} schedules and publishes your posts, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "What is SocialBee?", a: "SocialBee is a social media scheduler built around content categories. For its exact features and plans, see their site — this page focuses on what Poskoo does." },
  { q: "Can I import my SocialBee categories?", a: `Not yet. Recreate your posts in the ${BRAND.name} calendar and rebuild your categories there.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Does it use the official APIs?", a: OFFICIAL_API_ANSWER },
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
    name: `${BRAND.name} SocialBee alternative`,
    description: "A SocialBee alternative that schedules social posts and auto-DMs Instagram keyword commenters, with email capture.",
    url: `${BRAND.canonicalUrl}/socialbee-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/socialbee-alternative#software`,
  featureList: [
    "Post scheduling with a calendar view",
    `Publishing to ${LIVE_PLATFORMS_TEXT}`,
    "Comment-to-DM automation",
    "Email capture in DMs",
  ],
};

export default async function SocialBeeAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const compareRows = compare.map((row): [string, string, string, string] => row[0].startsWith("AI ") && ai ? [row[0], "Yes", row[2], row[3]] : row);
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  return (
    <ComparePage
      slug="socialbee"
      nav="socialbee"
      versus="SocialBee"
      breadcrumbs={[{ name: "SocialBee alternative", path: "/socialbee-alternative" }]}
      jsonLd={[ldJson(faqJsonLdFor(faqItems)), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>A SocialBee alternative that also <em className="s">auto-DMs every comment</em></>,
        lede: <>{BRAND.name} is a good SocialBee alternative: it schedules posts to {LIVE_PLATFORMS_TEXT} and auto-DMs everyone who comments a keyword on Instagram. {ai ? "Capture their email, write captions with AI and track every lead." : "Capture their email and track every lead."}</>,
      }}
      why={{ title: "Why people switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs SocialBee</>,
        intro: <>SocialBee is a social media scheduler built around content categories. For its exact features and plans, see their site. {BRAND.name} adds comment-to-DM automation and email capture in the same plan.</>,
        head: ["Feature", BRAND.name, "SocialBee", "SocialBee + separate DM tool"],
        rows: compareRows,
      }}
      faq={{ title: "SocialBee alternative questions", items: faqItems }}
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
        media={SITE.tiktokCreatorTalkingToPhone}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
