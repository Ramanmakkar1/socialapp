import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { BRAND } from "@/lib/brand";
import { publisherRef } from "@/lib/tool-schema";
import { BIO_LINK_LIMITS } from "@/lib/bioLinkLimits";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE } from "@/components/site/media";
import { MockBio } from "@/components/home/HomeMocks";
import { MockBioClicks, MockBioHandle, MockBioLinks, MockBioTheme } from "@/components/product/BioMocks";
import { Faq, FinalPanel, MediaRow, StepsPanel } from "@/components/product/ProductSections";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const PATH = "/instagram-link-in-bio";
const title = "Instagram Link in Bio Page: Add Links & Track Clicks";
const description =
  "Create a free Instagram link-in-bio page at poskoo.com/@yourname. Add up to 5 links on Free or 20 on paid plans, pick a theme and track every click.";

export const metadata: Metadata = withSocial({
  title: { absolute: title },
  description,
  alternates: { canonical: PATH },
  openGraph: { title, description, url: PATH },
  twitter: { card: "summary_large_image", title, description },
});

const freeLinks = BIO_LINK_LIMITS.Free;
const paidLinks = BIO_LINK_LIMITS.Pro;

const steps = [
  {
    n: "1",
    title: "Open Link in bio",
    text: "Sign in to Poskoo and open Link in bio in the app. Your page lives at poskoo.com/@yourname, so pick a handle that matches your Instagram name.",
  },
  {
    n: "2",
    title: "Add a label and a link",
    text: "Give each link a short label such as Shop the collection or Book a call, then paste the full address starting with https://. Add, reorder or remove links any time.",
  },
  {
    n: "3",
    title: "Pick a theme and publish",
    text: "Choose Sunrise, Mint, Lilac or Ink, add an optional avatar and bio, then tick Publish my page. Save and your page is live for anyone with the link.",
  },
];

// One mock-up per step (none repeats on this page).
const STEP_MOCKS = [<MockBioHandle key="a" />, <MockBioLinks key="b" />, <MockBioTheme key="c" />];

const faqs = [
  {
    q: "What is an Instagram link-in-bio page?",
    a: "It is one public page that holds all the links you want to share from your Instagram bio. Instead of one link, your bio points to a page with your shop, latest post, offer and contact links.",
  },
  {
    q: "How do I add links to my Poskoo bio page?",
    a: "Open Link in bio in the Poskoo app, add a label and the full https:// address for each link, then save the page. You can add, reorder or remove links whenever you need to.",
  },
  {
    q: "Who can see my link-in-bio page?",
    a: "Anyone with the link can see it while the page is published. If you untick Publish my page and save, the page is hidden and visitors get a not-found page instead.",
  },
  {
    q: "How many links can I add?",
    a: `The Free plan includes ${freeLinks} links on your bio page. Pro and Agency include ${paidLinks} links, so you can share more destinations from one page.`,
  },
  {
    q: "Can I see which links people click?",
    a: "Yes. Every link on your page gets a tracked short link, and the Link in bio screen shows the click count for each link plus the total tracked clicks for the page.",
  },
  {
    q: "Can I change the look of my page?",
    a: "Yes. Pick one of four colour themes, Sunrise, Mint, Lilac or Ink, and add an optional avatar image and a short bio. The page is built to read well on a phone.",
  },
  {
    q: "Does my page show my latest Instagram posts?",
    a: "Yes. When you have published posts in Poskoo, the page shows your latest published posts under your links, so visitors can see recent work without leaving the page.",
  },
];

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: BRAND.name,
  url: `${BRAND.canonicalUrl}${PATH}`,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description,
  featureList: [
    "Instagram link-in-bio page",
    "Custom handle at poskoo.com/@yourname",
    "Up to 5 links on Free and 20 on paid plans",
    "Four colour themes",
    "Click tracking for every link",
    "Latest published posts on the page",
  ],
  // Paid offers only once Pro/Agency checkout is live, matching /pricing.
  offers: softwareOffers(planReadiness()),
  publisher: publisherRef(),
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((faq) => ({
    "@type": "Question",
    name: faq.q,
    acceptedAnswer: { "@type": "Answer", text: faq.a },
  })),
};

const ld = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");

