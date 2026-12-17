// OWNER-APPROVED HOMEPAGE DESIGN (restored 2026-11-18 from 60cad71). Do NOT change layout, sections, hero, demo or styles. SEO bots: text/meta only, never design.
// OWNER-APPROVED 2026-11-24: TryPost-style hero with Poskoo illustrations — do not change without Raman.
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { HOME_CANONICAL } from "@/lib/canonical";
import { isPathIndexable } from "@/lib/indexability";
import { PLATFORMS_ANSWER, getPlatformCopy, listText } from "@/lib/platform-support";
import { HOME_DESCRIPTION_WITH_AI, PAGE_DESCRIPTIONS } from "@/lib/public-pages";
import { cancelAnswer, plansFor, plansNote } from "@/lib/plans";
import { isFeatureReadyNow, planReadinessNow } from "@/lib/featureReadinessNow";
import { PlanCards } from "@/components/PlanCta";
import { instrumentSans, instrumentSerif } from "@/lib/fonts";
import styles from "./landing.module.css";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { LandingDemo } from "./LandingDemo";
import { GoogleButton } from "@/components/GoogleButton";
import { AnimArt, ANIM_LABELS } from "@/components/AnimArt";
import { ArrowRight, AtSign, Facebook, Instagram, Youtube, Send, MessageCircle, Check, Zap } from "lucide-react";
import { BlueskyIcon, LinkedInIcon, MastodonIcon, PinterestIcon, TikTokIcon, XIcon } from "@/components/brandIcons";
import { BrandLogo, hasBrandLogo } from "@/components/BrandLogo";
import { homePageJsonLd } from "./homeJsonLd";
import { HomeSchema } from "@/components/HomeSchema";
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
const WORKS_COLOR: Record<string, string> = { instagram: "#E1306C", facebook: "#1877F2", threads: "var(--ink)", youtube: "#FF0033", linkedin: "#0A66C2", linkedin_pages: "#0A66C2", tiktok: "var(--ink)", pinterest: "#E60023", x: "var(--ink)", gbp: "#4285F4", bluesky: "#1185FE", mastodon: "#6364FF", tumblr: "#001935", farcaster: "#855dcd", plurk: "#ff574d" };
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
const faqs = [{"q": "What is Poskoo?", "a": "Poskoo is a web app that schedules and auto-publishes your social media posts, and automatically sends an Instagram DM with your link to everyone who comments a keyword. It also captures emails in the DM, gives you a link-in-bio page and shows which posts bring in clicks and leads. It uses each platform's official API, and the Free plan costs $0."}, {"q": "Is it safe for my Instagram account?", "a": "Yes. Poskoo uses Meta's official Instagram API. You log in on Instagram's own screen, we never see your password, and you can disconnect any time."}, {"q": "Which platforms are supported?", "a": PLATFORMS_ANSWER}, {"q": "Do I need a business account?", "a": "For auto-DMs and insights your Instagram needs to be a professional account (Business or Creator). Switching is free in the Instagram app."}, {"q": "Can I cancel any time?", "a": "Yes. Pro and Agency are month to month (or yearly) with no contract. Cancel from Settings > Plan & billing and you keep your plan until the end of the period you paid for."}, {"q": "Is Poskoo free?", "a": "Yes. The Free plan costs $0 and includes 2 social accounts, 10 scheduled posts a month and 500 auto-DMs a month. No card is needed to sign up."}, {"q": "How does comment-to-DM work?", "a": "You pick a post and a keyword. When someone comments that keyword, Poskoo sends them a private Instagram DM with your link, and can ask for their email first so you collect a lead."}, {"q": "Can I schedule Reels and carousels?", "a": "Yes. Paste a public .mp4 link to schedule a Reel, or 2 to 10 image links to schedule a carousel. Poskoo publishes it at the time you pick and shows clear success or failure status."}];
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
const faqList = faqs.map((f) => (f.q === "Can I cancel any time?" ? { ...f, a: cancelAnswer(r) } : f));
const jsonLd = homePageJsonLd(faqList, r, title);
return <main className={`${styles.landing} ${instrumentSans.variable} ${instrumentSerif.variable}`}>
<HomeSchema data={jsonLd} />
<svg width="0" height="0" style={{"position": "absolute"}} aria-hidden="true"><defs>
  <symbol id="ok" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--green)"/><path d="M5 9.3l2.6 2.5L13 6.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></symbol>
  <symbol id="no" viewBox="0 0 18 18"><circle cx="9" cy="9" r="9" fill="var(--red)"/><path d="M6 6l6 6M12 6l-6 6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"/></symbol>
