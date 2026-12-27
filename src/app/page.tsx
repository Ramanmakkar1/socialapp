// OWNER-APPROVED HOMEPAGE DESIGN (restored 2026-11-18 from 60cad71). Do NOT change layout, sections, hero, demo or styles. SEO bots: text/meta only, never design.
// OWNER-APPROVED 2026-11-24: TryPost-style hero with Poskoo illustrations — do not change without Raman.
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { HOME_CANONICAL } from "@/lib/canonical";
import { isPathIndexable } from "@/lib/indexability";
import { PLATFORMS_ANSWER, getPlatformCopy } from "@/lib/platform-support";
import { HOME_DESCRIPTION_WITH_AI, PAGE_DESCRIPTIONS } from "@/lib/public-pages";
import { cancelAnswer, plansFor, plansNote } from "@/lib/plans";
import { isFeatureReadyNow, planReadinessNow } from "@/lib/featureReadinessNow";
import { PlanCards } from "@/components/PlanCta";
import { lexend, outfit } from "@/lib/fonts";
import styles from "./landing.module.css";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { LandingDemo } from "./LandingDemo";
import { HeroVideo } from "@/components/HeroVideo";
import { GoogleButton } from "@/components/GoogleButton";
import { HomeCarousel } from "@/components/home/HomeCarousel";
import { LoopVideo } from "@/components/home/LoopVideo";
import { HomeMotion } from "@/components/home/HomeMotion";
import { MockBio, MockChart, MockCommentToDm, MockComposer, MockConnect, MockEmailAsk, MockKeyword, MockLeads, MockPickTime, MockQueue, MockThread, MockWeek } from "@/components/home/HomeMocks";
import { ArrowRight, AtSign, BarChart3, CalendarDays, Clock, Facebook, Instagram, Link2, MailX, Sparkles, Youtube, Send, MessageCircle } from "lucide-react";
import PoskooMark from "@/components/PoskooMark";
import { BlueskyIcon, LinkedInIcon, MastodonIcon, PinterestIcon, TikTokIcon, XIcon } from "@/components/brandIcons";
import { BrandLogo, hasBrandLogo } from "@/components/BrandLogo";
import { homePageJsonLd } from "./homeJsonLd";
import { HomeSchema } from "@/components/HomeSchema";
import { CtaPhoto } from "@/components/site/CtaPhoto";
const title = `Instagram Scheduler & Auto-DM Automation Tool | ${BRAND.name}`;
const description = PAGE_DESCRIPTIONS["/"];
const BASE_DESCRIPTION = description;
// OWNER-APPROVED 2026-11-17: the canonical is ALWAYS the production URL https://poskoo.com/.
// Never point it at the old staging host — that tells Google to drop
// poskoo.com from the index. If an audit of the staging host complains, redirect that host
// to poskoo.com instead of changing this line.
const canonical = HOME_CANONICAL;
// The shared description doesn't claim AI; once AI is switched on (isFeatureReadyNow("ai")) the
// meta description mentions AI captions. Evaluated at request/revalidate time like the page.
export async function generateMetadata(): Promise<Metadata> {
 const description = (await isFeatureReadyNow("ai")) ? HOME_DESCRIPTION_WITH_AI : BASE_DESCRIPTION;
 return {
 metadataBase: new URL(BRAND.canonicalUrl),
 title: { absolute: title }, description, alternates: { canonical: HOME_CANONICAL },
 robots: isPathIndexable("/") ? { index: true, follow: true } : { index: false, follow: false },
openGraph: { title, description, url: canonical, siteName: BRAND.name, images: [{ url: `${BRAND.canonicalUrl}/landing/hero.webp`, width: 1400, height: 933, alt: "Poskoo Instagram scheduling and auto-DM" }] },
  twitter: { card: "summary_large_image", title, description, images: [`${BRAND.canonicalUrl}/landing/hero.webp`] },
 };
}
export const dynamic = "force-static";
// Pricing cards follow the RUNTIME env and a stored AI key (src/lib/featureReadinessNow.ts; the Docker
// build has no env or DB, so it fails closed to "launching soon"):
// regenerate in the background at most every 10 minutes.
export const revalidate = 600;
// Hero: network tiles floating around the headline (left / right clusters, positions in landing.module.css).
const HERO_TILES = [
  { id: "instagram", Icon: Instagram, color: "#E1306C" },
  { id: "facebook", Icon: Facebook, color: "#1877F2" },
  { id: "linkedin", Icon: LinkedInIcon, color: "#0A66C2" },
  { id: "x", Icon: XIcon, color: "#111111" },
  { id: "youtube", Icon: Youtube, color: "#FF0033" },
  { id: "tiktok", Icon: TikTokIcon, color: "#111111" },
  { id: "pinterest", Icon: PinterestIcon, color: "#E60023" },
  { id: "threads", Icon: AtSign, color: "#111111" },
  { id: "bluesky", Icon: BlueskyIcon, color: "#1185FE" },
  { id: "mastodon", Icon: MastodonIcon, color: "#6364FF" },
  { id: "telegram", Icon: Send, color: "#229ED9" },
  { id: "discord", Icon: MessageCircle, color: "#5865F2" },
];
const NETWORK_NAME: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", x: "X", youtube: "YouTube", tiktok: "TikTok", pinterest: "Pinterest", threads: "Threads", bluesky: "Bluesky", mastodon: "Mastodon", telegram: "Telegram", discord: "Discord" };
// "Who it's for" photo row. The portraits are generated images (not real people, see NOTICE.md): cards are
// labelled by use case only and link to the matching page. No names, handles, quotes or results.
const USE_CASES = [
  { href: "/social-media-scheduler-for-creators", tag: "For creators", title: "Social media scheduler for creators", img: "photo-creator", alt: "A content creator adjusting her phone on a tripod next to a ring light" },
  { href: "/social-media-scheduler-for-coaches", tag: "For coaches", title: "Social media scheduler for coaches", img: "photo-coach", alt: "A personal trainer guiding a client on a rowing machine in a gym" },
  { href: "/social-media-scheduler-for-small-business", tag: "For local shops", title: "Social media scheduler for small business", img: "photo-shop-owner", alt: "A florist in an apron laughing on the phone in her flower shop" },
  { href: "/social-media-scheduler-for-agencies", tag: "For agencies", title: "Social media scheduler for agencies", img: "photo-agency", alt: "A young professional talking with a colleague at a laptop in a creative office" },
  { href: "/social-media-scheduler-for-restaurants", tag: "For restaurants", title: "Social media scheduler for restaurants", img: "photo-restaurant", alt: "Someone in a cafe taking an order on the phone while holding a tablet" },
  { href: "/social-media-scheduler-for-ecommerce", tag: "For online shops", title: "Social media scheduler for ecommerce brands", img: "photo-online-shop", alt: "Someone sorting clothes at a desk with a laptop, boxes and a clothes rail behind them" },
  { href: "/social-media-scheduler-for-real-estate", tag: "For real estate", title: "Social media scheduler for real estate agents", img: "photo-real-estate", alt: "An estate agent showing a bright empty room to a couple" },
];
const faqs = [{"q": "What is Poskoo?", "a": "Poskoo is a web app that schedules and auto-publishes your social media posts, and automatically sends an Instagram DM with your link to everyone who comments a keyword. It also captures emails in the DM, gives you a link-in-bio page and shows which posts bring in clicks and leads. It uses each platform's official API, and the Free plan costs $0."}, {"q": "Is it safe for my Instagram account?", "a": "Poskoo uses Meta's official API and stays within its limits. You log in on Instagram's own screen, we never see your password, and you can disconnect any time."}, {"q": "Which platforms are supported?", "a": PLATFORMS_ANSWER}, {"q": "Do I need a business account?", "a": "For auto-DMs and insights your Instagram needs to be a professional account (Business or Creator). Switching is free in the Instagram app."}, {"q": "Can I cancel any time?", "a": "Yes. Pro and Agency are month to month (or yearly) with no contract. Cancel from Settings > Plan & billing and you keep your plan until the end of the period you paid for."}, {"q": "Is Poskoo free?", "a": "Yes. The Free plan costs $0 and includes 2 social accounts, 10 scheduled posts a month and 500 auto-DMs a month. No card is needed to sign up."}, {"q": "How does comment-to-DM work?", "a": "You pick a post and a keyword. When someone comments that keyword, Poskoo sends them a private Instagram DM with your link, and can ask for their email first so you collect a lead."}, {"q": "Can I schedule Reels and carousels?", "a": "Yes. Paste a public .mp4 link to schedule a Reel, or 2 to 10 image links to schedule a carousel. Poskoo publishes it at the time you pick and shows clear success or failure status."}];
export default async function Home() {
// Paid plans / AI items: "Launching soon" until featureReadiness says they're switched on.
const r = await planReadinessNow();
const plans = plansFor(r);
// Networks that can publish on this server today (keys + approvals; src/lib/platform-support.ts).
const platforms = getPlatformCopy();
const isLive = (id: string) => platforms.catalog.some((e) => e.id === id && e.live);
const liveSocial = platforms.catalog.filter((e) => e.live && e.group === "social");
const moreLive = platforms.liveCount - liveSocial.length;
// "Works with" strip (below the hero): the four core networks lead (owner decision 2026-11-15),
// then every other live social network in catalog order.
const WORKS_LEAD = ["instagram", "facebook", "threads", "youtube"];
const worksWith = [
  ...WORKS_LEAD.map((id) => platforms.catalog.find((e) => e.id === id)).filter((e) => e !== undefined),
  ...liveSocial.filter((e) => !WORKS_LEAD.includes(e.id)),
];
// One network as a chip: its real logo when we have one, otherwise a neutral dot.
const netChip = (label: string) => {
  const id = platforms.catalog.find((e) => e.label === label)?.id ?? "";
  return <li key={label}>{hasBrandLogo(id) ? <BrandLogo id={id} size={15} /> : <i aria-hidden="true" />}{label}</li>;
};
// Facts for the red bands: read from the Free plan card so they can never drift from the pricing data.
const freePlan = plans.find((p) => p.name === "Free");
const freeDms = freePlan?.items.map((i) => i.text.match(/^([\d,]+)\s+(auto-DMs.*)$/)).find(Boolean);
const faqList = faqs.map((f) => (f.q === "Can I cancel any time?" ? { ...f, a: cancelAnswer(r) } : f));
const jsonLd = homePageJsonLd(faqList, r, title);
return <main className={`${styles.landing} ipSite ipHome ${outfit.variable} ${lexend.variable}`}>
<HomeSchema data={jsonLd} />
<HomeMotion />
<svg width="0" height="0" style={{"position": "absolute"}} aria-hidden="true"><defs>
  <symbol id="ok" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--green)"/><path d="M5 9.3l2.6 2.5L13 6.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></symbol>
  <symbol id="no" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--red)"/><path d="M6 6l6 6M12 6l-6 6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"/></symbol>
  <symbol id="ipOk" viewBox="0 0 18 18"><path d="M3.5 9.6l3.4 3.3L14.5 5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round"/></symbol>
  <symbol id="ipNo" viewBox="0 0 18 18"><path d="M5 5l8 8M13 5l-8 8" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round"/></symbol>
