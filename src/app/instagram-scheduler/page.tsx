import type { Metadata } from "next";
import { MockCommentToDm, MockConnect, MockEmailAsk, MockLeads, MockPickTime, MockQueue, MockWeek } from "@/components/home/HomeMocks";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { publisherRef } from "@/lib/tool-schema";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { SoonBadge } from "@/components/PlanCta";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { ArrowRight } from "lucide-react";
import { AnimArt, ANIM_LABELS, type AnimName } from "@/components/AnimArt";
import { LandingDemo } from "@/app/LandingDemo";
import { LoopVideo } from "@/components/home/LoopVideo";
import { MediaBlock } from "@/components/site/MediaBlock";
import { SITE } from "@/components/site/media";
import { KeepExploring } from "@/components/scheduler/NetworkSchedulerPage";
import { NetDetails, NetFormats, NetPost, type NetMock } from "@/components/scheduler/SchedulerMocks";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const description = "Schedule Instagram posts, reels, carousels and stories, see suggested posting times, and auto-DM everyone who comments. Free plan, no credit card.";

export const metadata: Metadata = withSocial({
  title: { absolute: "Instagram Scheduler: Plan & Auto-Publish Posts and Reels" },
  description,
  alternates: { canonical: "/instagram-scheduler" },
});

type Mark = boolean | string;

// The hero card shows its own photo, so the creator photo is not repeated further down the page.
const igNet: NetMock = { id: "instagram", name: "Instagram", kind: "Reel", photo: "site/instagram-creator-setting-up-tripod-card" };
// Phone-frame photo per format card (feed post, reel, carousel, story), all different from the hero and tiles.
const formatPhotos = ["site/instagram-mounting-phone-on-tripod-card", "net-tiktok", "net-pinterest", "photo-shop-owner"];

// One card per Instagram format: shape preview + what Poskoo can do with it.
const formats: { name: string; ratio: string; shape: [number, number]; media: string; rows: [string, Mark][]; guide?: string }[] = [
  { name: "Feed post", ratio: "1:1, 4:5 or 1.91:1", shape: [4, 5], media: "Image", rows: [["Schedule & auto-publish", true], ["Suggested times", true], ["First comment", true], ["AI captions", true], ["Comment-to-DM", true]], guide: "/help/schedule-instagram-posts" },
  { name: "Reel", ratio: "9:16 (1080×1920)", shape: [9, 16], media: "Video (.mp4)", rows: [["Schedule & auto-publish", true], ["Suggested times", true], ["First comment", true], ["AI captions", true], ["Comment-to-DM", true]], guide: "/help/schedule-instagram-reels" },
  { name: "Carousel", ratio: "same ratio on every slide", shape: [1, 1], media: "2–10 images", rows: [["Schedule & auto-publish", true], ["Suggested times", true], ["First comment", true], ["AI captions", true], ["Comment-to-DM", true]], guide: "/help/schedule-instagram-carousel" },
  { name: "Story", ratio: "9:16 (1080×1920)", shape: [9, 16], media: "Image or video", rows: [["Schedule & auto-publish", true], ["Suggested times", true], ["First comment", "Not on Stories (API limit)"], ["AI captions", "No captions on Stories (API limit)"], ["Comment-to-DM", "Via story replies"]], guide: "/help/schedule-instagram-stories" },
];

const benefits: { title: string; text: string; art: AnimName; soon?: boolean }[] = [
  { title: "Week and month calendar", text: "Drag and drop posts across a week or month view so you can plan your feed at a glance.", art: "feat-calendar" },
  { title: "Posts, reels, carousels and stories", text: "Schedule feed posts, reels, multi-image carousels and stories from one composer.", art: "visual" },
  { title: "Suggested times to post", text: "See suggested publish times based on when your audience engaged with your auto-DMs, not generic guesses.", art: "analytics" },
  { title: "First comment with hashtags", text: "Queue a first comment with your hashtags so your caption stays clean while tags still go live.", art: "hashtag" },
  { title: "Write with AI", text: "Draft captions in your brand voice with AI, then tweak and schedule in the same flow.", art: "feat-ai" },
  { title: "Auto-DM when the post goes live", text: "Attach a comment-to-DM rule to a scheduled post so automation switches on the moment it publishes.", art: "feat-dm" },
];

