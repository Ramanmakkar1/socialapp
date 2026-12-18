import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { priceSummary } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { PLAN_LIMITS } from "@/lib/planLimits";
import { ComparePage, CompareSteps } from "@/components/compare/ComparePage";
import { MockBio, MockChart, MockLeads } from "@/components/home/HomeMocks";
import { toolSoftwareJsonLd, ldJson } from "@/lib/tool-schema";

export const metadata: Metadata = withSocial({
  title: { absolute: "Linktree Alternative With Click Tracking & Auto-DM | Poskoo" },
  description:
    "A free Linktree alternative: build a link-in-bio page at poskoo.com/@yourname, track clicks on every link, and auto-DM people who comment on your posts.",
  alternates: { canonical: "/linktree-alternative" },
});

const whySwitch = [
  {
    no: "01 / One account",
    title: "Link-in-bio, scheduler and auto-DM in one account",
    text: "Poskoo gives you a link-in-bio page at poskoo.com/@yourname, a post scheduler and Instagram comment-to-DM automation — all in the same account, starting on Free.",
  },
  {
    no: "02 / Tracked links",
    title: "Click count for every link",
    text: "Every link on your page is a tracked short link, so you see exactly how many people tapped each one and which content works best.",
  },
  {
    no: "03 / Latest posts",
    title: "Your latest posts under your links",
    text: "Your latest published Poskoo posts show under your bio links, so visitors see recent work without leaving your page.",
  },
];

const compare: [string, string, string][] = [
  ["Link-in-bio page", "Yes", "Yes"],
  ["Click count per link", "Yes", "Check their site"],
  ["Colour themes", "Yes (4)", "Yes"],
  ["Shows your latest posts", "Yes", "Check their site"],
  ["Post scheduling", "Yes", "Check their site"],
  ["Instagram comment-to-DM", "Yes", "Check their site"],
  ["Email capture in DMs", "Yes", "Check their site"],
  ["Price", priceSummary(planReadiness()), "Check their site"],
  [
    "Links on Free plan",
    `${PLAN_LIMITS.Free.bioLinks} links (${PLAN_LIMITS.Pro.bioLinks} on paid)`,
    "Check their site",
  ],
];

const faqs = [
  {
    q: "Is Poskoo a free Linktree alternative?",
    a: "Yes. Poskoo gives you a free link-in-bio page at poskoo.com/@yourname with click tracking on every link, plus a post scheduler and Instagram comment-to-DM automation in the same account.",
  },
  {
    q: "How many links can I add?",
    a: `The Free plan includes ${PLAN_LIMITS.Free.bioLinks} links on your bio page. Pro and Agency include ${PLAN_LIMITS.Pro.bioLinks} links, so you can share more destinations from one page.`,
  },
  {
    q: "Can I see how many people click each link?",
    a: "Yes. Every link on your page gets a tracked short link, and the Link in bio screen shows the click count for each link plus the total for the page.",
  },
  {
    q: "Can I move my Linktree links to Poskoo?",
    a: "There is no importer. Add each label and link in Link in bio — it takes a few minutes, and every link gets click tracking right away.",
  },
  {
    q: "Does it use the official Instagram API?",
    a: "Yes. We connect through the official Meta login and APIs. We never ask for your password and never scrape.",
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Linktree alternative`,
    description:
      "A free Linktree alternative: build a link-in-bio page at poskoo.com/@yourname, track clicks on every link, and auto-DM people who comment on your posts.",
    url: `${BRAND.canonicalUrl}/linktree-alternative`,
  }),
  "@id": `${BRAND.canonicalUrl}/linktree-alternative#software`,
  featureList: ["Link-in-bio page", "Click tracking on every link", "Comment-to-DM automation"],
};

const steps = [
  {
    n: "1",
    title: "Open Link in bio",
    text: "Sign in to Poskoo and open Link in bio. Your page lives at poskoo.com/@yourname.",
  },
  {
    n: "2",
    title: "Add a label and a link",
    text: "Give each link a label such as Shop or Book a call, then paste the full https:// address. Add, reorder or remove links any time.",
  },
  {
    n: "3",
    title: "Pick a theme and publish",
    text: "Choose Sunrise, Mint, Lilac or Ink, add an optional avatar and bio, then publish your page.",
  },
];

export default function LinktreeAlternative() {
  return (
    <ComparePage
      slug="linktree"
      nav="linktree"
      versus="Linktree"
      breadcrumbs={[{ name: "Linktree alternative", path: "/linktree-alternative" }]}
      jsonLd={[JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"), ldJson(appJsonLd)]}
      hero={{
        pill: <>Free plan · {PLAN_LIMITS.Free.bioLinks} links</>,
        title: <>The Linktree alternative that also <em className="s">schedules your posts</em></>,
        lede: "Poskoo gives you a free link-in-bio page at poskoo.com/@yourname with click tracking on every link, plus a post scheduler and Instagram comment-to-DM automation in the same account.",
      }}
      why={{ title: "Why people switch", cards: whySwitch }}
      compare={{
        title: <>{BRAND.name} vs Linktree</>,
        intro: "Linktree lets you list links in your bio. Poskoo does that too — and adds click tracking, a post scheduler and Instagram comment-to-DM in the same account.",
        head: ["Feature", BRAND.name, "Linktree"],
        rows: compare,
      }}
      faq={{ title: "Linktree alternative questions", items: faqs }}
      cta={{ title: <>Build your bio page and track every <em className="s">click</em></>, text: "Start free. Claim your handle and publish your page in minutes." }}
      links={[
        { href: "/instagram-link-in-bio", label: "Instagram link in bio page" },
        { href: "/help/instagram-link-in-bio-setup", label: "Set up your link in bio" },
        { href: "/instagram-auto-dm", label: "Instagram auto DM" },
      ]}
    >
      <CompareSteps
        eyebrow="How it works"
        title={<>Build your bio page in <em className="s">three steps</em></>}
        steps={steps}
        mocks={[<MockBio key="bio" />, <MockLeads key="leads" />, <MockChart key="chart" />]}
        label={(i) => `Step ${steps[i].n}`}
      />
    </ComparePage>
  );
}