</defs></svg>

{/* OWNER-APPROVED 2026-11-24, updated 2026-12-17 at Raman's request (rebrand in the style of impact.com's
    hero) — do not change without Raman. The white pill header sits on the page above the panel. The panel
    is one rounded block filled edge to edge with a licensed stock clip (Pexels video 8126231, see NOTICE.md)
    under a dark overlay: white centred copy with one accent line, the signup, and the network strip along
    the bottom. (The dashboard picture that used to follow the panel was removed at Raman's request.) */}
<div className="wrap ipNav"><SiteHeader onHome /></div>
<div className="tpHero ipHero">
  <HeroVideo src="/landing/hero-people.mp4?v=3" smallSrc="/landing/hero-people-sm.mp4?v=3" poster="/landing/hero-people-poster.webp?v=2" />
  <div className="wrap">
    <header className="hero heroCenter tpCopy" id="top">
      <Link className="pill glass heroPill" href="#channels"><span>NEW</span><b>Now publishing to {platforms.liveCountText}</b> <i aria-hidden="true">→</i></Link>
      <h1><span className="h1Line">Schedule posts.</span> <span className="h1Line ipAccent">Auto&#8209;DM every comment.</span> <span className="h1Line">Grow on Poskoo.</span></h1>
      <p className="lede">Plan every post on one calendar. Anyone who comments your keyword gets your link by DM, usually within a few minutes.</p>
      <div className="heroSignup">
        <form className="glassBar glass" action="/signup" method="get">
          <label className="sr-only" htmlFor="hero-email">Email</label>
          <input id="hero-email" name="email" type="email" placeholder="Your email address" autoComplete="email" required />
          <button type="submit">Start free <ArrowRight size={18} aria-hidden="true" /></button>
        </form>
        <div className="heroAlt">
          <GoogleButton className="googleChip" label="Sign up with Google" />
          <span className="heroFine"><svg width="15" height="15" aria-hidden="true"><use href="#ok" /></svg>Free plan, no card</span>
          <span className="heroLogin">Have an account? <Link href="/login">Log in</Link></span>
        </div>
      </div>
    </header>
  </div>
  {/* Networks Poskoo publishes to, as one slow moving strip along the bottom of the panel. */}
  <div className="ipMarquee" aria-label="Networks Poskoo publishes to">
    <ul className="ipTrack">
      {[...HERO_TILES, ...HERO_TILES].map(({ id, Icon, color }, i) => (
        <li key={`${id}-${i}`} aria-hidden={i >= HERO_TILES.length ? true : undefined}>
          <span style={{ color }}>{hasBrandLogo(id) ? <BrandLogo id={id} size={22} /> : <Icon width={21} height={21} strokeWidth={2} />}</span>
          <b>{NETWORK_NAME[id] ?? id}</b>
          <i aria-hidden="true" />
        </li>
      ))}
    </ul>
  </div>