</defs></svg>

{/* OWNER-APPROVED 2026-11-24, updated 2026-12-17 at Raman's request (split layout: copy, signup and one row of
    network logos on the left, one illustrated scene with two UI cards on the right) — do not change without Raman.
    Lavender panel, floating network tiles, centred copy + signup, our doodle characters on the ground,
    then a framed screenshot of the Poskoo dashboard overlapping the panel's bottom edge. */}
<div className="tpHero">
  <div className="tpSky" aria-hidden="true">
    <Image className="tpCloud tpCloudL" src="/landing/hero-cloud-left.webp" width={188} height={102} sizes="130px" alt="" />
    <Image className="tpCloud tpCloudR" src="/landing/hero-cloud-right.webp" width={182} height={94} sizes="124px" alt="" />
  </div>
  <div className="wrap">
    <SiteHeader onHome />
    {/* 2026-12-17: split layout (owner picked concept A): copy and signup on the left, one big scene on the right. */}
    <div className="tpSplit">
    <header className="hero heroCenter tpCopy" id="top">
      <Link className="pill glass heroPill" href="#channels"><span>NEW</span><b>Now publishing to {platforms.liveCountText}</b> <i aria-hidden="true">→</i></Link>
      <h1><span className="h1Line">Schedule posts.</span> <span className="h1Line">Auto&#8209;DM every comment.</span> <em className="s mark">Grow on Poskoo.</em></h1>
      <p className="lede">Plan every post on one calendar. Anyone who comments your keyword gets your link by DM, usually within a minute.</p>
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
      {/* One tidy row of network logos (2026-12-17, owner picked the "product first" hero): they used to float around the headline. */}
      <ul className="tpLogos" aria-label="Networks Poskoo publishes to">
        {HERO_TILES.map(({ id, Icon, color }) => (
          <li key={id} style={{ color }}>{hasBrandLogo(id) ? <BrandLogo id={id} size={20} /> : <Icon width={19} height={19} strokeWidth={2} />}</li>
        ))}
      </ul>
    </header>
    <div className="tpScene" aria-hidden="true">
      <Image className="tpSceneArt" src="/landing/hero-scene.webp" width={1402} height={1090} priority sizes="(max-width: 999px) 1px, 600px" alt="" />
      <div className="tpCard tpCardPost">
        <span className="tpCardThumb" />
        <span className="tpCardOk"><Check width={12} height={12} strokeWidth={3} /></span>
        <b>Scheduled</b><span className="tpCardDim">· Tue 9:00 AM</span>
      </div>
      <div className="tpCard tpCardDm">
        <p className="tpCardRow"><span className="tpCardAva">M</span><span className="tpCardKw">GUIDE</span></p>
        <p className="tpCardAuto"><Zap width={14} height={14} /> Auto-DM</p>
        <p className="tpCardBubble">Here&apos;s your guide!<br /><u>poskoo.com/guide</u></p>
      </div>
    </div>
    </div>
  </div>
  <div className="tpGround" aria-hidden="true">
    <Image className="tpArtL" src="/landing/hero-art-left.webp" width={725} height={381} sizes="(max-width: 860px) 44vw, 25vw" alt="" />
    <Image className="tpArtPlane" src="/landing/hero-art-plane.webp" width={520} height={312} sizes="190px" alt="" />
    <Image className="tpArtR" src="/landing/hero-art-right.webp" width={615} height={344} sizes="(max-width: 860px) 38vw, 22vw" alt="" />
  </div>
