import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";
import { LIVE_PLATFORMS_TEXT, PLATFORMS_ANSWER, OFFICIAL_API_ANSWER } from "@/lib/platform-support";
import { priceSummary } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { withoutAiClaims } from "@/lib/aiClaims";
import { ComparePage, CompareRow } from "@/components/compare/ComparePage";
import { MockCommentToDm } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: `Buffer Alternative With Instagram Auto-DM | ${BRAND.name}` },
  description:
    "A Buffer alternative that schedules Instagram posts and auto-DMs keyword commenters, then captures their email. Facebook Pages, Threads and YouTube too.",
  alternates: { canonical: "/buffer-alternative" },
});

const whySwitch = [
  { no: "01 / One tool", title: "Scheduling + auto-DM in one tool", text: "Plan and publish your posts, then reply to every comment with a DM, without juggling a scheduler and a separate chatbot tool." },
  { no: "02 / One plan", title: "One subscription", text: `Scheduling, comment-to-DM, AI captions and lead capture all live in one ${BRAND.name} account. Start on Free; email capture is on Pro and Agency.` },
  { no: "03 / Leads", title: "Leads from every post", text: "Ask for an email in the DM before the link is sent, so every comment on a scheduled post can become a lead." },
];

const compare: [string, string, string, string][] = [
  ["Post scheduling", "Yes", "Yes", "Yes"],
  ["Calendar view", "Yes", "Yes", "Yes"],
  ["Instagram publishing", "Yes", "Yes", "Yes"],
  ["Facebook publishing", "Yes", "Yes", "Yes"],
  ["Threads publishing", "Yes", "Yes", "Yes"],
  ["Comment-to-DM automation", "Yes", "Check their site", "Yes"],
  ["Email capture in DMs", "Yes", "Check their site", "Yes"],
  ["AI DM message ideas", "Built, launching soon", "Check their site", "Yes"],
  ["Price", priceSummary(planReadiness()), "Check their site", "Check their site"],
];

const faqs = [
  { q: `Is ${BRAND.name} a Buffer alternative?`, a: `Yes. ${BRAND.name} schedules and publishes your posts like Buffer does, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "Can I import my existing Buffer schedule?", a: `Not yet. Add your upcoming posts in the ${BRAND.name} calendar and recreate your queue there.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Does it use the official APIs?", a: OFFICIAL_API_ANSWER },
];

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Buffer alternative`,
    description: "A Buffer alternative that schedules Instagram, Facebook Page and Threads posts and auto-DMs keyword commenters, with email capture.",
    url: `${BRAND.canonicalUrl}/buffer-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/buffer-alternative#software`,
  featureList: [
    "Post scheduling with a calendar view",
    `Publishing to ${LIVE_PLATFORMS_TEXT}`,
    "Comment-to-DM automation",
    "Email capture in DMs",
  ],
};

function faqJsonLdFor(items: typeof faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

export default async function BufferAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const compareRows = compare.map(row => row[0].startsWith("AI ") && ai ? [row[0], "Yes", row[2], row[3]] : row);
  return (
    <ComparePage
      slug="buffer"
      nav="buffer"
      versus="Buffer"
      breadcrumbs={[{ name: "Buffer alternative", path: "/buffer-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLdFor(faqItems)).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>The Buffer alternative that also <em className="s">turns comments into leads</em></>,
        lede: <>{BRAND.name} is a Buffer alternative that schedules your Instagram, Facebook Page and Threads posts and also DMs everyone who comments a keyword, so you can capture their email and track every lead. It starts on a $0 Free plan with no credit card; email capture is on Pro and Agency.</>,
      }}
      why={{ title: "Why people switch", cards: ai ? whySwitch : whySwitch.map((c) => ({ ...c, text: withoutAiClaims(c.text) })) }}
      compare={{
        title: <>{BRAND.name} vs Buffer</>,
        intro: <>Buffer is a social media scheduler founded in 2010. It queues and publishes posts to Instagram, Facebook, X, LinkedIn, TikTok, Pinterest, Threads, Bluesky, Mastodon, YouTube and Google Business Profile, and has a free plan for a few channels. To auto-DM people who comment, you would add a tool like ManyChat. {BRAND.name} does both.</>,
        head: ["Feature", BRAND.name, "Buffer", "Buffer + ManyChat"],
        rows: compareRows,
      }}
      faq={{ title: "Buffer alternative questions", items: faqItems }}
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
        media={SITE.replyingTypingCloseup}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
