import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { PLATFORMS_ANSWER, LIVE_PLATFORMS_TEXT, OFFICIAL_API_ANSWER } from "@/lib/platform-support";
import { priceSummary, softwareOffers } from "@/lib/plans";
import { publisherRef } from "@/lib/tool-schema";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { withoutAiClaims } from "@/lib/aiClaims";
import { ComparePage, CompareRow } from "@/components/compare/ComparePage";
import { MockCommentToDm } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const PATH = "/zoho-social-alternative";

export const metadata: Metadata = withSocial({
  title: { absolute: "Zoho Social Alternative: Instagram Auto-DM | Poskoo" },
  description:
    "Poskoo is a Zoho Social alternative: schedule Instagram, Facebook, Threads, YouTube, LinkedIn, Bluesky and Mastodon and auto-DM commenters. Free plan.",
  alternates: { canonical: PATH },
});

const whySwitch = [
  { no: "01 / One tool", title: "Scheduling + auto-DM in one tool", text: `Plan and publish posts to ${LIVE_PLATFORMS_TEXT}, then reply to every keyword comment with a DM — without juggling a scheduler and a separate chatbot tool.` },
  { no: "02 / Free to start", title: "Start on the Free plan", text: `${BRAND.name} Free includes 2 social accounts, 10 scheduled posts / month and 500 auto-DMs / month.` },
  { no: "03 / Leads", title: "Leads from every post", text: "Ask for an email in the DM before the link is sent, so every comment on a scheduled post can become a lead." },
];

const compare: [string, string, string, string][] = [
  ["Social media scheduling", "Yes", "Check the provider", "Check the provider"],
  [`Publishing to ${LIVE_PLATFORMS_TEXT}`, "Yes", "Check the provider", "Check the provider"],
  ["Instagram comment-to-DM automation", "Yes", "Check the provider", "Check the provider"],
  ["Email capture in the DM", "Yes", "Check the provider", "Check the provider"],
  ["AI caption ideas", "Built, launching soon", "Check the provider", "Check the provider"],
  ["AI DM message ideas", "Built, launching soon", "Check the provider", "Check the provider"],
  ["Lead tracking from comment to DM", "Yes", "Check the provider", "Check the provider"],
  ["Price", priceSummary(planReadiness()), "Check the provider", "Check the provider"],
];

const faqs = [
  { q: "Is Poskoo a Zoho Social alternative?", a: `Yes. ${BRAND.name} schedules and publishes your posts, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "What is Zoho Social?", a: "Zoho Social is the social media tool in the Zoho suite, aimed at businesses and agencies. See their site for current features and plans." },
  { q: "Can I import my Zoho Social schedule?", a: `Not yet. Add your upcoming posts in the ${BRAND.name} calendar and recreate your queue there.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Does it use the official APIs?", a: OFFICIAL_API_ANSWER },
];

const description =
  "Looking for a Zoho Social alternative? Poskoo schedules posts to 7 networks from one calendar, auto-DMs Instagram commenters and has a free plan to start.";

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: BRAND.name,
  url: `${BRAND.canonicalUrl}${PATH}`,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description,
  featureList: [
    "Social media post scheduling",
    `Publishing to ${LIVE_PLATFORMS_TEXT}`,
    "Instagram comment-to-DM automation",
    "Email capture in the DM",
    "Lead tracking from comment to DM",
  ],
  // Paid offers only once Pro/Agency checkout is live, matching /pricing.
  offers: softwareOffers(planReadiness()),
  publisher: publisherRef(),
};

function faqJsonLdFor(items: typeof faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

export default async function ZohoSocialAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const compareRows: [string, string, string, string][] = compare.map((r) =>
    r[0].startsWith("AI ") && ai ? [r[0], "Yes", r[2], r[3]] : r
  );
  return (
    <ComparePage
      slug="zoho-social"
      nav="zoho"
      versus="Zoho Social"
      breadcrumbs={[{ name: "Zoho Social alternative", path: PATH }]}
      jsonLd={[appJsonLd, faqJsonLdFor(faqItems)].map((data) => JSON.stringify(data).replace(/</g, "\\u003c"))}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>A Zoho Social alternative that also <em className="s">auto-DMs every comment</em></>,
        lede: <>Looking for a Zoho Social alternative? {BRAND.name} schedules your posts and auto-DMs everyone who comments a keyword, with a free plan and flat pricing instead of per-user seats.</>,
      }}
      why={{ title: "Why people switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs Zoho Social</>,
        intro: <>Zoho Social is the social media tool in the Zoho suite, aimed at businesses and agencies. For its exact features and plans, see their site. This page focuses on what Poskoo does.</>,
        head: ["Feature", BRAND.name, "Zoho Social", "Zoho Social + separate DM tool"],
        rows: compareRows,
      }}
      faq={{ title: "Zoho Social alternative questions", items: faqItems }}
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
        media={SITE.ordersPackingTogether}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