</div>
<div className="wrap tpShotWrap">
  {/* Story cards that float over the dashboard (CSS only, staggered): AI plans the week, a comment
      becomes a DM, the post goes out everywhere, reach goes up. */}
  <div className="tpStage">
  <div className="tpFloat tpFloatAi" aria-hidden="true">
    <div className="tpFloatHead"><span className="tpDot tpDotAi"><AtSign width={12} height={12} /></span>Your AI assistant<em>MCP</em></div>
    <p className="tpAsk">Plan next week for the studio: 3 reels and 2 carousels.</p>
    <p className="tpTyping"><i></i><i></i><i></i></p>
    <p className="tpOk"><b>✓</b> 12 posts scheduled on 5 channels</p>
  </div>
  <div className="tpFloat tpFloatDm" aria-hidden="true">
    <div className="tpFloatHead"><span className="tpDot tpDotIg"><Instagram width={12} height={12} /></span>@maya.k commented <q>GUIDE</q></div>
    <p className="tpDm"><span className="tpLive"></span>Auto-DM sent with your link · 4s</p>
  </div>
  <div className="tpFloat tpFloatPub" aria-hidden="true">
    <div className="tpFloatHead"><span className="tpDot tpDotOk">✓</span>Published everywhere</div>
    <div className="tpNets">
      <span style={{ color: "#E1306C" }}><Instagram width={14} height={14} /></span>
      <span><TikTokIcon width={14} height={14} /></span>
      <span style={{ color: "#0A66C2" }}><LinkedInIcon width={14} height={14} /></span>
      <span style={{ color: "#1877F2" }}><Facebook width={14} height={14} /></span>
      <span style={{ color: "#FF0033" }}><Youtube width={14} height={14} /></span>
    </div>
  </div>
  <div className="tpFloat tpFloatStat" aria-hidden="true">
    <div className="tpFloatHead">Reach this week</div>
    <div className="tpStatRow"><b>+38%</b>
      <svg viewBox="0 0 90 30" width="90" height="30"><path className="tpSpark" d="M2 26 L18 22 L32 24 L46 15 L60 17 L74 8 L88 4" fill="none" stroke="#ff6a3d" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
  </div>
  <figure className="tpShot">
    <div className="tpBar" aria-hidden="true"><i></i><i></i><i></i><span>poskoo.com/app/publish</span></div>
    <div className="tpShotImg">
    <Image src="/landing/hero-dashboard-week.webp" width={2080} height={1387} sizes="(max-width: 1120px) 94vw, 1040px" unoptimized priority alt="The Poskoo Publish calendar: a week of scheduled Instagram, TikTok, LinkedIn, Facebook, Pinterest, YouTube, X and Threads posts with photo previews, and an Auto-DM switched on for one post." />
    </div>
  </figure>
  </div>
</div>
<div className="wrap">
  <div className="works"><span>Works with</span>{worksWith.map((e) => <b key={e.id}>{hasBrandLogo(e.id) ? <BrandLogo id={e.id} size={18} /> : <i style={{ background: WORKS_COLOR[e.id] ?? "var(--ink)" }}></i>}{e.label}</b>)}{moreLive > 0 && <span>+ {moreLive} more</span>}<span>· Official APIs only</span></div>
</div>

<section className="howSection">
  <div className="wrap">
    <div className="head"><p className="eyebrow">Three steps</p><h2>How Poskoo works in 3 steps</h2></div>
    <div className="howGrid">
      <article className="howStep">
        <div className="howArt"><Image src="/landing/step-connect.webp" width={640} height={627} sizes="(max-width: 600px) 80vw, (max-width: 960px) 460px, 340px" loading="lazy" alt="Illustration of connecting a social account on a phone, linking Instagram, Facebook and Threads" /></div>
        <span className="howNo">Step 1</span>
        <h3>Connect your social media</h3>
        <p>Link Instagram, Facebook and Threads with each app&apos;s own official login. We never see your passwords.</p>
      </article>
      <article className="howStep">
        <div className="howArt"><Image src="/landing/step-schedule.webp" width={640} height={597} sizes="(max-width: 600px) 80vw, (max-width: 960px) 460px, 340px" loading="lazy" alt="Illustration of placing photo posts on a wall calendar beside an alarm clock" /></div>
        <span className="howNo">Step 2</span>
        <h3>Plan and schedule posts</h3>
        <p>Schedule Reels, carousels and single posts for the time you pick, in your time zone.</p>
      </article>
      <article className="howStep">
        <div className="howArt"><Image src="/landing/step-dm.webp" width={640} height={568} sizes="(max-width: 600px) 80vw, (max-width: 960px) 460px, 340px" loading="lazy" alt="Illustration of catching an envelope flying from a phone, showing an automatic DM after a keyword comment" /></div>
        <span className="howNo">Step 3</span>
        <h3>Auto-DM every keyword comment</h3>
        <p>When someone comments your keyword, Poskoo sends them your link by DM.</p>
      </article>
    </div>
  </div>
