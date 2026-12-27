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
  title: { absolute: `Later Alternative with Instagram Auto-DM & Leads | ${BRAND.name}` },
  description:
    "A Later alternative that schedules Instagram posts and auto-DMs keyword commenters, with email capture and lead export. Facebook Pages and Threads too.",
  alternates: { canonical: "/later-alternative" },
});

const whyLook = [
  { no: "01 / One tool", title: "Scheduler plus comment-to-DM", text: "Later plans your grid and calendar well, but turning comments into DMs often means adding a separate chat automation tool." },
  { no: "02 / One calendar", title: "One calendar for posts and rules", text: `In ${BRAND.name} you attach a comment-to-DM rule to a scheduled post. The rule switches on when the post goes live.` },
  { no: "03 / Leads", title: "Leads from scheduled content", text: "Ask for an email in the DM before the link is sent, so posts you planned weeks ahead can still fill a lead list." },
];

const AI_ROW = "AI caption ideas";
const compare: [string, string, string][] = [
  ["Networks you can schedule to", LIVE_PLATFORMS_TEXT, "Yes"],
  ["Visual calendar", "Yes", "Yes"],
  ["Comment→DM keyword automation", "Yes", "Check their site"],
  ["Email capture in the DM", "Yes", "Check their site"],
  ["Link click tracking", "Yes", "Check their site"],
  ["Lead CSV export", "Yes", "Check their site"],
  [AI_ROW, "Built, launching soon", "Check their site"],
];

const switchSteps = [
  { title: "1. Connect Instagram", text: "Sign up, connect your Instagram Business or Creator account through Meta login. No password sharing." },
  { title: "2. Recreate your queue", text: "Add upcoming Instagram posts to the calendar. Paste captions from Later if you like." },
  { title: "3. Attach DM rules", text: "For lead posts, set a comment keyword and DM message on each scheduled post. Publish on time; commenters get the link in DMs." },
];

const faqs = [
  { q: `Is ${BRAND.name} a Later alternative?`, a: `Yes. ${BRAND.name} gives you a visual calendar that schedules and publishes to ${LIVE_PLATFORMS_TEXT} today, plus Instagram comment-to-DM automation, email capture and link tracking in the same subscription.` },
  { q: "Does Later send automatic DMs when someone comments?", a: "Later is built for planning and publishing social content. Check Later's site for what its current plans include; many teams add a separate tool like ManyChat for comment-to-DM." },
  { q: "Can I import my Later media library or schedule?", a: `There is no Later import yet. Download assets from Later if needed, then upload them when you create posts in ${BRAND.name}. Most teams rebuild the next one to two weeks of posts in under ten minutes.` },
  { q: "Which platforms does each tool support?", a: `${PLATFORMS_ANSWER} Later supports additional networks such as Pinterest and TikTok; see their site for the current list.` },
  { q: "Is comment-to-DM allowed on Instagram?", a: `Yes, through the official Instagram API. ${BRAND.name} only messages people who commented first, uses Meta login, and never asks for your password.` },
];

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Later alternative`,
    description: "A Later alternative that schedules Instagram posts and auto-DMs keyword commenters, with email capture and lead export.",
    url: `${BRAND.canonicalUrl}/later-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/later-alternative#software`,
  featureList: [
    "Post scheduling with a calendar view",
    `Publishing to ${LIVE_PLATFORMS_TEXT}`,
    "Comment-to-DM automation",
    "Email capture in DMs",
  ],
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default async function LaterAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const compareRows = compare.map((row): [string, string, string] => (row[0] === AI_ROW && ai ? [row[0], "Yes", row[2]] : row));
  return (
    <ComparePage
      slug="later"
      nav="later"
      versus="Later"
      breadcrumbs={[{ name: "Later alternative", path: "/later-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: "Official Meta API · no password needed",
        title: <>Later alternative with Instagram <em className="s">auto-DM</em> built in</>,
        lede: <>{BRAND.name} is a Later alternative with a visual calendar for {LIVE_PLATFORMS_TEXT} that also auto-DMs everyone who comments a keyword on your posts. Capture emails, track link clicks and export leads. Start on a $0 Free plan; email capture and lead tracking are on Pro and Agency.</>,
      }}
      why={{ title: "Why people look for a Later alternative", cards: whyLook }}
      compare={{
        title: <>{BRAND.name} vs Later</>,
        intro: <>Later is a strong visual scheduler. {BRAND.name} keeps scheduling and adds comment-to-DM automation in one place. Here is an honest side-by-side.</>,
        head: ["Feature", BRAND.name, "Later"],
        rows: compareRows,
        after: <p className="small">Later features and plans change over time. Check their site for current details. We do not list their prices here.</p>,
      }}
      faq={{ title: "Later alternative questions", items: faqs }}
      cta={{ title: <>Schedule like Later. <em className="s">Auto-DM every commenter</em></>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[{ href: "/", label: "See the full product" }]}
    >
      <StaySection name="Later" media={SITE.tiktokGroupDanceToPhone}>
        Stay on Later if Pinterest, TikTok or other networks they support are core to your workflow, you rely on their Link in Bio product end to end, or you only need scheduling with no comment-to-DM at all. Later is a mature planner; there is no reason to switch if automation is not on your roadmap.
      </StaySection>

      <SwitchSteps steps={switchSteps} />
    </ComparePage>
  );
}
