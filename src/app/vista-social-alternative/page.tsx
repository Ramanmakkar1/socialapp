import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { PLATFORMS_ANSWER, LIVE_PLATFORMS_TEXT, OFFICIAL_API_ANSWER } from "@/lib/platform-support";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";
import { priceSummary } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { withoutAiClaims } from "@/lib/aiClaims";
import { ComparePage, CompareRow } from "@/components/compare/ComparePage";
import { MockCommentToDm } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): statically generate and refresh hourly.
export const revalidate = 3600;

export const metadata: Metadata = withSocial({
  title: { absolute: `Vista Social Alternative with Instagram Auto-DM | ${BRAND.name}` },
  description:
    "Poskoo is a Vista Social alternative: schedule Instagram, Facebook, Threads, YouTube and LinkedIn posts and auto-DM every keyword commenter. Free plan.",
  alternates: { canonical: "/vista-social-alternative" },
});

const whySwitch = [
  { no: "01 / One tool", title: "Scheduling + auto-DM in one tool", text: `Plan and publish posts to ${LIVE_PLATFORMS_TEXT}, then reply to every keyword comment with a DM — without juggling a scheduler and a separate chatbot tool.` },
  { no: "02 / Free to start", title: "Start on the Free plan", text: `${BRAND.name} Free includes 2 social accounts, 10 scheduled posts / month and 500 auto-DMs / month.` },
  { no: "03 / Leads", title: "Leads from every post", text: "Ask for an email in the DM before the link is sent, so every comment on a scheduled post can become a lead." },
];

const faqs = [
  { q: `Is ${BRAND.name} a Vista Social alternative?`, a: `Yes. ${BRAND.name} schedules and publishes your posts, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "What is Vista Social?", a: "Vista Social is a social media management tool for scheduling, engagement and reporting. For its exact features and plans, see their site." },
  { q: "Can I move my Vista Social schedule to Poskoo?", a: `Not yet. Recreate your upcoming posts in the ${BRAND.name} calendar and rebuild your queue there.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Does it use the official APIs?", a: OFFICIAL_API_ANSWER },
];

function faqJsonLd(items: typeof faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Vista Social alternative`,
    description:
      "Poskoo is a Vista Social alternative: schedule Instagram, Facebook, Threads, YouTube and LinkedIn posts and auto-DM every keyword commenter. Free plan.",
    url: `${BRAND.canonicalUrl}/vista-social-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/vista-social-alternative#software`,
  featureList: [
    "Post scheduling with a calendar view",
    `Publishing to ${LIVE_PLATFORMS_TEXT}`,
    "Comment-to-DM automation",
    "Email capture in DMs",
  ],
};

export default async function VistaSocialAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const compare: [string, string, string, string][] = [
    ["Social media scheduling", "Yes", "Check their site", "Check their site"],
    [`Publishing to ${LIVE_PLATFORMS_TEXT}`, "Yes", "Check their site", "Check their site"],
    ["Instagram comment-to-DM automation", "Yes", "Check their site", "Check their site"],
    ["Email capture in the DM", "Yes", "Check their site", "Check their site"],
    ["AI caption ideas", ai ? "Yes" : "Built, launching soon", "Check their site", "Check their site"],
    ["AI DM message ideas", ai ? "Yes" : "Built, launching soon", "Check their site", "Check their site"],
    ["Lead tracking from comment to DM", "Yes", "Check their site", "Check their site"],
    ["Price", priceSummary(planReadiness()), "Check their site", "Check their site"],
  ];

  return (
    <ComparePage
      slug="vista-social"
      nav="vistasocial"
      versus="Vista Social"
      breadcrumbs={[{ name: "Vista Social alternative", path: "/vista-social-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLd(faqItems)).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>A Vista Social alternative that also <em className="s">auto-DMs every comment</em></>,
        lede: <>{BRAND.name} is a good Vista Social alternative: it schedules posts to {LIVE_PLATFORMS_TEXT} and auto-DMs everyone who comments a keyword on Instagram. {ai ? "Capture their email, write captions with AI and track every lead." : "Capture their email and track every lead."}</>,
      }}
      why={{ title: "Why people switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs Vista Social</>,
        intro: <>Vista Social is a social media management tool for scheduling, engagement and reporting. For its exact features and plans, see their site. {BRAND.name} adds comment-to-DM automation and email capture in the same plan.</>,
        head: ["Feature", BRAND.name, "Vista Social", "Vista Social + separate DM tool"],
        rows: compare,
      }}
      faq={{ title: "Vista Social alternative questions", items: faqItems }}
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
        media={SITE.googleBusinessOpeningShop}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