</section>

<section id="how"><div className="wrap">
  <div className="head"><p className="eyebrow">Three jobs, one app</p><h2>Everything between <em className="s">posting</em> and <em className="s">getting paid</em></h2></div>
  <div className="cards">
    <article className="pcard"><AnimArt name="card-schedule" label="A creator pins post cards onto a weekly calendar next to a smiling alarm clock" /><span className="no">01 / Schedule</span><h3>Plan a month in one sitting.</h3><p>Drag posts onto the calendar and they go live at the time you choose.</p><Link className="go" href="/instagram-scheduler">See the calendar <span aria-hidden="true">→</span></Link></article>
    <article className="pcard"><AnimArt name="card-dm" label="A relaxed creator on a beanbag while DMs fly out of his phone to followers" /><span className="no">02 / Auto-DM</span><h3>Every comment gets your link.</h3><p>Pick a word like LINK or PRICE. Anyone who comments it gets a DM, usually within a minute, day or night.</p><Link className="go" href="/instagram-auto-dm">Watch it work <span aria-hidden="true">→</span></Link></article>
    <article className="pcard"><AnimArt name="card-leads" label="Two friends high-five next to a board of contacts with check marks and a rising chart" /><span className="no">03 / Grow</span><h3>Turn followers into leads.</h3><p>Collect emails right in the DM, then see which posts bring them in.</p><Link className="go" href="/instagram-auto-dm/templates">Start collecting <span aria-hidden="true">→</span></Link></article>
  </div>
</div></section>

<section style={{"paddingTop": "20px"}}><div className="wrap">
  <div className="split">
    <div className="art"><AnimArt name="problem" label="A tired creator at night buried under phones and chat-bubble notifications" /></div>
    <div className="copy">
      <p className="eyebrow">Sound familiar?</p>
      <h2>Replying by hand doesn&apos;t scale</h2>
      <p>Every good post brings the same flood of &quot;where can I get this?&quot; messages. Answering them one by one eats your evenings and loses you sales.</p>
      <div className="pains">
        <div className="pain"><b>Same link, all day</b><span>You paste one link into DMs dozens of times.</span></div>
        <div className="pain"><b>Slow replies</b><span>By the time you answer, they&apos;ve scrolled on.</span></div>
        <div className="pain"><b>Lost leads</b><span>No emails saved, no idea which post worked.</span></div>
      </div>
    </div>
  </div>
  <div className="vs">
    <div><h3>Without Poskoo</h3><ul>
      <li><svg width="18" height="18"><use href="#no"/></svg>Hours a day on copy-paste replies</li>
      <li><svg width="18" height="18"><use href="#no"/></svg>Messages missed while you sleep or film</li>
      <li><svg width="18" height="18"><use href="#no"/></svg>Posting by hand on every app, one by one</li>
      <li><svg width="18" height="18"><use href="#no"/></svg>No email list from your comments</li>
      <li><svg width="18" height="18"><use href="#no"/></svg>Paying for four or five separate tools</li></ul></div>
    <div className="with"><h3>With Poskoo</h3><ul>
      <li><svg width="18" height="18"><use href="#ok"/></svg>Every keyword comment gets a DM, usually within a minute</li>
      <li><svg width="18" height="18"><use href="#ok"/></svg>Works 24/7 on posts, Reels and carousels</li>
      <li><svg width="18" height="18"><use href="#ok"/></svg>Schedule a month of Instagram posts in one sitting</li>
      <li><svg width="18" height="18"><use href="#ok"/></svg>Emails saved as leads</li>
      <li><svg width="18" height="18"><use href="#ok"/></svg>One plan for scheduling, DMs, links and analytics</li></ul></div>
  </div>
</div></section>

<section id="demo" style={{"paddingTop": "20px"}}><div className="wrap">
  <LandingDemo />
</div></section>