export default function InstagramLinkInBioPage() {
  return (
    <PublicShell className={`${s.sched} ${s.pub}`} breadcrumbs={[{ name: "Instagram link in bio", path: PATH }]}>
      {[appJsonLd, faqJsonLd].map((data) => (
        <script
          key={data["@type"]}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: ld(data) }}
        />
      ))}

      <header className="hero">

        <div className={s.heroText}>
          <span className="pill">Free plan · {freeLinks} links</span>
          <p className="eyebrow">Instagram link in bio</p>
          <h1>
            One link in your bio. <em className="s mark">Every link you share</em>
          </h1>
          <p className="lede">
            A link-in-bio page is one public page that holds all the links you want to share from your Instagram bio.
            {" "}{BRAND.name} builds it for you at poskoo.com/@yourname, so your bio can point to your shop, latest post,
            offer and contact links at once.
          </p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">
              Create your free page <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn btn-line" href="#how">
              How it works
            </Link>
          </div>
          <p className="small">Free plan. No credit card.</p>

        </div>
        <div className="hero-art">
          <MediaBlock priority media={MEDIA.baker} mock={<MockBio />} />
        </div>
      </header>

      <StepsPanel
        id="how"
        eyebrow="How to add links"
        title={<>Build your page in <em className="s">three steps</em></>}
        steps={steps.map((step, i) => ({ key: step.n, title: step.title.replace(/-/g, "\u2011"), text: step.text, mock: STEP_MOCKS[i] }))}
        intro={
          <p>
            Need more detail? Follow the{" "}
            <Link className={s.vlink} href="/help/instagram-link-in-bio-setup">
              step-by-step link-in-bio setup guide
            </Link>
            .
          </p>
        }
      />

      <MediaRow media={SITE.threadsPhoneOnBalcony} mock={<MockBioClicks />}>
        <p className="eyebrow">Who can view it</p>
        <h2>
          Public when you publish. <em className="s">Hidden when you don&apos;t</em>
        </h2>
        <p>
          Your page is public at poskoo.com/@yourname while Publish my page is ticked. Anyone with the link can
          open it, including people who tap the link in your Instagram bio. Untick the box and save, and the page
          is hidden from visitors until you publish it again.
        </p>
        <p>
          You control the handle, display name, bio, avatar and theme. Each link gets a tracked short link, so the
          Link in bio screen shows clicks per link and the total for the page.
        </p>
      </MediaRow>

      <MediaRow rev media={MEDIA.florist}>
        <p className="eyebrow">Plan limits</p>
        <h2>
          How many links <em className="s">you can add</em>
        </h2>
        <p>
          The Free plan includes {freeLinks} links on your bio page. Pro and Agency include{" "}
          {paidLinks} links, so you can share more destinations from one page.
        </p>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th className={s.th}>Plan</th>
                  <th className={s.th}>Links on your bio page</th>
                </tr>
              </thead>
              <tbody>
                <tr className={s.tr}>
                  <td className={s.td}>Free</td>
                  <td className={s.td} style={{ fontWeight: 700 }}>{freeLinks} links</td>
                </tr>
                <tr className={s.tr}>
                  <td className={s.td}>Pro</td>
                  <td className={s.td} style={{ fontWeight: 700 }}>{paidLinks} links</td>
                </tr>
                <tr className={s.tr}>
                  <td className={s.td}>Agency</td>
                  <td className={s.td} style={{ fontWeight: 700 }}>{BIO_LINK_LIMITS.Agency} links</td>
                </tr>
              </tbody>
            </table>
          </div>
        <p className="small">
          <Link href="/pricing" className={s.vlink}>
            Compare every plan and limit
          </Link>
        </p>
      </MediaRow>

      <Faq title={<><span className={s.nowrap}>Link-in-bio</span> questions</>} faqs={faqs} />

      <FinalPanel title={<>Put every link <em className="s">in one place</em></>}>
        <p>Start free, claim your handle and publish your page in a few minutes.</p>
        <Link className="btn" href="/signup">
          Create your free page <span aria-hidden="true">→</span>
        </Link>
        <p className="small" style={{ marginTop: 16 }}>
          <Link className={s.vlink} href="/linktree-alternative">
            Compare Poskoo with Linktree
          </Link>
        </p>
      </FinalPanel>
    </PublicShell>
  );
}
