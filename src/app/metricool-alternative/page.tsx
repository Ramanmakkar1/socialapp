import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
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
  title: { absolute: "Metricool Alternative: Instagram Auto-DMs | Poskoo" },
  description:
    "Compare Poskoo with Metricool: schedule social posts, add Instagram comment-to-DM automation, capture leads and start free with no credit card today.",
  alternates: { canonical: "/metricool-alternative" },
});

const whyLook = [
  {
    no: "01 / One tool",
    title: "Scheduler plus comment-to-DM",
    text: "Metricool focuses on scheduling and analytics across many networks. If your plan does not cover comment-to-DM keyword automation, turning comments into DMs means adding a separate chatbot tool.",
  },
  {
    no: "02 / One calendar",
    title: "One calendar for posts and rules",
    text: `In ${BRAND.name} you attach a comment-to-DM rule to a scheduled post. The rule switches on when the post goes live.`,
  },
  {
    no: "03 / Leads",
    title: "Leads from scheduled content",
    text: "Ask for an email in the DM before the link is sent, so posts you planned weeks ahead can still fill a lead list.",
  },
];

const compare: [string, string, string][] = [
  ["Instagram scheduling", "Yes", "Yes"],
  ["Visual calendar", "Yes", "Yes"],
  ["Facebook & Threads publishing", "Yes", "Yes"],
  ["Comment→DM keyword automation", "Yes", "Check their site"],
  ["Email capture in the DM", "Yes", "Check their site"],
  ["AI DM message ideas", "Built, launching soon", "Check their site"],
  ["Lead CSV export", "Yes", "Check their site"],
  ["Price", priceSummary(planReadiness()), "See Metricool's site for current plans"],
];

const switchSteps = [
  { title: "1. Connect Instagram", text: "Sign up, connect your Instagram Business or Creator account through Meta login. No password sharing." },
  { title: "2. Recreate your queue", text: "Add upcoming Instagram posts to the calendar. Paste captions from Metricool if you like." },
  { title: "3. Attach DM rules", text: "For lead posts, set a comment keyword and DM message on each scheduled post. Publish on time; commenters get the link in DMs." },
];

const faqs = [
  { q: `Is ${BRAND.name} a Metricool alternative?`, a: `Yes, for Instagram. Metricool focuses on scheduling and analytics across many networks; check their site for the automation features your plan includes. ${BRAND.name} schedules and publishes your Instagram posts on a calendar, and also sends an automatic DM to everyone who comments a keyword, with email capture and AI caption ideas built in.` },
  { q: "Why do teams switch from Metricool?", a: `Metricool is built for scheduling and reporting across many networks, and teams that need comment-to-DM often pay for a second tool on top. ${BRAND.name} combines Instagram scheduling, comment-to-DM, AI captions and lead capture in one account, starting on the Free plan.` },
  { q: "Can I import my Metricool schedule?", a: `There is no Metricool import yet. Add your upcoming posts to the ${BRAND.name} calendar. Most teams rebuild the next one to two weeks of posts in under ten minutes.` },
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
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Metricool alternative`,
    description:
      "Metricool alternative for Instagram scheduling with comment-to-DM automation, lead capture and an inbox — schedule posts and turn commenters into leads.",
    url: `${BRAND.canonicalUrl}/metricool-alternative`,
  }),
  featureList: ["Instagram scheduling", "Comment-to-DM automation", "Email capture in DMs", "Lead CSV export"],
};

export default async function MetricoolAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const faqItems = ai ? faqs : faqs.map((f) => ({ ...f, a: withoutAiClaims(f.a) }));
  const compareRows = compare.map((row): [string, string, string] => (row[0].startsWith("AI ") && ai ? [row[0], "Yes", row[2]] : row));
  return (
    <ComparePage
      slug="metricool"
      nav="metricool"
      versus="Metricool"
      breadcrumbs={[{ name: "Metricool alternative", path: "/metricool-alternative" }]}
      jsonLd={[ldJson(appJsonLd), ldJson(faqJsonLdFor(faqItems))]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>Metricool alternative with Instagram <em className="s">auto-DM</em> built in</>,
        lede: <>Yes, {BRAND.name} is a Metricool alternative for teams that want Instagram scheduling plus comment-to-DM automation in one account. It schedules your {LIVE_PLATFORMS_TEXT} posts and auto-DMs every keyword commenter, while Metricool focuses on scheduling and analytics across many networks. {BRAND.name} also captures emails in the DM and exports your leads, all in one account. The Free plan costs $0.</>,
      }}
      why={{ title: "Why people look for a Metricool alternative", cards: whyLook }}
      compare={{
        title: <>{BRAND.name} vs Metricool</>,
        intro: <>Metricool is a social media management tool for scheduling and analytics across many networks. {BRAND.name} keeps <Link href="/instagram-scheduler">Instagram scheduling</Link> and adds <Link href="/instagram-auto-dm">comment-to-DM automation</Link> in one place. Here is an honest side-by-side.</>,
        head: ["Feature", BRAND.name, "Metricool"],
        rows: compareRows,
        before: (
          <>
            <h3>How scheduling and automation differ</h3>
            <p>Both tools schedule posts on a calendar, but Metricool centers on multi-network publishing and analytics, while {BRAND.name} pairs scheduling with automation: a comment keyword triggers an automatic DM, and the DM can capture the commenter&apos;s email before sending the link. In Metricool, that lead flow needs a separate chatbot tool.</p>
          </>
        ),
        after: <p className="small">Metricool features and plans change over time. Check Metricool&apos;s site for current plans. We do not list their prices here.</p>,
      }}
      faq={{ title: "Metricool alternative questions", items: faqItems }}
      cta={{ title: <>Schedule like Metricool. <em className="s">Auto-DM every commenter</em></>, text: <>Start free. No credit card. Connect Instagram in one tap. Compare <Link href="/pricing">Free and Pro plan pricing</Link>.</> }}
      links={[{ href: "/", label: "See the full product" }]}
    >
      <StaySection name="Metricool" media={SITE.blueskyLaptopOnSofa}>
        Stay on Metricool if you need its scheduling and reporting end to end — multi-network publishing, analytics across many networks and workflows — and you do not need comment-to-DM automation. Metricool is a mature platform; there is no reason to switch if you do not need Instagram comment-to-DM.
      </StaySection>

      <SwitchSteps steps={switchSteps} />
    </ComparePage>
  );
}