</div>
<div className="wrap">
  {/* Slim trust row under the hero: the network list (links to the full list below), then two facts
      that are stated elsewhere on the page. */}
  <div className="works ipWorks">
    <p className="ipWorksNets"><span>Works with</span>{worksWith.map((e) => <b key={e.id}>{e.label}</b>)}{moreLive > 0 && <a href="#channels">+ {moreLive} more</a>}</p>
    <p className="ipWorksFacts"><span><svg width="16" height="16" aria-hidden="true"><use href="#ipOk" /></svg>Official APIs only</span><span><svg width="16" height="16" aria-hidden="true"><use href="#ipOk" /></svg>Free plan, no card</span></p>
  </div>
</div>

<section className="howSection ipPanel ipGrad">
  <div className="wrap">
    <div className="head"><p className="eyebrow">Three steps</p><h2>How Poskoo works in 3 steps</h2></div>
    <div className="howGrid">
      <article className="howStep">
        <div className="howArt"><MockConnect /></div>
        <span className="howHead"><span className="howNum" aria-hidden="true">01</span><span className="howNo">Step 1</span></span>
        <h3>Connect your social media</h3>
        <p>Link Instagram, Facebook and Threads with each app&apos;s own official login. We never see your passwords.</p>
      </article>
      <article className="howStep">
        <div className="howArt"><MockPickTime /></div>
        <span className="howHead"><span className="howNum" aria-hidden="true">02</span><span className="howNo">Step 2</span></span>
        <h3>Plan and schedule posts</h3>
        <p>Schedule Reels, carousels and single posts for the time you pick, in your time zone.</p>
      </article>
      <article className="howStep">
        <div className="howArt"><MockCommentToDm /></div>
        <span className="howHead"><span className="howNum" aria-hidden="true">03</span><span className="howNo">Step 3</span></span>
        <h3>Auto-DM every keyword comment</h3>
        <p>When someone comments your keyword, Poskoo sends them your link by DM.</p>
      </article>
    </div>
  </div>
