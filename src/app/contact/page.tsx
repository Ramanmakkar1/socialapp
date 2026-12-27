import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { breadcrumbJsonLd, ldJson } from "@/lib/tool-schema";
import { BookOpen, KeyRound, Mail, ShieldCheck, Wrench } from "lucide-react";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE } from "@/components/site/media";
import { MockContact, MockThread } from "@/components/home/HomeMocks";
import { SiteCta } from "@/components/help/SiteCta";
import a from "@/components/help/company.module.css";

export const metadata: Metadata = withSocial({
  title: { absolute: `Contact ${BRAND.name} Support: Help With Scheduling and Auto-DMs` },
  description: `Questions about scheduling posts, Instagram auto-DM rules or your ${BRAND.name} account? Email the support team or browse step-by-step help guides.`,
  alternates: { canonical: "/contact" },
});

const contactJsonLd = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  name: `Contact ${BRAND.name} support`,
  url: `${BRAND.canonicalUrl}/contact`,
  mainEntity: {
    "@type": "Organization",
    name: BRAND.company,
    url: BRAND.canonicalUrl,
    email: BRAND.supportEmail,
  },
};

const crumbsJsonLd = breadcrumbJsonLd([
  { name: "Home", url: BRAND.canonicalUrl },
  { name: "Contact", url: `${BRAND.canonicalUrl}/contact` },
]);

export default function ContactPage() {
  return (
    <PublicShell className={s.sched}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson(contactJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: ldJson(crumbsJsonLd) }}
      />
      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">We reply within one business day</span>
          <h1>
            Contact <em className="s">support</em>
          </h1>
          <p className="lede">
            Need a hand with scheduling, Instagram auto-DM or your account? Choose the support option that fits.
          </p>
          <div className="ctas">
            <a className="btn btn-dark" href={`mailto:${BRAND.supportEmail}`}>
              Email us <span aria-hidden="true">→</span>
            </a>
            <Link className="btn btn-line" href="/help">
              Help center
            </Link>
          </div>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={MEDIA.replyingAtDesk} mock={<MockContact />} />
        </div>
      </header>

      <section id="options">
        <div className="wrap split ipRow">
          <div className={a.optCopy}>
            <p className="eyebrow">Support options</p>
            <h2>Need a hand?</h2>
            <ul className={a.options} style={{ ["--cols" as string]: 2 }}>
              <li className={a.option}>
                <span className={a.icon} aria-hidden="true"><Mail width={20} height={20} /></span>
                <h3>Email us</h3>
                <p>
                  <a className={s.vlink} href={`mailto:${BRAND.supportEmail}`}>
                    {BRAND.supportEmail}
                  </a>{" "}
                  · We reply within one business day
                </p>
              </li>
              <li className={a.option}>
                <span className={a.icon} aria-hidden="true"><BookOpen width={20} height={20} /></span>
                <h3>Help center</h3>
                <p>
                  Browse{" "}
                  <Link className={s.vlink} href="/help">
                    step-by-step help guides
                  </Link>{" "}
                  or follow the{" "}
                  <Link className={s.vlink} href="/help/getting-started">
                    getting started guide
                  </Link>
                  .
                </p>
              </li>
              <li className={a.option}>
                <span className={a.icon} aria-hidden="true"><Wrench width={20} height={20} /></span>
                <h3>Auto-DM not working?</h3>
                <p>
                  <Link className={s.vlink} href="/help/instagram-auto-dm-not-working">
                    Troubleshoot Instagram auto-DMs
                  </Link>{" "}
                  with our step-by-step checklist.
                </p>
              </li>
              <li className={a.option} id="password-reset">
                <span className={a.icon} aria-hidden="true"><KeyRound width={20} height={20} /></span>
                <h3>Forgot your password?</h3>
                <p>
                  <Link className={s.vlink} href="/forgot-password">Reset your password</Link> with a code we e-mail you. No
                  code?{" "}
                  <a
                    className={s.vlink}
                    href={`mailto:${BRAND.supportEmail}?subject=${encodeURIComponent("Password reset")}`}
                  >
                    Email support
                  </a>
                </p>
              </li>
            </ul>
          </div>
          <MediaBlock media={SITE.threadsHandsTypingPhone} mock={<MockThread />} />
        </div>
      </section>

      <div className="wrap">
        <div className={a.note}>
          <span className={a.icon} aria-hidden="true"><ShieldCheck width={20} height={20} /></span>
          <p>
            For details about how {BRAND.company} handles your information, see our{" "}
            <Link className={s.vlink} href="/privacy">
              Privacy Policy
            </Link>
            ,{" "}
            <Link className={s.vlink} href="/terms">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link className={s.vlink} href="/data-deletion">
              data deletion instructions
            </Link>
            .
          </p>
        </div>
      </div>
      <SiteCta id="contact-cta" />
    </PublicShell>
  );
}