<section id="channels" style={{"paddingTop": "20px"}}><div className="wrap">
  <div className="split rev">
    <div className="copy">
      <p className="eyebrow">Multi-channel scheduling</p>
      <h2>Write once. <em className="s">Post everywhere</em></h2>
      <p>Schedule posts to {platforms.liveText} from one calendar, each with its own caption.</p>
      <ul className="channels">
        {isLive("instagram") && <li><span className="chIcon" style={{ background: "#E1306C" }}><Instagram size={20} aria-hidden="true" /></span><span className="chText"><b>Instagram</b><span>Feed posts, carousels, Reels and Stories</span></span><span className="chLive">Live</span></li>}
        {isLive("facebook") && <li><span className="chIcon" style={{ background: "#1877F2" }}><Facebook size={20} aria-hidden="true" /></span><span className="chText"><b>Facebook</b><span>Posts to your Facebook Pages</span></span><span className="chLive">Live</span></li>}
        {isLive("threads") && <li><span className="chIcon" style={{ background: "var(--ink)" }}><AtSign size={20} aria-hidden="true" /></span><span className="chText"><b>Threads</b><span>Posts to your Threads profile</span></span><span className="chLive">Live</span></li>}
        {isLive("youtube") && <li><span className="chIcon" style={{ background: "#FF0000" }}><Youtube size={20} aria-hidden="true" /></span><span className="chText"><b>YouTube</b><span>Videos and Shorts to your channel</span></span><span className="chLive">Live</span></li>}
      </ul>
      {platforms.live.chat.length > 0 && <p>Chat: {listText(platforms.live.chat)}.</p>}
      {platforms.live.blogs.length > 0 && <p>Blogs, newsletters and self-hosted: {listText(platforms.live.blogs)}.</p>}
      {platforms.awaiting.length + platforms.soon.length > 0 && <p>Coming soon: {listText([...platforms.awaiting, ...platforms.soon])}.</p>}
      <p className="chLinks"><Link className="go" href="/threads-scheduler">See the Threads scheduler <span aria-hidden="true">→</span></Link><Link className="go" href="/linkedin-scheduler">Schedule LinkedIn posts <span aria-hidden="true">→</span></Link><Link className="go" href="/social-media-scheduler-comparison">Compare social media schedulers <span aria-hidden="true">→</span></Link></p>
    </div>
    <div className="art"><AnimArt name="multichannel" label="A creator at a laptop sends one post that splits to several phones and screens" /></div>
  </div>
</div></section>

<section id="features" style={{"paddingTop": "20px"}}><div className="wrap">
  <div className="head"><p className="eyebrow">What you get</p><h2>One app for the whole <em className="s">post-to-lead</em> loop</h2></div>
  <div className="bento">
    <article className="bentoCard">
      <div className="bentoArt"><AnimArt name="feat-calendar" label={ANIM_LABELS["feat-calendar"]} /></div>
      <h3>Calendar</h3>
      <p>Plan a week of Instagram, Facebook and Threads posts on one calendar.</p>
    </article>
    <article className="bentoCard">
      <div className="bentoArt"><AnimArt name="feat-dm" label={ANIM_LABELS["feat-dm"]} /></div>
      <h3>Comment to DM</h3>
      <p>When someone comments your keyword, Poskoo sends them your link by Instagram DM.</p>
    </article>
    <article className="bentoCard">
      <div className="bentoArt"><AnimArt name="feat-ai" label={ANIM_LABELS["feat-ai"]} /></div>
      <h3>AI captions</h3>
      <p>{r.ai ? "Draft captions in your brand voice with AI, then edit and schedule." : "AI caption drafts in your brand voice are coming soon. Until then, write captions yourself and schedule them."}</p>
    </article>
    <article className="bentoCard">
      <div className="bentoArt"><AnimArt name="feat-leads" label={ANIM_LABELS["feat-leads"]} /></div>
      <h3>Lead capture</h3>
      <p>Ask for an email in the DM and save every new lead in one place.</p>
    </article>
    <article className="bentoCard">
      <div className="bentoArt"><AnimArt name="feat-linkbio" label={ANIM_LABELS["feat-linkbio"]} /></div>
      <h3>Link in bio</h3>
      <p>One page for every link in your Instagram bio, with click tracking and four themes.</p>
      <Link className="bentoLink" href="/instagram-link-in-bio">Build your Instagram link-in-bio page <span aria-hidden="true">→</span></Link>
    </article>
    <article className="bentoCard">
      <div className="bentoArt"><AnimArt name="analytics" label={ANIM_LABELS["analytics"]} /></div>
      <h3>Analytics</h3>
      <p>See reach, comments, DMs, link clicks and leads for every post, so you know what works.</p>
    </article>
  </div>
  <p className="chLinks" style={{"marginTop": "28px"}}><Link className="go" href="/features">Explore every Poskoo feature <span aria-hidden="true">→</span></Link><Link className="go" href="/social-media-inbox">See the social media inbox <span aria-hidden="true">→</span></Link><Link className="go" href="/pricing">Compare plans and pricing <span aria-hidden="true">→</span></Link><Link className="go" href="/metricool-alternative">Metricool alternative with Instagram auto-DM <span aria-hidden="true">→</span></Link><Link className="go" href="/tools/youtube-title-counter">YouTube title and description counter <span aria-hidden="true">→</span></Link></p>
