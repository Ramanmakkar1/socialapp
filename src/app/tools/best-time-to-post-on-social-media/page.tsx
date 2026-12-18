import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { MockPickTime } from "@/components/home/HomeMocks";
import PublicShell from "@/components/PublicShell";
import { SITE } from "@/components/site/media";
import { FaqSection, FinalCtaPanel, MediaHero, StepsPanel } from "@/components/site/sections";
import { HeroMock, StepVisual } from "@/components/tools/ToolVisuals";
import { faqJsonLd, ldJson } from "@/components/tools/seo";
import t from "@/components/tools/tools.module.css";
import { withSocial } from "@/lib/page-metadata";

const PATH = "/tools/best-time-to-post-on-social-media";
const DESCRIPTION =
  "Use weekday late mornings and early evenings on Instagram, TikTok, LinkedIn, Facebook, X, Pinterest, Threads and YouTube, with a free finder for each.";

export const metadata: Metadata = withSocial({
  title: { absolute: "Best Time to Post on Social Media in 2026 (By Platform)" },
  description: DESCRIPTION,
  alternates: { canonical: PATH },
});

const platforms = [
  {
    name: "Instagram",
    windows: "Weekdays 8 am, 12 pm and 6 pm; weekends 9 am, 12 pm and 6 pm (local audience)",
    href: "/tools/best-time-to-post-on-instagram",
  },
  {
    name: "LinkedIn",
    windows: "Weekdays 8 am, 10 am and 12 pm; weekends 10 am (B2B)",
    href: "/tools/best-time-to-post-on-linkedin",
  },
  {
    name: "TikTok",
    windows: "Weekdays 7 am, 12 pm and 7 pm; weekends 9 am and 7 pm (creators)",
    href: "/tools/best-time-to-post-on-tiktok",
  },
  {
    name: "Facebook",
    windows: "Weekdays 8 am, 1 pm and 7 pm; weekends 9 am and 11 am (local audience)",
    href: "/tools/best-time-to-post-on-facebook",
  },
  {
    name: "X",
    windows: "Weekdays 8 am, 12 pm and 5 pm; weekends 10 am (news)",
    href: "/tools/best-time-to-post-on-x",
  },
  {
    name: "Pinterest",
    windows: "Weekdays 2 pm and 8 pm; Saturday 8 am and 8 pm; Sunday 7 pm (home)",
    href: "/tools/best-time-to-post-on-pinterest",
  },
  {
    name: "Threads",
    windows: "Weekdays 7 am, 12 pm, 6 pm and 9 pm; weekends 9 am, 10 am and 11 am (creators)",
    href: "/tools/best-time-to-post-on-threads",
  },
  {
    name: "Bluesky",
    windows: "Weekdays 8–10 am, 12–1 pm and 7–9 pm; weekends 10 am (tech, journalism and creators)",
    href: "/tools/best-time-to-post-on-bluesky",
  },
  {
    name: "YouTube",
    windows: "Weekdays 2 pm, 4 pm and 6 pm; weekends 10 am and 2 pm (gaming)",
    href: "/tools/best-time-to-post-on-youtube",
  },
];

const faqs = [
  {
    q: "What is the best day to post on social media?",
    a: "There is no single best day for every account. Start with a weekday, then compare reach per post by day in each platform's analytics after a consistent two-week test.",
  },
  {
    q: "Does posting time still matter with algorithmic feeds?",
    a: "Yes. Algorithms decide what to show, but publishing when your audience is active can give a post more chances to earn early reach and engagement. Treat timing as one variable and keep testing your content and time slots together.",
  },
  {
    q: "Should I post at the same time on every platform?",
    a: "No. Each platform has a different audience and usage pattern, so use its starting windows and test them separately. A time that wins on LinkedIn may not win on TikTok or Pinterest.",
  },
  {
    q: "Which time zone should I use?",
    a: "Use the time zone where most of your audience lives, not automatically your own. If your audience spans countries, compare results before choosing one consistent publishing time.",
  },
];

const ctx = { kind: "time" as const, net: "other" as const, icon: "calendar" as const, name: "Best time to post" };

export default function BestTimeToPostOnSocialMediaPage() {
  return (
    <PublicShell
      breadcrumbs={[
        { name: "Free social media tools", path: "/tools" },
        { name: "Best time to post (all platforms)", path: PATH },
      ]}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(faqJsonLd(faqs)) }} />

      <MediaHero
        badge="Free · eight platforms · no signup"
        title="Best time to post on social media"
        lede={
          <>
            Most platforms do best on weekdays in the late morning and early evening in your audience&apos;s time zone,
            though each platform peaks a little differently (see the table below). Pick a starting slot and test it for
            2 weeks to see what works for your account.
          </>
        }
        media={SITE.threadsPhoneOnBalcony}
        mock={<HeroMock ctx={ctx} />}
      />

      <section id="best-times-by-platform">
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Starting points to test</p>
            <h2>Best times by platform</h2>
            <p>
              These are each finder&apos;s default audience windows in your audience&apos;s time zone, not guaranteed
              best times. Use them as a first test, then let your own analytics decide.
            </p>
          </div>
          <table className={t.timeCards}>
            <caption className="sr-only">Default weekday and weekend starting post times by platform</caption>
            <thead>
              <tr>
                <th scope="col">Platform</th>
                <th scope="col">Good starting windows</th>
                <th scope="col">Free finder</th>
              </tr>
            </thead>
            <tbody>
              {platforms.map((platform) => (
                <tr key={platform.href}>
                  <td>
                    <span className={t.platLogo} aria-hidden="true"><BrandLogo id={platform.name.toLowerCase()} size={22} /></span>
                    <b>{platform.name}</b>
                  </td>
                  <td>{platform.windows}</td>
                  <td>
                    <Link href={platform.href}>Best time to post on {platform.name}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <StepsPanel
        id="how-to-find-your-own-best-time"
        eyebrow="A simple two-week test"
        title="How to find your own best time"
        steps={[
          {
            art: <StepVisual kind="pick" ctx={ctx} />,
            title: <>1. Use your audience&apos;s time zone</>,
            text: <>Pick the zone where most followers live. The <Link href="/tools/instagram-time-zone-converter">Instagram time zone converter</Link> handles the time difference and daylight saving.</>,
          },
          { art: <MockPickTime />, title: "2. Test one slot for two weeks", text: "Choose a starting window and keep your posting days and content style as consistent as you can." },
          { art: <StepVisual kind="meter" ctx={ctx} />, title: "3. Compare reach per post", text: <>After two weeks, check the platform&apos;s analytics and compare this slot with your earlier posts.</> },
          {
            art: <StepVisual kind="result" ctx={ctx} />,
            title: "4. Keep the winner",
            text: <>Save the best-performing slot in your <Link href="/tools/social-media-content-calendar">social media content calendar</Link>, then test another time when you are ready.</>,
          },
        ]}
      />

      <FaqSection title="FAQ" faqs={faqs} />

      <FinalCtaPanel
        eyebrow="Free plan · no credit card"
        title={<>Schedule posts for your best times <em className="s">free</em></>}
        text="Turn your winning slots into a reliable publishing schedule, or compare schedulers before you choose."
        inputId="best-time-cta-email"
        after={
          <div className={t.ctaBtns}>
            <Link className="btn" href="/signup">Schedule posts for your best times - free</Link>
            <Link className={`btn ${t.ctaGhost}`} href="/social-media-scheduler-comparison">Compare social media schedulers</Link>
          </div>
        }
      />
    </PublicShell>
  );
}