</section>

<section id="how"><div className="wrap">
  <div className="head"><p className="eyebrow">Three jobs, one app</p><h2>Everything between <em className="s">posting</em> and <em className="s">getting paid</em></h2></div>
  {/* Three alternating rows: footage on one side with that job's mock-up floating over a corner, copy on the other.
      The check-list lines repeat sentences from the steps, the feature tiles and the "With Poskoo" list. */}
  <div className="ipJobs">
    <article className="ipJob">
      <div className="ipJobMedia"><LoopVideo name="planning-at-desk" width={1280} height={960} /><div className="ipJobMock"><MockWeek /></div></div>
      <div className="ipJobCopy"><span className="no">01 / Schedule</span><h3>Plan a month in one sitting.</h3><p>Drag posts onto the calendar and they go live at the time you choose.</p><ul className="ipChecks"><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Schedule Reels, carousels and single posts for the time you pick, in your time zone.</li><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Plan a week of Instagram, Facebook and Threads posts on one calendar.</li></ul><ul className="ipChips ipJobExtra" aria-label="Networks you can schedule to">{liveSocial.slice(0, 6).map((e) => netChip(e.label))}</ul><Link className="go ipJobCta" href="/instagram-scheduler">See the calendar <span aria-hidden="true">→</span></Link></div>
    </article>
    <article className="ipJob">
      <div className="ipJobMedia"><LoopVideo name="smiling-at-phone" width={1280} height={960} /><div className="ipJobMock"><MockKeyword /></div></div>
      <div className="ipJobCopy"><span className="no">02 / Auto-DM</span><h3>Every comment gets your link.</h3><p>Pick a word like LINK or PRICE. Anyone who comments it gets a DM, usually within a few minutes, day or night.</p><ul className="ipChecks"><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Every keyword comment gets a DM, usually within a few minutes</li><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Works 24/7 on posts, Reels and carousels</li></ul><ul className="ipChips ipJobExtra ipKeys" aria-label="Example keywords"><li>LINK</li><li>PRICE</li><li>GUIDE</li><li className="ipKeyFact"><Clock width={14} height={14} aria-hidden="true" />usually within a few minutes</li></ul><Link className="go ipJobCta" href="/instagram-auto-dm">Watch it work <span aria-hidden="true">→</span></Link></div>
    </article>
    <article className="ipJob">
      <div className="ipJobMedia"><LoopVideo name="shop-owner-pleased-phone" width={1280} height={960} /><div className="ipJobMock"><MockLeads /></div></div>
      <div className="ipJobCopy"><span className="no">03 / Grow</span><h3>Turn followers into leads.</h3><p>Collect emails right in the DM, then see which posts bring them in.</p><ul className="ipChecks"><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Emails saved as leads</li><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Ask for an email in the DM and save every new lead in one place.</li><li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>See reach, comments, DMs, link clicks and leads for every post, so you know what works.</li></ul><p className="chLinks ipJobExtra"><Link className="go" href="/instagram-dm-lead-generation">Instagram DM lead generation <span aria-hidden="true">→</span></Link><Link className="go" href="/social-media-analytics">Social media analytics <span aria-hidden="true">→</span></Link></p><Link className="go ipJobCta" href="/instagram-auto-dm/templates">Start collecting <span aria-hidden="true">→</span></Link></div>
    </article>
  </div>