const steps = [
  {
    n: "1",
    art: "/landing/step-connect.webp",
    alt: "Illustration of connecting an Instagram account securely through Meta's official login",
    title: "Connect Instagram",
    text: "Sign in with Meta's official login for Business or Creator accounts. We never ask for your password.",
  },
  {
    n: "2",
    art: "/landing/step-schedule.webp",
    alt: "Illustration of writing and scheduling an Instagram post on a calendar",
    title: "Write the post and pick a time",
    text: "Compose your caption, add media, set a first comment if you want, and choose when to publish.",
  },
  {
    n: "3",
    art: "/landing/step-dm.webp",
    alt: "Illustration of publishing a post with comment-to-DM automation sending a message",
    title: "Publish and DM commenters",
    text: `${BRAND.name} publishes at the scheduled time. If you added an auto-DM rule, commenters get your message in their DMs.`,
  },
];

const faqs = [
  {
    q: "Can I schedule Instagram reels and stories?",
    a: `Yes. ${BRAND.name} lets you schedule feed posts, reels, carousels and stories to go live at the time you pick.`,
  },
  {
    q: "Is it safe? Do you need my password?",
    a: `No password needed. You connect through Meta's official login and API, the same way Meta expects third-party apps to work. We never scrape or store your Instagram password.`,
  },
  {
    q: "What is the best time to post on Instagram?",
    a: `There is no one-size-fits-all answer. ${BRAND.name} suggests times based on your own engagement history: the hours when people triggered your auto-DMs over the last 30 days. Use them as a starting point and test what works for you.`,
  },
  {
    q: "Can I add a first comment?",
    a: "Yes. You can schedule a first comment with your hashtags or a call to action so it posts right after the main post goes live.",
  },
  {
    q: "Is there a free plan?",
    a: `Yes. The Free plan is $0 forever and includes 2 social accounts, 10 scheduled posts per month and 500 auto-DMs per month.`,
  },
  {
    q: "Can I combine scheduling with Instagram auto DM?",
    a: `Yes. Add a comment-to-DM rule when you schedule a post so everyone who comments a keyword gets your link in their DMs after publish. See our ${BRAND.name} auto-DM page for details.`,
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const webPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": `${BRAND.canonicalUrl}/instagram-scheduler#webpage`,
  url: `${BRAND.canonicalUrl}/instagram-scheduler`,
  name: "Instagram scheduler that auto-DMs every comment",
  description,
  isPartOf: { "@id": `${BRAND.canonicalUrl}#website` },
};

const appJsonLd = (aiReady: boolean) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: BRAND.name,
  url: `${BRAND.canonicalUrl}/instagram-scheduler`,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description,
  featureList: [
    "Instagram post, reel, carousel and story scheduling",
    "Week and month calendar",
    "Suggested posting times",
    "First comment with hashtags",
    ...(aiReady ? ["AI caption writing"] : []),
    "Comment-to-DM automation on publish",
  ],
  offers: softwareOffers(planReadiness()),
  publisher: publisherRef(),
});