</div></section>

<section style={{"paddingTop": "20px"}}><div className="wrap">
  <div className="split subSplit">
    <div className="art"><Image sizes="(max-width: 960px) 100vw, (min-width: 1800px) 43vw, 570px" src="/landing/onesub.webp" width={1400} height={933} loading="lazy" decoding="async" alt="A happy creator in an armchair holds one membership card while app cards and bills fly away" /></div>
    <div className="copy">
      <p className="eyebrow">One subscription</p>
      <h2>Stop paying <em className="s">here and there</em></h2>
      <p>Most <Link href="/social-media-scheduler-for-creators">creators</Link> pay for a stack of apps. Poskoo puts it all in one plan, with one login and one bill.</p>
      <div className="replace">
        <div className="old"><span>Content scheduler</span><span>Comment-to-DM tool</span><span>Link in bio app</span><span>AI caption writer</span><span>Analytics tool</span></div>
        <span className="to" aria-hidden="true">→</span>
        <div className="new"><b>Poskoo</b><small>Everything included, from $0</small></div>
      </div>
    </div>
  </div>
</div></section>

<section id="pricing"><div className="wrap">
  <div className="head"><p className="eyebrow">Pricing</p><h2>Simple plans. <em className="s">Start free</em></h2></div>
  <PlanCards plans={plans} />
  <p className="small" style={{ textAlign: "center", marginTop: "20px" }}>{plansNote(r)}</p>
</div></section>

<section id="faq" style={{"paddingTop": "20px"}}><div className="wrap">
  {/* 2026-11-24 FAQ redesign (owner request): sticky intro + help card on the left, numbered
      accordion on the right. Questions/answers and the FAQPage JSON-LD (faqList) are unchanged. */}
  <div className="faqV2">
    <div className="faqIntro">
      <div className="head"><p className="eyebrow">Questions</p><h2>Good to know</h2></div>
      <p className="faqLede">Scheduling, auto-DMs, plans and safety: the answers people ask for most.</p>
      <div className="faqHelp">
        <span className="faqHelpIcon" aria-hidden="true"><MessageCircle width={20} height={20} /></span>
        <b>Still have a question?</b>
        <span>A real person replies, usually within a day.</span>
        <div className="faqHelpLinks">
          <a href={`mailto:${BRAND.supportEmail}`}>Email us</a>
          <Link href="/guides">Read the guides <ArrowRight width={14} height={14} /></Link>
        </div>
      </div>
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
        <li><svg width="18" height="18" aria-hidden="true"><use href="#ok" /></svg>Free plan</li>
        <li><svg width="18" height="18" aria-hidden="true"><use href="#ok" /></svg>No credit card</li>
        <li><svg width="18" height="18" aria-hidden="true"><use href="#ok" /></svg>Official Meta API</li>
      </ul>
      <p className="ctaLogin">Already have an account? <Link href="/login">Log in</Link> · <Link href="/features">See all features</Link> · <Link href="/pricing">View pricing</Link></p>
    </div>
    <AnimArt name="card-leads" label="Two friends high-five next to a board of new leads" />
  </div>
  <SiteFooter />
</div>
</main>; }
