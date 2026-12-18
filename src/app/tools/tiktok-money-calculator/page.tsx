import Link from "next/link";
import { MockChart } from "@/components/home/HomeMocks";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA } from "@/components/site/media";
import { ToolPageTemplate, toolMetadata, type ToolPageConfig } from "@/components/tools/ToolPageTemplate";
import { networkAvailability, availabilityPhrase } from "@/components/ChannelStatusNote";
import t from "@/components/tools/tools.module.css";
import MoneyCalculator from "../instagram-money-calculator/MoneyCalculator";

export const dynamic = "force-static";
export const revalidate = 3600;

const config: ToolPageConfig = {
  path: "/tools/tiktok-money-calculator",
  name: "TikTok money calculator",
  crumb: "TikTok money calculator",
  title: "TikTok Money Calculator: Estimate Brand Deal & Rewards Pay",
  description:
    "Estimate TikTok brand deal pay from followers and engagement, plus an optional Creator Rewards estimate from qualifying views. Free, no login.",
  pill: "Free · runs in your browser · nothing is uploaded",
  h1: { before: "TikTok money calculator:", mark: "estimate", after: "what a video can earn" },
  lede: "The calculator estimates TikTok earnings as views × RPM ÷ 1,000 for Creator Rewards, and as followers × your rate per 1,000 for brand deals. Real payouts vary by country, niche and video length, so treat the result as a range rather than a promise.",
  art: "analytics",
  artLabel: "A creator watches an upward chart with coins and dollar signs floating up",
  heroPoints: ["Sponsored video and monthly estimates", "Optional Creator Rewards estimate", "No login"],
  toolTitle: "Estimate your TikTok brand deal pay",
  toolNote: "Free · nothing leaves your browser",
  stepsTitle: "How to use the TikTok money calculator",
  steps: [
    {
      title: "Enter followers and engagement rate",
      text: "Type your follower count and average engagement rate. If you do not know the rate, the link under the field opens the TikTok engagement rate calculator.",
      art: "analytics",
    },
    {
      title: "Set your rate per 1,000 followers",
      text: "The low and high fields start at $10 and $25 per 1,000 followers per sponsored video. Edit them to match what brands pay in your niche.",
      art: "writing",
    },
    {
      title: "Read the video and monthly estimates",
      text: "The result shows an estimated range per sponsored video and per month. Add average views and an RPM for an optional Creator Rewards estimate.",
      art: "feat-leads",
    },
  ],
  featuresTitle: "One estimate for brand deals and rewards",
  features: [
    {
      title: "Engagement-adjusted ranges",
      text: "The rate scales down when engagement is under 1% and up when it is above 3%, so a highly engaged account is not priced like a quiet one.",
      art: "analytics",
    },
    {
      title: "Sponsored video and monthly",
      text: "See an estimated range for a single sponsored video and for the number of videos you take a month, ready for a brand conversation.",
      art: "feat-leads",
    },
    {
      title: "Optional Creator Rewards estimate",
      text: "Add average views and an editable $0.40-$1.00 RPM to estimate rewards from qualifying views on videos over 1 minute. It is an estimate, not data from TikTok.",
      art: "analytics",
    },
  ],
  guide: {
    title: "A practical guide to TikTok earnings",
    intro:
      "This calculator gives a starting range, not a quote. It multiplies your followers by a rate per 1,000 followers and adjusts for engagement, so you can walk into a brand conversation with a number instead of a guess.",
    sections: [
      {
        title: "How much does TikTok pay per 1,000 views?",
        body: (
          <>
            <p>
              TikTok does not pay a flat rate per 1,000 views. The Creator Rewards Program pays only on qualifying
              views, which are views on videos longer than 1 minute, and the effective RPM usually lands somewhere
              around <b>$0.40 to $1.00 per 1,000 qualifying views</b>. Short videos and views outside the program do
              not earn from it.
            </p>
            <p>
              That is why this calculator keeps the Creator Rewards estimate separate from brand deals. Enter your
              average views and an RPM to see a rough range, and treat it as an estimate only, not data from TikTok.
            </p>
            <div className={t.example}>
              <p>100,000 qualifying views ÷ 1,000 × $0.40 to $1.00 = $40 to $100</p>
              <p>Brand deals are usually the larger and more predictable income stream</p>
            </div>
          </>
        ),
      },
      {
        title: "How much do TikTokers charge for a sponsored video?",
        body: (
          <>
            <p>
              As a rough starting point, sponsored TikTok videos are often priced at <b>$10 to $25 per 1,000
              followers</b>. That means a creator with 10,000 followers might estimate $100 to $250 per video, before
              any engagement adjustment. Micro accounts often sit near the top of that range per follower because
              their audience is more engaged, while large accounts can sit lower.
            </p>
            <p>
              Real deals also depend on the niche, usage rights, exclusivity and how many deliverables the brand
              wants. Use this calculator as a floor and ceiling for the conversation, then confirm the scope in
              writing.
            </p>
            <div className={t.example}>
              <p>10,000 followers × $10 to $25 per 1,000 = $100 to $250 per sponsored video</p>
              <p>A 4% engagement rate applies x1.5, giving $150 to $375</p>
            </div>
          </>
        ),
      },
      {
        title: "How do you grow TikTok income?",
        body: (
          <>
            <p>
              Brand deals and rewards both follow reach and engagement. Track your{" "}
              <Link href="/tools/tiktok-engagement-rate-calculator">TikTok engagement rate</Link> to see which videos
              hold attention, then post consistently with the{" "}
              <Link href="/tiktok-scheduler">TikTok scheduler</Link> so your best formats keep shipping, and use the{" "}
              <Link href="/tools/tiktok-caption-generator">TikTok caption generator</Link> to turn each video into a
              ready-to-post caption. See how to plan and schedule those videos in our guide to{" "}
              <Link href="/guides/how-to-schedule-tiktok-videos">scheduling TikTok videos</Link>.
            </p>
            <p>
              For more ways creators earn beyond one-off videos, read the{" "}
              <Link href="/guides/how-to-make-money-on-social-media-2026">
                guide to making money on social media in 2026
              </Link>
              .
            </p>
          </>
        ),
      },
      {
        title: "Example TikTok earnings by follower count",
        body: (
          <>
            <p>
              These are estimates that use the calculator&apos;s default $10-$25 per 1,000 followers per sponsored
              video at x1 engagement (1-3%), not data from TikTok.
            </p>
            <div className={t.tableWrap}>
              <table className={t.table}>
                <caption className="sr-only">
                  Example TikTok earnings by follower count, estimated price per sponsored video
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Followers</th>
                    <th scope="col">Estimated price per sponsored video</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">10,000</th>
                    <td>$100-$250</td>
                  </tr>
                  <tr>
                    <th scope="row">50,000</th>
                    <td>$500-$1,250</td>
                  </tr>
                  <tr>
                    <th scope="row">100,000</th>
                    <td>$1,000-$2,500</td>
                  </tr>
                  <tr>
                    <th scope="row">500,000</th>
                    <td>$5,000-$12,500</td>
                  </tr>
                  <tr>
                    <th scope="row">1,000,000</th>
                    <td>$10,000-$25,000</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              Creator Rewards at $0.40-$1.00 RPM pays about $40-$100 per 100,000 qualifying views and $400-$1,000 per
              1 million.
            </p>
          </>
        ),
      },
    ],
  },
  faqTitle: "TikTok money calculator questions",
  faqs: [
    {
      q: "How much can I earn per TikTok video?",
      a: "A common starting range for a sponsored video is $10 to $25 per 1,000 followers, adjusted for engagement. A 10,000-follower account might estimate $100 to $250, or higher with strong engagement and a valuable niche.",
    },
    {
      q: "How does this calculator work?",
      a: "It divides your followers by 1,000, multiplies by your low and high rate per 1,000 followers, then applies an engagement multiplier: x0.5 under 1%, x1 for 1-3%, x1.5 for 3-6% and x2 over 6%. The optional Creator Rewards estimate divides qualifying views by 1,000 and multiplies by your RPM.",
    },
    {
      q: "Are these TikTok earnings accurate?",
      a: "No. The result is an estimate only, not a guarantee and not data from TikTok. Real rates vary by niche, audience location, usage rights, exclusivity and the brand's budget.",
    },
    {
      q: "What are qualifying views for Creator Rewards?",
      a: "Creator Rewards pays on views of videos longer than 1 minute. Views on shorter videos do not count. This calculator lets you enter an RPM of $0.40 to $1.00 to estimate rewards, but it is not official TikTok data.",
    },
    {
      q: "What RPM should I use for TikTok Creator Rewards?",
      a: "Start with $0.40 to $1.00 per 1,000 qualifying views, which is the range this calculator pre-fills. Use the lower end for general entertainment and a broad international audience, and the higher end for finance, tech or business content with mostly US, UK, Canadian or Australian viewers.",
    },
    {
      q: "When are TikTok Creator Rewards payouts made?",
      a: "TikTok pays Creator Rewards monthly, usually in the second half of the following month, once your balance passes the minimum payout threshold. The exact date and threshold are set by TikTok in your account, so check the Rewards dashboard for your own payout schedule.",
    },
    {
      q: "Does the calculator connect to my TikTok account?",
      a: "No. You type the numbers yourself and the calculation runs in your browser. Nothing is uploaded or connected to TikTok, and no login is needed.",
    },
  ],
  related: [
    "/tools/tiktok-engagement-rate-calculator",
    "/tools/tiktok-video-ideas-generator",
    "/tools/tiktok-hashtag-generator",
    "/tools/best-time-to-post-on-tiktok",
    "/tools/instagram-money-calculator",
  ],
  schema: {
    features: [
      "Estimated sponsored-video price range from followers",
      "Engagement-rate multiplier from x0.5 to x2",
      "Editable low and high rate per 1,000 followers",
      "Estimates for a sponsored video and a monthly total",
      "Optional Creator Rewards estimate from qualifying views",
      "Shows the formula, runs in the browser, no login",
    ],
  },
  cta: {
    title: "Know your worth,",
    mark: "then land the brand deal.",
    text: "Schedule your sponsored videos with Poskoo, then auto-DM everyone who comments your keyword on Instagram through Meta's official API.",
  },
};

