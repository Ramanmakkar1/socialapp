import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { priceSummary, softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { publisherRef } from "@/lib/tool-schema";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { ComparePage, CompareRow } from "@/components/compare/ComparePage";
import { MockCommentToDm } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";
import s from "@/components/site.module.css";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: "ManyChat Alternative: Instagram Auto-DM + Scheduler" },
  description:
    "A ManyChat alternative with Instagram comment-to-DM automation, post scheduling and lead capture in one tool, built on the official Meta API.",
  alternates: { canonical: "/manychat-alternative" },
});

const whySwitch = [
  { no: "01 / One tool", title: "Chat automation + scheduler in one", text: "ManyChat automates DMs, but you still need a separate tool to plan and publish posts. Here both live in one place." },
  { no: "02 / Automation", title: "Posts that carry their own DM rule", text: "Attach a comment-to-DM rule to a scheduled post. It switches on when the post goes live, so early commenters get the link right away." },
  { no: "03 / Leads", title: "Email before the link", text: "Turn on the email gate and the DM asks for an email address before it sends your link, so comments become leads." },
];

const AI_ROW = "AI DM message ideas";
const compare: [string, string, string][] = [
  ["Comment-to-DM on posts and Reels", "Yes", "Yes"],
  ["Keyword triggers with a link in the DM", "Yes", "Yes"],
  ["Email gate before the link", "Yes", "Yes"],
  ["Post scheduling and calendar", "Yes", "No"],
  ["DM rule attached to a scheduled post", "Yes", "No"],
  ["Leads list with CSV export", "Yes", "Yes"],
  [AI_ROW, "Built, launching soon", "Yes"],
  ["Visual flow builder", "Not yet", "Yes"],
  ["WhatsApp", "On the roadmap, no date", "Yes"],
  ["Facebook Messenger", "On the roadmap, no date", "Yes"],
  ["TikTok DM automation", "On the roadmap, no date", "Yes"],
  ["Official Meta API, no password", "Yes", "Yes"],
  ["Price", priceSummary(planReadiness()), "Check their site"],
];

const faqs = [
  { q: "Is it against Instagram rules?", a: `No. ${BRAND.name} uses the official Instagram API with Instagram Login. You connect through Meta's own login screen, we never ask for your password, and we only message people who commented first.` },
  { q: "Can I move my ManyChat keywords?", a: `There is no automatic import yet. Recreate each keyword rule in ${BRAND.name}: pick the post, type the keyword and paste your DM message and link. Most rules take about a minute.` },
  { q: "Does it work with Reels comments?", a: "Yes. A comment-to-DM rule can watch a feed post or a Reel, and anyone who comments the keyword gets the DM." },
  { q: "Do I need a Business or Creator account?", a: "Yes. Instagram only allows automated messaging through its API for Business and Creator accounts. Switching is free in the Instagram app settings." },
  { q: "Can it collect emails?", a: "Yes. Turn on the email gate in a rule and the DM asks for an email address before it sends your link." },
  { q: `Does ${BRAND.name} support WhatsApp, Messenger or TikTok?`, a: "Not yet. Instagram comes first. Auto-DMs on WhatsApp, Messenger and TikTok are on the roadmap, with no date yet. Scheduling TikTok posts is a separate feature: see the TikTok scheduler page." },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "@id": `${BRAND.canonicalUrl}/manychat-alternative#software`,
  name: `${BRAND.name} ManyChat alternative`,
  description:
    "Instagram comment-to-DM automation, lead capture and post scheduling in one tool, built on the official Meta API.",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: `${BRAND.canonicalUrl}/manychat-alternative`,
  offers: softwareOffers(planReadiness()),
  publisher: publisherRef(),
};

export default async function ManyChatAlternative() {
  const ai = await isFeatureReadyNow("ai");
  const compareRows = compare.map((row): [string, string, string] => (row[0] === AI_ROW && ai ? [row[0], "Yes", row[2]] : row));
  return (
    <ComparePage
      slug="manychat"
      nav="manychat"
      versus="ManyChat"
      breadcrumbs={[{ name: "ManyChat alternative", path: "/manychat-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"), JSON.stringify(appJsonLd).replace(/</g, "\\u003c")]}
      hero={{
        pill: "Official Instagram API · no password needed",
        title: <>{BRAND.name} is the <em className="s">ManyChat alternative</em> for Instagram auto-DM and scheduling</>,
        lede: <>Poskoo is a ManyChat alternative for Instagram: comment-to-DM automation, lead capture and post scheduling in one tool, with a $0 Free plan that includes 500 auto-DMs a month. DM everyone who comments a keyword on your posts and Reels, ask for their email before the link, and plan the posts themselves in the same tool. No second subscription for a scheduler.</>,
      }}
      why={{ title: "Why people switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs ManyChat</>,
        intro: <>ManyChat is a mature chat automation tool with more channels. {BRAND.name} focuses on Instagram comment-to-DM and adds post scheduling. Here is an honest side-by-side.</>,
        head: ["Feature", BRAND.name, "ManyChat"],
        rows: compareRows,
        after: <p className="small">ManyChat features and pricing change over time. Check their site for current details.</p>,
      }}
      faq={{ title: "ManyChat alternative questions", items: faqs }}
      cta={{ title: <><span className={s.nowrap}>Auto-DM</span> your commenters and <em className="s">schedule your posts</em> in one place</>, text: "Start free. No credit card. Connect Instagram in one tap." }}
      links={[
        { href: "/instagram-auto-dm", label: "Instagram auto DM" },
        { href: "/instagram-auto-dm/templates", label: "DM templates" },
        { href: "/buffer-alternative", label: "Buffer alternative" },
        { href: "/", label: "See the full product" },
      ]}
    >
      <CompareRow
        eyebrow="How it works"
        title={<>Schedule the post, the <em className="s">DM rule</em> comes with it</>}
        text={<>With ManyChat you set up the automation in one app and plan the post in another. In {BRAND.name} you write the post, pick the time and attach the keyword rule in one step.</>}
        extra={<Link className={s.vlink} href="/instagram-auto-dm/templates">Browse ready-made DM templates</Link>}
        points={[
          { title: "1. Schedule the post", text: "Write a caption that asks people to comment a keyword such as GUIDE." },
          { title: "2. Set the keyword and link", text: "Choose the keyword, write the DM and add your link. Turn on the email gate if you want leads." },
          { title: "3. Commenters get the DM", text: "The rule switches on when the post goes live and replies to every matching comment." },
        ]}
        media={SITE.threadsHandsTypingPhone}
        mock={<MockCommentToDm />}
      />
    </ComparePage>
  );
}
