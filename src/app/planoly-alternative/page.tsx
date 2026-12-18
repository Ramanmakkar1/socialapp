import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { LIVE_PLATFORMS_TEXT, PLATFORMS_ANSWER } from "@/lib/platform-support";
import { StaySection, SwitchSteps } from "@/components/CompareSections";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";
import { ComparePage } from "@/components/compare/ComparePage";
import { SITE } from "@/components/site/media";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: `Planoly Alternative With Instagram Auto-DM | ${BRAND.name}` },
  description:
    "A Planoly alternative that schedules Instagram posts and auto-DMs keyword commenters, with email capture and lead export. Facebook Pages and Threads too.",
  alternates: { canonical: "/planoly-alternative" },
});

const whyLook = [
  { no: "01 / One tool", title: "Scheduler plus comment-to-DM", text: "Planoly plans your grid and calendar well, but turning comments into DMs still means paying for a separate chat automation tool." },
  { no: "02 / One calendar", title: "One calendar for posts and rules", text: `In ${BRAND.name} you attach a comment-to-DM rule to a scheduled post. The rule switches on when the post goes live.` },
  { no: "03 / Leads", title: "Leads from scheduled content", text: "Ask for an email in the DM before the link is sent, so posts you planned weeks ahead can still fill a lead list." },
];

const compare: [string, string, string][] = [
  ["Instagram scheduling", "Yes", "Yes"],
  ["Calendar view", "Yes", "Yes"],
  ["Comment→DM keyword automation", "Yes", "Check their site"],
  ["AI DM message ideas", "Built, launching soon", "Check their site"],
  ["Email capture in DMs", "Yes", "Check their site"],
  ["Lead CSV export", "Yes", "Check their site"],
  ["Facebook / Threads publishing", "Yes", "Check their site"],
];

const switchSteps = [
  { title: "1. Connect Instagram", text: "Sign up, connect your Instagram Business or Creator account through Meta login. No password sharing." },
  { title: "2. Recreate your queue", text: "Add upcoming Instagram posts to the calendar. Paste captions from Planoly if you like." },
  { title: "3. Attach DM rules", text: "For lead posts, set a comment keyword and DM message on each scheduled post. Publish on time; commenters get the link in DMs." },
];

const faqs = [
  { q: `Is ${BRAND.name} a Planoly alternative?`, a: `Yes. ${BRAND.name} gives you a visual calendar that schedules and publishes to ${LIVE_PLATFORMS_TEXT} today, plus Instagram comment-to-DM automation, email capture and link tracking in the same subscription.` },
  { q: "Does Planoly send automatic DMs when someone comments?", a: "Planoly is built for planning and publishing visual content. Comment-to-DM automation is not part of Planoly itself; teams usually add a tool like ManyChat for that." },
  { q: "Can I import my Planoly media library or schedule?", a: `There is no Planoly import yet. Download assets from Planoly if needed, then upload them when you create posts in ${BRAND.name}. Most teams rebuild the next one to two weeks of posts in under ten minutes.` },
  { q: "Which platforms does each tool support?", a: `${PLATFORMS_ANSWER} Planoly supports additional networks; see their site for the current list.` },
  { q: "Is there a free plan?", a: `Yes. The Free plan is $0 forever and includes 2 social accounts, 10 scheduled posts per month and 500 auto-DMs per month. Every account starts on it.` },
];

const appJsonLd = {
  ...toolSoftwareJsonLd({ name: `${BRAND.name} Planoly alternative`, description: "A Planoly alternative that schedules Instagram posts and auto-DMs keyword commenters, with email capture and lead export.", url: `${BRAND.canonicalUrl}/planoly-alternative` }),
  "@id": `${BRAND.canonicalUrl}/planoly-alternative#software`,
  featureList: ["Post scheduling with a calendar view", `Publishing to ${LIVE_PLATFORMS_TEXT}`, "Comment-to-DM automation", "Email capture in DMs"],
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default async function PlanolyAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const compareRows = compare.map((row): [string, string, string] => (row[0] === "AI DM message ideas" && ai ? [row[0], "Yes", row[2]] : row));
  return (
    <ComparePage
      slug="planoly"
      nav="planoly"
      versus="Planoly"
      breadcrumbs={[{ name: "Planoly alternative", path: "/planoly-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>Planoly alternative with Instagram <em className="s">auto-DM</em> built in</>,
        lede: <>Keep a visual calendar for {LIVE_PLATFORMS_TEXT}, and auto-DM everyone who comments a keyword on your posts. Capture emails, track link clicks and export leads without a second subscription.</>,
      }}
      why={{ title: "Why people look for a Planoly alternative", cards: whyLook }}
      compare={{
        title: <>{BRAND.name} vs Planoly</>,
        intro: <>Planoly is a strong visual scheduler. {BRAND.name} keeps scheduling and adds comment-to-DM automation in one place. Here is an honest side-by-side.</>,
        head: ["Feature", BRAND.name, "Planoly"],
        rows: compareRows,
        after: <p className="small">Planoly features and plans change over time. Check their site for current details. We do not list their prices here.</p>,
      }}
      faq={{ title: "Planoly alternative questions", items: faqs }}
      cta={{ title: <>Schedule like Planoly. <em className="s">Auto-DM every commenter</em></>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[
        { href: "/instagram-scheduler", label: "Instagram scheduler" },
        { href: "/instagram-auto-dm", label: "Instagram auto DM" },
        { href: "/pricing", label: "Pricing" },
        { href: "/signup", label: "Sign up" },
      ]}
    >
      <StaySection name="Planoly" media={SITE.instagramPhoneTripodShoot}>
        Stay on Planoly if Pinterest, TikTok or other networks they support are core to your workflow, you rely on their Link in Bio product end to end, or you only need scheduling with no comment-to-DM at all. Planoly is a mature planner; there is no reason to switch if automation is not on your roadmap.
      </StaySection>

      <SwitchSteps steps={switchSteps} />
    </ComparePage>
  );
}