</div></section>

<section className="ipWho" aria-labelledby="who-title"><div className="wrap">
  <div className="head ipHeadLeft"><p className="eyebrow">Who it&apos;s for</p><h2 id="who-title">Built for the way <em className="s">you post</em></h2></div>
  <HomeCarousel label="Who Poskoo is for">
    {USE_CASES.map((u) => (
      <li key={u.href} className="ipPhotoCard">
        <Link href={u.href}>
          <Image src={`/landing/photos/${u.img}.webp`} width={1120} height={1400} sizes="(max-width: 640px) 84vw, (max-width: 1100px) 46vw, 440px" loading="lazy" alt={u.alt} />
          <span className="ipPhotoTag">{u.tag}</span>
          <span className="ipPhotoFoot"><b>{u.title}</b><i aria-hidden="true"><ArrowRight width={16} height={16} /></i></span>
        </Link>
      </li>
    ))}
  </HomeCarousel>
</div></section>

<section className="ipProblem"><div className="wrap">
  <div className="split ipRow">
    <div className="art ipPhoto"><Image src="/landing/photos/replying-at-desk.webp" width={1800} height={1200} sizes="(max-width: 960px) 94vw, 50vw" loading="lazy" alt="Someone at a desk with an open notebook and a laptop, typing on a phone" /></div>
    <div className="copy">
      <p className="eyebrow">Sound familiar?</p>
      <h2>Replying by hand doesn&apos;t scale</h2>
      <p>Every good post brings the same flood of &quot;where can I get this?&quot; messages. Answering them one by one eats your evenings and loses you sales.</p>
      <div className="pains">
        <div className="pain"><i aria-hidden="true"><Link2 width={18} height={18} /></i><b>Same link, all day</b><span>You paste one link into DMs dozens of times.</span></div>
        <div className="pain"><i aria-hidden="true"><Clock width={18} height={18} /></i><b>Slow replies</b><span>By the time you answer, they&apos;ve scrolled on.</span></div>
        <div className="pain"><i aria-hidden="true"><MailX width={18} height={18} /></i><b>Lost leads</b><span>No emails saved, no idea which post worked.</span></div>
      </div>
    </div>
  </div>
  <div className="vs">
    <div><h3>Without Poskoo</h3><ul>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipNo"/></svg>Hours a day on copy-paste replies</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipNo"/></svg>Messages missed while you sleep or film</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipNo"/></svg>Posting by hand on every app, one by one</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipNo"/></svg>No email list from your comments</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipNo"/></svg>Paying for four or five separate tools</li></ul></div>
    <span className="ipVsMark" aria-hidden="true">vs</span>
    <div className="with"><h3><PoskooMark size={30} />With Poskoo</h3><ul>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk"/></svg>Every keyword comment gets a DM, usually within a few minutes</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk"/></svg>Works 24/7 on posts, Reels and carousels</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk"/></svg>Schedule a month of Instagram posts in one sitting</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk"/></svg>Emails saved as leads</li>
      <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk"/></svg>One plan for scheduling, DMs, links and analytics</li></ul>
      <Link className="btn ipVsBtn" href="/signup">Start free <span aria-hidden="true">→</span></Link></div>
  </div>