export const metadata = toolMetadata(config);

const payoutFactors = (
  <section className={t.section} aria-labelledby="payout-factors">
    <div className="head">
      <p className="eyebrow">Creator Rewards</p>
      <h2 id="payout-factors">What affects TikTok Creator Rewards payouts</h2>
    </div>
    <div className={t.factors}>
      <ul className={t.checkGrid}>
        <li>
          <b>Eligible views over 1 minute.</b> Creator Rewards only pays on views of videos longer than 1 minute, so
          views on short clips earn nothing from the program.
        </li>
        <li>
          <b>Audience country.</b> Payouts are higher where advertiser demand is strong, such as the US, UK, Canada and
          Australia, and lower in most other markets.
        </li>
        <li>
          <b>Niche RPM.</b> Finance, tech and business content usually earn a higher RPM than general entertainment, so
          the same number of views can pay very differently.
        </li>
      </ul>
      <p className={t.factorsNote}>
        Poskoo&apos;s <Link href="/features">scheduling and comment-to-DM features</Link> help you publish longer videos
        consistently, and the <Link href="/pricing">free plan on the pricing page</Link> shows what you get before you
        pay.
      </p>
    </div>
  </section>
);

// The sign-up panel sits near the end as a photo-and-text row (one dark call-to-action panel per page, at the end).
const signupCta = (
  <section className={t.section} aria-labelledby="signup-cta-title">
    <div className={`split ipRow ${t.gRow}`}>
      <MediaBlock media={MEDIA.creatorRingLight} mock={<MockChart />} ratio="4 / 3" />
      <div className={`copy ${t.signupRow}`}>
        <p className="eyebrow">Free plan · no credit card</p>
        <h2 id="signup-cta-title">
          Know your worth, <em className="s">then grow it with Poskoo</em>
        </h2>
        <p>
          Turn this estimate into a posting plan: schedule your sponsored videos, auto-DM
          everyone who comments your keyword on Instagram.
        </p>
        <ul className="ipChecks">
          <li><svg width="18" height="18" aria-hidden="true"><use href="#tool-ok" /></svg>Schedule posts on your calendar</li>
          <li><svg width="18" height="18" aria-hidden="true"><use href="#tool-ok" /></svg>Instagram comment-to-DM automation</li>
          <li><svg width="18" height="18" aria-hidden="true"><use href="#tool-ok" /></svg>Email capture in the DM</li>
        </ul>
        <Link className="btn" href="/signup">
          Start free on Poskoo <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  </section>
);