export default async function InstagramScheduler() {
  // AI caption copy says "soon" until AI is switched on (featureReadiness "ai", incl. a key saved in admin).
  const aiReady = await isFeatureReadyNow("ai");
  const shownBenefits = aiReady
    ? benefits
    : benefits.map((b) => (b.title === "Write with AI" ? { ...b, soon: true, text: "AI caption drafts in your brand voice are coming soon. Until then, write captions yourself and schedule them in the same flow." } : b));
  const shownFormats = aiReady
    ? formats
    : formats.map((f) => ({ ...f, rows: f.rows.map(([label, v]): [string, Mark] => (label === "AI captions" && v === true ? [label, "Coming soon"] : [label, v])) }));
  return (
    <PublicShell className={s.sched} breadcrumbs={[{ name: "Instagram scheduler", path: "/instagram-scheduler" }]}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd(aiReady)).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webPageJsonLd).replace(/</g, "\\u003c") }}
      />
      <header className="hero">
        <div className={s.heroText}>
        <span className="pill"><span>NEW</span>Schedule posts · auto-DM on publish</span>
        <h1>Instagram scheduler that <em className="s mark">auto-DMs every comment</em></h1>
        <p className="lede">
          Yes, you can schedule Instagram posts for free: connect your account through Meta&apos;s official login, plan posts, reels, carousels and stories on a calendar, pick a time, and {BRAND.name} publishes them for you. The Free plan is $0 with no credit card, and a comment-to-DM rule sends your link to everyone who comments.
        </p>
        <form className="glassBar glass schedBar" action="/signup" method="get">
          <label className="sr-only" htmlFor="sched-email">Email</label>
          <input id="sched-email" name="email" type="email" placeholder="Enter your email..." autoComplete="email" required />
          <button type="submit">Get started free <ArrowRight size={18} aria-hidden="true" /></button>
        </form>
        <p className="heroFine schedFine"><svg width="16" height="16" aria-hidden="true"><use href="#sched-ok" /></svg>Free plan · 10 scheduled posts a month · no credit card</p>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={SITE.instagramPhoneTripodShoot} mock={<NetPost net={igNet} />} />
          <div className="demoChip chipA" aria-hidden="true"><span className="dot" style={{ background: "var(--violet)" }} />Scheduled · Thu 9:00 AM</div>
          <div className="demoChip chipB" aria-hidden="true"><svg width="15" height="15"><use href="#sched-ok" /></svg>Posted to Instagram</div>
        </div>
      </header>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true"><defs>
        <symbol id="sched-ok" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--green)" /><path d="M5 9.3l2.6 2.5L13 6.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></symbol>
      </defs></svg>

      <section id="features">
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Features</p>
            <h2>Everything you need to <em className="s">schedule Instagram</em></h2>
          </div>
          {/* Bento like the homepage: the first two features over footage with their mock-up floating, the rest as tiles. */}
          <div className="ipBento">
            {shownBenefits.map((b, i) => i < 2 ? (
              <article key={b.title} className="ipTile ipTileBig">
                <LoopVideo name={i === 0 ? "site/planning-notebook-and-laptop" : "site/orders-packing-together"} width={1280} height={720} />
                <div className="ipTileMock">{i === 0 ? <MockQueue /> : <NetFormats net={igNet} formats={[["Feed post", "Image"], ["Reel", "Video (.mp4)"], ["Carousel", "2–10 images"], ["Story", "Image or video"]]} />}</div>
                <div className="ipTileCap"><h3>{b.title}{b.soon ? <> <SoonBadge /></> : null}</h3><p>{b.text}</p></div>
              </article>
            ) : (
              <article key={b.title} className={`ipTile${i === 2 ? " ipTileDark" : i === 3 ? " ipTileMint" : i === 5 ? " ipTileSoft" : ""}`}>
                <div className="ipTileArt">{i === 3 ? <NetDetails net={igNet} fields={[["Caption", "Spring drop lands Friday at 9 AM."], ["First comment", "#springdrop #softcotton #newin"]]} /> : <AnimArt name={b.art} label={ANIM_LABELS[b.art]} />}</div>
                <h3>{b.title}{b.soon ? <> <SoonBadge /></> : null}</h3>
                <p>{b.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="howSection ipPanel ipGrad">
        <div className="wrap">
          <div className="head"><p className="eyebrow">How it works</p><h2>Three steps to your <em className="s mark">first scheduled post</em></h2></div>
          <div className="howGrid">
            {steps.map((st) => (
              <article key={st.n} className="howStep">
                <div className="howArt">{st.n === "1" ? <MockConnect /> : st.n === "2" ? <MockPickTime /> : <MockCommentToDm />}</div>
                <span className="howHead"><span className="howNum" aria-hidden="true">0{st.n}</span><span className="howNo">Step {st.n}</span></span>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="capabilities">
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Every format</p>
            <h2>What you can schedule for each <em className="s">Instagram format</em></h2>
          </div>
          <div className="formatGrid">
            {shownFormats.map((f, fi) => (
              <article key={f.name} className="formatCard">
                <div className="formatTop">
                  <span className="formatShape" style={{ aspectRatio: `${f.shape[0]} / ${f.shape[1]}`, backgroundImage: `url(/landing/photos/${formatPhotos[fi]}.webp)` }} aria-hidden="true"><i /></span>
                  <div><h3>{f.name}</h3><p>{f.media} · {f.ratio}</p></div>
                </div>
                <ul>
                  {f.rows.map(([label, v]) => (
                    <li key={label} className={v === true ? "yes" : "part"}>
                      <span aria-hidden="true">{v === true ? "✓" : "–"}</span>
                      {label}{v !== true && <em>{v}</em>}
                    </li>
                  ))}
                </ul>
                {f.guide && <Link className="go" href={f.guide}>Step-by-step guide <span aria-hidden="true">→</span></Link>}
              </article>
            ))}
          </div>
          <KeepExploring items={[
            <>Check your files before you schedule: the free <Link className={s.vlink} href="/tools/instagram-reels-size-checker">Instagram Reels size checker</Link>, <Link className={s.vlink} href="/tools/instagram-story-size-checker">Instagram Story size checker</Link> and <Link className={s.vlink} href="/tools/instagram-image-size">Instagram image size guide</Link>.</>,
            <>Write the post with the <Link className={s.vlink} href="/tools/instagram-caption-generator">free Instagram caption generator</Link> and <Link className={s.vlink} href="/tools/instagram-hashtag-generator">Instagram hashtag generator</Link>, split a wide image with the <Link className={s.vlink} href="/tools/instagram-carousel-splitter">carousel splitter</Link>, and pick a slot with the <Link className={s.vlink} href="/tools/best-time-to-post-on-instagram">best time to post on Instagram</Link> finder.</>,
            <>Polish your profile and grid with the free <Link className={s.vlink} href="/tools/instagram-font-generator">Instagram font generator</Link>, <Link className={s.vlink} href="/tools/instagram-bio-generator">Instagram bio generator</Link>, <Link className={s.vlink} href="/tools/instagram-grid-maker">Instagram grid maker</Link>, <Link className={s.vlink} href="/tools/instagram-carousel-maker">Instagram carousel maker</Link>, <Link className={s.vlink} href="/tools/instagram-post-preview">Instagram post preview</Link> and <Link className={s.vlink} href="/tools/instagram-line-break-generator">Instagram line break generator</Link>, browse <Link className={s.vlink} href="/tools/instagram-tools">all free Instagram tools</Link>, or see <Link className={s.vlink} href="/tools">all free social media tools</Link>.</>,
          ]} />
        </div>
      </section>

      <section id="demo">
        <div className="wrap">
          <div className="ipShowCard"><LandingDemo hideLink="/instagram-scheduler" art={{ schedule: <MockWeek wide />, dm: <MockEmailAsk wide /> }} steps={{ schedule: ["Connect Instagram", "Write the post and pick a time", "Publish and DM commenters"], dm: ["Connect Instagram", "Write the post and pick a time", "Publish and DM commenters"] }} /></div>
        </div>
      </section>

      <section>
        <div className="wrap split ipRow">
          <MediaBlock media={SITE.replyingTypingCloseup} mock={<MockLeads />} />
          <div className="copy">
          <h2>Schedule Instagram posts and auto-DM commenters <em className="s">from one place</em></h2>
          <p className="small">
            {BRAND.name} is a scheduler and an <Link className={s.vlink} href="/instagram-auto-dm">Instagram comment-to-DM automation</Link> tool in one. Set up <Link className={s.vlink} href="/help/auto-dm-instagram-comments">auto-DM on Instagram comments</Link>, follow the guides to <Link className={s.vlink} href="/help/schedule-instagram-posts">schedule Instagram posts</Link> and <Link className={s.vlink} href="/help/schedule-instagram-reels">schedule Instagram Reels</Link>, then compare <Link className={s.vlink} href="/pricing">plans and limits</Link> and see <Link className={s.vlink} href="/features">everything in {BRAND.name}</Link>.
          </p>
        </div>
        </div>
      </section>

      <section aria-label="Scheduling at work">
        <div className="wrap">
          {/* Three tall footage tiles; the captions are lines from this page's feature list. */}
          <ul className="ipTall">
            <li><LoopVideo name="site/creators-talking-to-camera-tall" width={720} height={960} /><p>Instagram post, reel, carousel and story scheduling</p></li>
            <li><LoopVideo name="site/planning-at-desk-tall" width={720} height={960} /><p>Suggested posting times</p></li>
            <li><LoopVideo name="site/threads-texting-by-window-tall" width={720} height={960} /><p>Comment-to-DM automation on publish</p></li>
          </ul>
        </div>
      </section>

      <section>
        <div className="wrap">
          <nav className="relChips" aria-label="Related pages">
            <span>Keep exploring</span>
            <Link href="/instagram-auto-dm">Instagram auto DM</Link>
            <Link href="/instagram-scheduler/pricing">Scheduler pricing &amp; limits</Link>
            <Link href="/buffer-alternative">Poskoo vs Buffer</Link>
            <Link href="/later-alternative">Poskoo vs Later</Link>
            <Link href="/tools">Free Instagram tools</Link>
          </nav>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Questions</p>
            <h2>Instagram scheduler questions</h2>
          </div>
          <div className="faq">
            {faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="cta">
            <div className="ctaCopy">
              <p className="ctaEyebrow">Ready when you are</p>
              <h2>Schedule your next post <em className="s">in minutes</em></h2>
              <p>Connect Instagram in one tap, drop your posts on the calendar and let Poskoo publish them, then DM everyone who comments.</p>
              <form className="glassBar ctaBar" action="/signup" method="get">
                <label className="sr-only" htmlFor="sched-cta-email">Email</label>
                <input id="sched-cta-email" name="email" type="email" placeholder="Enter your email..." autoComplete="email" required />
                <button type="submit">Get started free <ArrowRight size={18} aria-hidden="true" /></button>
              </form>
              <ul className="ctaChecks">
                <li><svg width="18" height="18" aria-hidden="true"><use href="#sched-ok" /></svg>Free plan</li>
                <li><svg width="18" height="18" aria-hidden="true"><use href="#sched-ok" /></svg>No credit card</li>
                <li><svg width="18" height="18" aria-hidden="true"><use href="#sched-ok" /></svg>Official Meta API</li>
              </ul>
            </div>
            <AnimArt name="card-leads" label="Two friends high-five next to a board of new leads" />
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