</div></section>

<section id="demo"><div className="wrap">
  {/* Product showcase: a large video panel carrying the section's label and headline, with the working
      demo (tabs, links, mock-ups) in a white card that overlaps its lower edge. */}
  <div className="ipShow">
    <LoopVideo name="creator-filming-at-home" width={1440} height={810} />
    <p className="ipPhotoTag">Two workflows, one app</p>
    <h2 className="ipShowCap">From scheduled post to <em className="s">new lead</em></h2>
  </div>
  <div className="ipShowCard">
    <LandingDemo hideHead art={{ schedule: <MockWeek wide />, dm: <MockEmailAsk wide /> }} steps={{ schedule: ["Plan and schedule posts", "Drag posts onto the calendar", "They go live at the time you choose"], dm: ["Pick a word like LINK or PRICE", "Anyone who comments it gets a DM", "Collect emails right in the DM"] }} />
  </div>
</div></section>

<section id="channels"><div className="wrap">
  <div className="split rev ipRow">
    <div className="copy">
      <p className="eyebrow">Multi-channel scheduling</p>
      <h2>Write once. <em className="s">Post everywhere</em></h2>
      <p>Schedule posts to {platforms.liveText} from one calendar, each with its own caption.</p>
      <ul className="channels">
        {isLive("instagram") && <li><span className="chIcon" style={{ background: "#fff", border: "1px solid var(--line)" }}><BrandLogo id="instagram" size={22} /></span><span className="chText"><b>Instagram</b><span>Feed posts, carousels, Reels and Stories</span></span><span className="chLive">Live</span></li>}
        {isLive("facebook") && <li><span className="chIcon" style={{ background: "#fff", border: "1px solid var(--line)" }}><BrandLogo id="facebook" size={22} /></span><span className="chText"><b>Facebook</b><span>Posts to your Facebook Pages</span></span><span className="chLive">Live</span></li>}
        {isLive("threads") && <li><span className="chIcon" style={{ background: "#fff", border: "1px solid var(--line)" }}><BrandLogo id="threads" size={22} /></span><span className="chText"><b>Threads</b><span>Posts to your Threads profile</span></span><span className="chLive">Live</span></li>}
        {isLive("youtube") && <li><span className="chIcon" style={{ background: "#fff", border: "1px solid var(--line)" }}><BrandLogo id="youtube" size={22} /></span><span className="chText"><b>YouTube</b><span>Videos and Shorts to your channel</span></span><span className="chLive">Live</span></li>}
      </ul>
      <div className="ipNet">
        <p className="ipNetTitle">Live now</p>
        <ul className="ipChips">{liveSocial.map((e) => netChip(e.label))}</ul>
        {platforms.live.chat.length > 0 && <><p className="ipNetTitle">Chat</p><ul className="ipChips">{platforms.live.chat.map((l) => netChip(l))}</ul></>}
        <details className="ipMore">
          <summary><span>Show all networks</span></summary>
          {platforms.live.blogs.length > 0 && <><p className="ipNetTitle">Blogs, newsletters and self-hosted</p><ul className="ipChips">{platforms.live.blogs.map((l) => netChip(l))}</ul></>}
          {platforms.awaiting.length + platforms.soon.length > 0 && <><p className="ipNetTitle">Coming soon</p><ul className="ipChips ipChipsSoon">{[...platforms.awaiting, ...platforms.soon].map((l) => netChip(l))}</ul></>}
        </details>
      </div>
      <p className="chLinks"><Link className="go" href="/threads-scheduler">See the Threads scheduler <span aria-hidden="true">→</span></Link><Link className="go" href="/linkedin-scheduler">Schedule LinkedIn posts <span aria-hidden="true">→</span></Link><Link className="go" href="/social-media-scheduler-comparison">Compare social media schedulers <span aria-hidden="true">→</span></Link></p>
    </div>
    <div className="art ipRowVid"><LoopVideo name="posting-from-sofa" width={1280} height={960} /></div>
  </div>
</div></section>

