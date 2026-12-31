import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { ldJson } from "@/lib/tool-schema";
import { Mail, Users } from "lucide-react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE } from "@/components/site/media";
import { MockConnect, MockQueue, MockWeek } from "@/components/home/HomeMocks";
import { SiteCta } from "@/components/help/SiteCta";
import a from "@/components/help/company.module.css";

export const metadata: Metadata = withSocial({
  title: { absolute: "About Poskoo: Social Media Scheduler by Town Media Labs" },
  description:
    "Learn who runs Poskoo, what our social media scheduler and Instagram comment-to-DM automation do, and how we handle your Meta data safely and privately.",
  alternates: { canonical: "/about" },
});

const aboutJsonLd = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  name: `About ${BRAND.name}`,
  url: `${BRAND.canonicalUrl}/about`,
  mainEntity: {
    "@type": "Organization",
    name: BRAND.company,
    brand: {
      "@type": "Brand",
      name: BRAND.name,
    },
    url: BRAND.canonicalUrl,
    email: BRAND.supportEmail,
    sameAs: BRAND.social,
  },
};

export default function AboutPage() {
  return (
    <PublicShell className={s.sched} breadcrumbs={[{ name: "About", path: "/about" }]}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson(aboutJsonLd) }}
      />
      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">Built by {BRAND.company}</span>
          <h1>About Poskoo</h1>
          <p className="lede">
            {BRAND.name} is a social media scheduler with Instagram comment-to-DM automation, built and run by{" "}
            {BRAND.company}.
          </p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/contact">
              Contact us <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn btn-line" href="/privacy#instagram">
              How we handle your data
            </Link>
          </div>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={MEDIA.team} mock={<MockQueue />} />
        </div>
      </header>

      <section id="what-we-do">
        <div className="wrap split ipRow">
          <MediaBlock media={SITE.planningNotebookAndLaptop} mock={<MockWeek />} />
          <div className="copy">
            <p className="eyebrow">About</p>
            <h2>What Poskoo does</h2>
            <p>
              {BRAND.description} Plan posts on a calendar, publish them automatically, and reply to every Instagram
              comment with a direct message that can capture a lead.
            </p>

            {/* OWNER DECISION: add the founder/team names, Town Media Labs location and founding year here (and to the Organization JSON-LD: founder, address, foundingDate) once Raman confirms them. Do not invent them. */}
            <div className={a.card}>
              <span className={a.icon} aria-hidden="true"><Users width={20} height={20} /></span>
              <div>
                <h2 className={a.cardTitle}>Who runs Poskoo</h2>
                <p>
                  Poskoo is built and run by {BRAND.company}. The same team designs the product, supports customers and
                  handles the data behind your account.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how-we-work">
        <div className="wrap">
          <p className="eyebrow">How we work</p>
          <h2>What you can expect from us</h2>
          <ul>
            <li><strong>Official connections only.</strong> Posts and messages go through each network&apos;s own API. A network that still needs its approval is shown as waiting, not as live.</li>
            <li><strong>Clear results.</strong> Every post ends as published or failed. A failed post says why and can be sent again.</li>
            <li><strong>Free to start.</strong> The Free plan needs no credit card, and{" "}<Link className={s.vlink} href="/tools">our free tools</Link> work without an account.</li>
            <li><strong>Open to your own tools.</strong> Developers can use the{" "}<Link className={s.vlink} href="/developers">API and MCP server</Link>.</li>
          </ul>
        </div>
      </section>

      <section id="data">
        <div className="wrap split rev ipRow">
          <div className="copy">
            <p className="eyebrow">Your data</p>
            <h2>How we handle Instagram and Meta data</h2>
            <p>
              We connect to Instagram through the official Instagram login only — we never ask for your password. Access
              tokens are encrypted with AES-256-GCM, your data is never sold, and it is deleted within 30 days on
              request. Read the details in our{" "}
              <Link className={s.vlink} href="/privacy#instagram">
                Instagram data section of the Privacy Policy
              </Link>{" "}
              and the{" "}
              <Link className={s.vlink} href="/data-deletion">
                data deletion instructions
              </Link>
              .
            </p>
          </div>
          <MediaBlock media={MEDIA.handsReplying} mock={<MockConnect />} />
        </div>
      </section>

      <section id="contact">
        <div className="wrap">
          <div className={a.contact}>
            <span className={a.iconBig} aria-hidden="true"><Mail width={26} height={26} /></span>
            <div className={a.contactCopy}>
              <h2>Contact</h2>
              <p>
                Questions, feedback or a data request? Email{" "}
                <a className={s.vlink} href={`mailto:${BRAND.supportEmail}`}>
                  {BRAND.supportEmail}
                </a>{" "}
                or use our{" "}
                <Link className={s.vlink} href="/contact">
                  contact page
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </section>
      <SiteCta id="about-cta" />
    </PublicShell>
  );
}