export default function TikTokMoneyCalculatorPage() {
  const state = networkAvailability("tiktok");
  const pageConfig =
    state === "live"
      ? config
      : {
          ...config,
          guide: {
            ...config.guide,
            sections: config.guide.sections.map((section) =>
              section.title === "How do you grow TikTok income?"
                ? {
                    ...section,
                    body: (
                      <>
                        <p>
                          Brand deals and rewards both follow reach and engagement. Track your{" "}
                          <Link href="/tools/tiktok-engagement-rate-calculator">TikTok engagement rate</Link> to see
                          which videos hold attention, then post consistently so your best formats keep shipping (TikTok
                          publishing in the <Link href="/tiktok-scheduler">TikTok scheduler</Link> is{" "}
                          {availabilityPhrase(state, "TikTok")}), and use the{" "}
                          <Link href="/tools/tiktok-caption-generator">TikTok caption generator</Link> to turn each
                          video into a ready-to-post caption. See how to plan and schedule those videos in our guide to{" "}
                          <Link href="/guides/how-to-schedule-tiktok-videos">scheduling TikTok videos</Link>.
                        </p>
                        <p>
                          For more ways creators earn beyond one-off videos, read the{" "}
                          <Link href="/guides/how-to-make-money-on-social-media-2026">
                            guide to making money on social media in 2026
                          </Link>
                          .
                        </p>
                      </>
                    ),
                  }
                : section
            ),
          },
        };
  return (
    <ToolPageTemplate config={pageConfig} afterTool={payoutFactors} afterGuide={signupCta}>
      <MoneyCalculator platform="tiktok" />
    </ToolPageTemplate>
  );
}