<section id="features"><div className="wrap">
  <div className="head"><p className="eyebrow">What you get</p><h2>One app for the whole <em className="s">post-to-lead</em> loop</h2></div>
  {/* Bento: two large tiles over stock footage with the mock-up floating as a white card, then four
      smaller tiles, two of them in strong colours. Titles and paragraphs are unchanged. */}
  <div className="ipBento">
    <article className="ipTile ipTileBig">
      <LoopVideo name="packing-orders-laptop" width={1280} height={720} />
      <div className="ipTileMock"><MockQueue /></div>
      <div className="ipTileCap">
        <h3>Calendar</h3>
        <p>Plan a week of Instagram, Facebook and Threads posts on one calendar.</p>
      </div>
    </article>
    <article className="ipTile ipTileBig">
      <LoopVideo name="hands-replying-on-phone" width={1280} height={720} />
      <div className="ipTileMock ipTileMockCard"><MockThread /></div>
      <div className="ipTileCap">
        <h3>Comment to DM</h3>
        <p>When someone comments your keyword, Poskoo sends them your link by Instagram DM.</p>
      </div>
    </article>
    <article className="ipTile ipTileDark">
      <div className="ipTileArt"><MockComposer /></div>
      <h3>AI captions</h3>
      <p>{r.ai ? "Draft captions in your brand voice with AI, then edit and schedule." : "AI caption drafts in your brand voice are coming soon. Until then, write captions yourself and schedule them."}</p>
      <Link className="bentoLink ipStretch" href="/ai-social-media-manager">AI social media manager <span aria-hidden="true">→</span></Link>
    </article>
    <article className="ipTile ipTileMint">
      <div className="ipTileArt"><MockEmailAsk /></div>
      <h3>Lead capture</h3>
      <p>Ask for an email in the DM and save every new lead in one place.</p>
      <Link className="bentoLink ipStretch" href="/instagram-dm-lead-generation">Instagram DM lead generation <span aria-hidden="true">→</span></Link>
    </article>
    <article className="ipTile ipTilePhoto">
      <div className="ipTileArt">
        <Image className="ipTileBg" src="/landing/photos/baker-boxing-order.webp" width={1200} height={800} sizes="(max-width: 600px) 92vw, (max-width: 1100px) 46vw, 340px" loading="lazy" alt="" />
        <MockBio />
      </div>
      <h3>Link in bio</h3>
      <p>One page for every link in your Instagram bio, with click tracking and four themes.</p>
      <Link className="bentoLink ipStretch" href="/instagram-link-in-bio">Build your Instagram link-in-bio page <span aria-hidden="true">→</span></Link>
    </article>
    <article className="ipTile ipTileSoft">
      <div className="ipTileArt"><MockChart /></div>
      <h3>Analytics</h3>
      <p>See reach, comments, DMs, link clicks and leads for every post, so you know what works.</p>
      <Link className="bentoLink ipStretch" href="/social-media-analytics">Social media analytics <span aria-hidden="true">→</span></Link>
    </article>
  </div>
  <p className="chLinks ipLinksRow"><Link className="go" href="/features">Explore every Poskoo feature <span aria-hidden="true">→</span></Link><Link className="go" href="/social-media-inbox">See the social media inbox <span aria-hidden="true">→</span></Link><Link className="go" href="/pricing">Compare plans and pricing <span aria-hidden="true">→</span></Link><Link className="go" href="/metricool-alternative">Metricool alternative with Instagram auto-DM <span aria-hidden="true">→</span></Link><Link className="go" href="/tools/youtube-title-counter">YouTube title and description counter <span aria-hidden="true">→</span></Link></p>
</div></section>

<section className="ipBreather" aria-label="Poskoo at work"><div className="wrap">
  {/* Three tall footage tiles (anonymous stock models, see NOTICE.md). The captions repeat lines from the
      "With Poskoo" list above; the two red bands repeat facts from the Free plan card below. */}
  <ul className="ipTall">
    <li><LoopVideo name="creator-filming-kitchen" width={720} height={960} /><p>Schedule a month of Instagram posts in one sitting</p></li>
    <li><LoopVideo name="friends-on-phones" width={720} height={960} /><p>Every keyword comment gets a DM, usually within a few minutes</p></li>
    <li><LoopVideo name="barista-at-work" width={720} height={960} /><p>Works 24/7 on posts, Reels and carousels</p></li>
  </ul>
  {freePlan && <div className="ipFacts">
    <p className="ipFact"><b>{freePlan.price}</b><span>{freePlan.per}. No credit card needed.</span></p>
    {freeDms && <p className="ipFact"><b>{freeDms[1]}</b><span>{freeDms[2]} on the Free plan</span></p>}
  </div>}
</div></section>

