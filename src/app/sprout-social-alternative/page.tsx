import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { PLATFORMS_ANSWER, LIVE_PLATFORMS_TEXT, OFFICIAL_API_ANSWER } from "@/lib/platform-support";
import { priceSummary } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { withoutAiClaims } from "@/lib/aiClaims";
import { StaySection, SwitchSteps } from "@/components/CompareSections";
import { ComparePage } from "@/components/compare/ComparePage";
import { SITE } from "@/components/site/media";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: "Sprout Social Alternative for Instagram Auto-DM | Poskoo" },
  description:
    "A Sprout Social alternative that schedules Instagram posts and auto-DMs every keyword comment, with email capture and lead export in one tool.",
  alternates: { canonical: "/sprout-social-alternative" },
});

const whyLook = [
  { no: "01 / One tool", title: "Scheduler plus comment-to-DM", text: "Sprout Social is priced per seat. If your plan does not cover comment-to-DM keyword automation, turning comments into DMs means adding a separate chatbot tool." },
  { no: "02 / One calendar", title: "One calendar for posts and rules", text: `In ${BRAND.name} you attach a comment-to-DM rule to a scheduled post. The rule switches on when the post goes live.` },
  { no: "03 / Leads", title: "Leads from scheduled content", text: "Ask for an email in the DM before the link is sent, so posts you planned weeks ahead can still fill a lead list." },
];

const AI_ROW = "AI DM message ideas";
const compare: [string, string, string][] = [
  ["Instagram scheduling", "Yes", "Yes"],
  ["Visual calendar", "Yes", "Yes"],
  ["Facebook & Threads publishing", "Yes", "Yes"],
  ["Comment→DM keyword automation", "Yes", "Check their site"],
  ["Email capture in the DM", "Yes", "Check their site"],
  [AI_ROW, "Built, launching soon", "Check their site"],
  ["Lead CSV export", "Yes", "Check their site"],
  ["Price", priceSummary(planReadiness()), "Per-seat pricing"],
];

const switchSteps = [
  { title: "1. Connect Instagram", text: "Sign up, connect your Instagram Business or Creator account through Meta login. No password sharing." },
  { title: "2. Recreate your queue", text: "Add upcoming Instagram posts to the calendar. Paste captions from Sprout Social if you like." },
  { title: "3. Attach DM rules", text: "For lead posts, set a comment keyword and DM message on each scheduled post. Publish on time; commenters get the link in DMs." },
];

const faqs = [
  { q: `Is ${BRAND.name} a Sprout Social alternative?`, a: `Yes, for Instagram. Sprout Social is an enterprise social media suite priced per seat; check their site for the automation features your plan includes. ${BRAND.name} schedules and publishes your Instagram posts on a calendar, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "Why do teams switch from Sprout Social?", a: `Per-seat pricing adds up as the team grows, and teams that need comment-to-DM often pay for a second tool on top. ${BRAND.name} combines Instagram scheduling, comment-to-DM, AI captions and lead capture in one account, starting on the Free plan.` },
  { q: "Can I import my Sprout Social schedule?", a: `There is no Sprout Social import yet. Add your upcoming posts to the ${BRAND.name} calendar. Most teams rebuild the next one to two weeks of posts in under ten minutes.` },
  { q: "Which platforms are supported?", a: PLATFORMS_ANSWER },
  { q: "Is there a free plan?", a: `Yes. The Free plan is $0 and includes Instagram scheduling and 500 auto-DMs a month. Every account starts on it, and you can upgrade to Pro or Agency any time.` },
  { q: "Does it use the official APIs only?", a: OFFICIAL_API_ANSWER },
];

function faqJsonLdFor(items: typeof faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

const appJsonLd = {
  ...toolSoftwareJsonLd({ name: `${BRAND.name} Sprout Social alternative`, description: "A Sprout Social alternative that schedules Instagram posts and auto-DMs keyword commenters, with email capture and lead export.", url: `${BRAND.canonicalUrl}/sprout-social-alternative` }),
  "@id": `${BRAND.canonicalUrl}/sprout-social-alternative#software`,
};

export default async function SproutSocialAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const compareRows = compare.map((row): [string, string, string] => (row[0] === AI_ROW && ai ? [row[0], "Yes", row[2]] : row));
  return (
    <ComparePage
      slug="sprout-social"
      nav="sprout"
      versus="Sprout Social"
      breadcrumbs={[{ name: "Sprout Social alternative", path: "/sprout-social-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLdFor(faqItems)).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>Sprout Social alternative with Instagram <em className="s">auto-DM</em> built in</>,
        lede: <>Sprout Social is an enterprise suite priced per seat. {BRAND.name} schedules posts to {LIVE_PLATFORMS_TEXT} and auto-DMs every keyword commenter, so you can capture emails and export leads in one account, starting free.</>,
      }}
      why={{ title: "Why people look for a Sprout Social alternative", cards: whyLook }}
      compare={{
        title: <>{BRAND.name} vs Sprout Social</>,
        intro: <>Sprout Social is a full enterprise social media management suite priced per seat. {BRAND.name} keeps Instagram scheduling and adds comment-to-DM automation in one place. Here is an honest side-by-side.</>,
        head: ["Feature", BRAND.name, "Sprout Social"],
        rows: compareRows,
        after: <p className="small">Sprout Social features and per-seat prices change over time. Check their site for current details. We do not list their prices here.</p>,
      }}
      faq={{ title: "Sprout Social alternative questions", items: faqItems }}
      cta={{ title: <>Schedule like Sprout Social. <em className="s">Auto-DM every commenter</em></>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[{ href: "/", label: "See the full product" }]}
    >
      <StaySection name="Sprout Social" media={SITE.planningNotebookAndLaptop}>
        Stay on Sprout Social if you need its enterprise suite end to end — multi-network publishing, social listening, reporting for large teams and workflows — and per-seat pricing works for your team size. Sprout Social is a mature platform; there is no reason to switch if you do not need comment-to-DM automation.
      </StaySection>

      <SwitchSteps steps={switchSteps} />
    </ComparePage>
  );
}