<section className="ipSub ipPanel ipBeige"><div className="wrap">
  <div className="split subSplit ipRow">
    <div className="copy">
      <p className="eyebrow">One subscription</p>
      <h2>Stop paying <em className="s">here and there</em></h2>
      <p>Most <Link href="/social-media-scheduler-for-creators">creators</Link> pay for a stack of apps. Poskoo puts it all in one plan, with one login and one bill.</p>
    </div>
    {/* The five separate tools as small struck-through "app" cards, fanned, flowing into one Poskoo plan card. */}
    <div className="replace">
      <div className="old">
        <span><i aria-hidden="true"><CalendarDays width={18} height={18} /></i>Content scheduler</span>
        <span><i aria-hidden="true"><MessageCircle width={18} height={18} /></i>Comment-to-DM tool</span>
        <span><i aria-hidden="true"><Link2 width={18} height={18} /></i>Link in bio app</span>
        <span><i aria-hidden="true"><Sparkles width={18} height={18} /></i>AI caption writer</span>
        <span><i aria-hidden="true"><BarChart3 width={18} height={18} /></i>Analytics tool</span>
      </div>
      <span className="to" aria-hidden="true">→</span>
      <div className="new"><PoskooMark size={44} /><b>Poskoo</b><small>Start free from $0</small><Link className="btn" href="/pricing">View pricing <span aria-hidden="true">→</span></Link></div>
    </div>
  </div>
</div></section>

<section id="pricing" className="ipPanel ipGrad"><div className="wrap">
  <div className="head"><p className="eyebrow">Pricing</p><h2>Simple plans. <em className="s">Start free</em></h2></div>
  <PlanCards plans={plans} />
  <p className="small" style={{ textAlign: "center", marginTop: "20px" }}>{plansNote(r)}</p>
</div></section>

<section id="faq"><div className="wrap">
  {/* 2026-11-24 FAQ redesign (owner request): sticky intro + help card on the left, numbered
      accordion on the right. Questions/answers and the FAQPage JSON-LD (faqList) are unchanged. */}
  <div className="faqV2">
    <div className="faqIntro">
      <div className="head"><p className="eyebrow">Questions</p><h2>Good to know</h2></div>
      <p className="faqLede">Scheduling, auto-DMs, plans and safety: the answers people ask for most.</p>
      <div className="faqHelp">
        <span className="faqHelpIcon" aria-hidden="true"><MessageCircle width={20} height={20} /></span>
        <b>Still have a question?</b>
        <span>A real person replies within one business day.</span>
        <div className="faqHelpLinks">
          <a href={`mailto:${BRAND.supportEmail}`}>Email us</a>
          <Link href="/guides">Read the guides <ArrowRight width={14} height={14} /></Link>
        </div>
      </div>
      <ul className="faqLinks">
        <li><Link href="/features">Explore every Poskoo feature <span aria-hidden="true">→</span></Link></li>
        <li><Link href="/pricing">Compare plans and pricing <span aria-hidden="true">→</span></Link></li>
        <li><Link href="/help">Help center <span aria-hidden="true">→</span></Link></li>
      </ul>
    </div>
    <div className="faq">
      {faqList.map((f, i) => (
        <details key={f.q} open={i === 0}>
          <summary><span className="faqNum">{String(i + 1).padStart(2, "0")}</span><span className="faqQ">{f.q}</span><span className="faqToggle" aria-hidden="true"></span></summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  </div>
</div></section>

<div className="wrap">
  <div className="cta">
    <div className="ctaCopy">
      <p className="ctaEyebrow">Ready when you are</p>
      <h2>Your next post could fill your inbox <em className="s">with leads</em></h2>
      <p>Start free. Connect your social accounts in one tap, pick a keyword, and let Poskoo send the link while you get on with your day.</p>
      <form className="glassBar ctaBar" action="/signup" method="get">
        <label className="sr-only" htmlFor="cta-email">Email</label>
        <input id="cta-email" name="email" type="email" placeholder="Enter your email..." autoComplete="email" required />
        <button type="submit">Get started free <ArrowRight size={18} aria-hidden="true" /></button>
      </form>
      <ul className="ctaChecks">
        <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Free plan</li>
        <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>No credit card</li>
        <li><svg width="18" height="18" aria-hidden="true"><use href="#ipOk" /></svg>Official Meta API</li>
      </ul>
      <p className="ctaLogin">Already have an account? <Link href="/login">Log in</Link> · <Link href="/features">See all features</Link> · <Link href="/pricing">View pricing</Link></p>
    </div>
    <CtaPhoto />
  </div>
  <SiteFooter />
</div>
</main>; }
