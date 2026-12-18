import Image from "next/image";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { withSocial } from "@/lib/page-metadata";
import { BRAND } from "@/lib/brand";
import { publisherRef } from "@/lib/tool-schema";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MockComposer, MockConnect, MockPickTime, MockQueue, MockWeek } from "@/components/home/HomeMocks";
import m from "@/components/home/homeMocks.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { MEDIA, SITE } from "@/components/site/media";
import { Footage, Ok, OkSymbol, SchedCta, SchedFaqSection } from "@/components/scheduler/NetworkSchedulerPage";
import { NetStatus } from "@/components/scheduler/SchedulerMocks";
import c from "@/components/scheduler/scheduler.module.css";

// Readiness / pricing copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const PATH = "/features/social-media-content-calendar";
const title = `Social Media Content Calendar: Week & Month | ${BRAND.name}`;
const description =
  "Plan posts on a social media content calendar with week and month views, a publishing queue, drag-to-reschedule, time zones and clear publish status.";

export const metadata: Metadata = withSocial({
  title: { absolute: title },
  description,
  alternates: { canonical: PATH },
  openGraph: { title, description, url: PATH },
  twitter: { card: "summary_large_image", title, description },
});

const steps = [
  {
    n: "1",
    title: "Connect your accounts",
    text: "Link Instagram, Facebook and Threads with each platform's own official login. Poskoo never asks for your password, and you can disconnect at any time.",
  },
  {
    n: "2",
    title: "Pick a week or month view",
    text: "Switch between a week grid for detailed planning and a month view for the big picture. Both show the same posts, so nothing is hidden when you zoom out.",
  },
  {
    n: "3",
    title: "Compose a post with media",
    text: "Write the caption, add an image, carousel or Reel, choose the account and set the publish time in your own time zone.",
  },
  {
    n: "4",
    title: "Queue it or drag to reschedule",
    text: "Add the post to the queue and Poskoo publishes it at the scheduled time. Drag a card to another day or time to reschedule it without retyping anything.",
  },
  {
    n: "5",
    title: "Watch the publish status",
    text: "Every post shows queued, publishing, published or failed. Failed posts retry automatically within each platform's limits, and you can retry by hand.",
  },
];

const benefits = [
  {
    no: "01 / Week view",
    title: "See the whole week at a glance",
    text: "A seven-day grid with one column per day and a chip for every post. Each chip shows the format, the account and the time, so you can spot gaps and clashes before they happen.",
  },
  {
    no: "02 / Month view",
    title: "Plan a month in one sitting",
    text: "Zoom out to a month calendar to balance campaigns, launches and evergreen posts. Click any day to add a post without leaving the calendar.",
  },
  {
    no: "03 / Queue",
    title: "Let the queue do the publishing",
    text: "Add posts to the queue and Poskoo publishes them at the time you chose. The queue view lists what goes out next, so you always know what is coming.",
  },
  {
    no: "04 / Reschedule",
    title: "Move a post in one drag",
    text: "Drag a post to a new day or time and the schedule updates instantly. Edit the caption, media or account from the same card.",
  },
  {
    no: "05 / Time zones",
    title: "Publish in the right time zone",
    text: "Set your account time zone once and every post is scheduled against it. The calendar shows local times, so a 9am post means 9am where you and your audience plan.",
  },
  {
    no: "06 / Status",
    title: "Know what actually published",
    text: "Each post carries a clear status: queued, publishing, published or failed. If a platform rejects a post, you see the reason and can fix it and retry.",
  },
];

const faqs = [
  {
    q: "What is a social media content calendar?",
    a: "A social media content calendar is a visual plan of what you will post, where and when. In Poskoo it is a week or month calendar where each post shows its format, account, time and publish status, and you can drag posts to reschedule them.",
  },
  {
    q: "Does Poskoo have week and month calendar views?",
    a: "Yes. Switch between a week grid for day-by-day planning and a month view for the big picture. Both views show the same scheduled posts, so nothing changes when you zoom out.",
  },
  {
    q: "Can I reschedule a post by dragging it?",
    a: "Yes. Drag a post card to another day or time and the schedule updates. You can also open the post to change the caption, media, account or exact time.",
  },
  {
    q: "How does the publishing queue work?",
    a: "When you add a post to the queue, Poskoo publishes it at the scheduled time through each platform's official API. The queue view lists what goes out next and shows the status of every post.",
  },
  {
    q: "How are time zones handled?",
    a: "You set your time zone once and the calendar shows every post in that local time. Poskoo converts the scheduled time to the platform's expected time when it publishes, so a 9am post goes out at 9am in your time zone.",
  },
  {
    q: "Can I schedule posts with images, carousels and Reels?",
    a: "Yes. Add a single image, a carousel of 2 to 10 images, or a Reel video to a scheduled post. Poskoo publishes the media with the caption at the time you chose and reports success or failure.",
  },
  {
    q: "What happens if a scheduled post fails?",
    a: "The post is marked failed with the reason from the platform. Poskoo retries automatically within the platform's limits, and you can fix the post and retry it by hand from the calendar.",
  },
  {
    q: "Is the content calendar free to try?",
    a: "Yes. The Free plan includes 2 social accounts and 10 scheduled posts a month, so you can plan a real week before upgrading. No card is needed to sign up.",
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
    "Week and month content calendar views",
    "Publishing queue",
    "Drag-to-reschedule posts",
    "Time zone aware scheduling",
    "Image, carousel and Reel posts",
    "Clear publish status and retries",
  ],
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

// Product mock-ups for this page, drawn with the homepage mock styles (homeMocks.module.css). The words
// inside them are the page's own sample content.
const chipTones: Record<string, string> = { reel: m.redBg, carousel: m.sandBg, image: m.mintBg, story: m.mintBg };

/** A single post chip in the week grid. The label carries the format, account and time. */
function postChip(label: string, tone: keyof typeof chipTones): ReactNode {
  return (
    <span key={label} className={chipTones[tone]} style={{ display: "block", borderRadius: 7, padding: "4px 5px", fontSize: 9.5, lineHeight: 1.3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      {label}
    </span>
  );
}

const weekDays = [
  { day: "Mon", date: "12", chips: [postChip("Reel · @poskoo · 9:00", "reel")] },
  { day: "Tue", date: "13", chips: [postChip("Carousel · @poskoo · 12:30", "carousel")] },
  { day: "Wed", date: "14", chips: [postChip("Image · @poskoo · 8:00", "image")] },
  { day: "Thu", date: "15", chips: [postChip("Story · @poskoo · 18:00", "story")] },
  { day: "Fri", date: "16", chips: [postChip("Reel · @poskoo · 11:00", "reel")] },
  { day: "Sat", date: "17", chips: [] },
  { day: "Sun", date: "18", chips: [postChip("Carousel · @poskoo · 10:00", "carousel")] },
];

const statusRows = [
  { label: "Reel · @poskoo · 9:00", status: "Published", tone: m.mint },
  { label: "Carousel · @poskoo · 12:30", status: "Queued", tone: m.line },
  { label: "Image · @poskoo · 8:00", status: "Publishing", tone: m.sand },
  { label: "Story · @poskoo · 18:00", status: "Failed · retrying", tone: m.red },
];

function MockFrame({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? `${m.mock} ${m.wide}` : m.mock} role="img" aria-label={label}>
      <div className={m.inner}><div className={m.card}>{children}</div></div>
    </div>
  );
}

function WeekMock() {
  return (
    <MockFrame wide label="The content calendar for the week of May 12 with a Reel, carousels, an image and a Story scheduled, in the Asia/Kolkata time zone">
      <div className={m.rowTight}>
        <span className={m.grow}><span className={m.sub}>Content calendar</span><b>Week of May 12</b></span>
        <span className={m.tabs}><i className={m.tabOn}>Week</i><i>Month</i></span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }}>
        {weekDays.map((d) => (
          <div key={d.day} style={{ minWidth: 0 }}>
            <div className={m.calHead}>{d.day}</div>
            <div className={m.calCol} style={{ minHeight: 64 }}>
              <span className={m.sub} style={{ fontSize: 9.5 }}>{d.date}</span>
              {d.chips}
            </div>
          </div>
        ))}
      </div>
      <span className={m.sub}><span aria-hidden="true" style={{ display: "inline-block", width: 7, height: 7, marginRight: 6, borderRadius: "50%", background: "var(--poskoo-green, #22a06b)" }} />Time zone: Asia/Kolkata &middot; 6 posts queued</span>
    </MockFrame>
  );
}

function MonthMock() {
  return (
    <MockFrame label="A month calendar with three days that already have posts scheduled">
      <p className={m.title}>Month view</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {Array.from({ length: 28 }).map((_, i) => (
          <div key={i} style={{ aspectRatio: "1 / 1", borderRadius: 6, background: i === 8 || i === 15 || i === 22 ? "#7b5cff" : "var(--ip-fill, #f6f3ee)", opacity: i === 8 || i === 22 ? 0.5 : 1 }} />
        ))}
      </div>
    </MockFrame>
  );
}

function QueueMock() {
  return (
    <MockFrame label="The publishing queue with four posts: published, queued, publishing and failed with a retry">
      <p className={m.title}>Publishing queue</p>
      {statusRows.map((row) => (
        <div key={row.label} className={m.rowTight}><span className={m.grow}>{row.label}</span><span className={`${m.pill} ${row.tone}`}>{row.status}</span></div>
      ))}
    </MockFrame>
  );
}

function SettingsMock() {
  const rows: [string, string][] = [["Account", "@poskoo"], ["Format", "Reel"], ["Time zone", "Asia/Kolkata"], ["Status", "Queued"]];
  return (
    <MockFrame label="Post settings: account @poskoo, format Reel, time zone Asia/Kolkata, status Queued">
      <p className={m.title}>Post settings</p>
      {rows.map(([k, v]) => (
        <div key={k} className={m.rowTight}><span className={m.sub}>{k}</span>{k === "Status" ? <span className={`${m.pill} ${m.mint}`}>{v}</span> : <b>{v}</b>}</div>
      ))}
    </MockFrame>
  );
}

function RescheduleMock() {
  return (
    <MockFrame label="A Reel moved from Monday 9:00 to Tuesday 9:00 by dragging it on the calendar">
      <p className={m.title}>Reschedule</p>
      <span className={`${m.pill} ${m.sand} ${m.self}`}><span aria-hidden="true">↔</span>Reel moved from Mon 9:00 to Tue 9:00</span>
      {["Mon 9:00", "Tue 9:00", "Wed 8:00"].map((slot, i) => (
        <div key={slot} className={m.rowTight}><span>{slot}</span><span className={i === 1 ? `${m.pill} ${m.mint}` : m.sub}>{i === 1 ? "Reel · @poskoo" : "Carousel · @poskoo"}</span></div>
      ))}
    </MockFrame>
  );
}

const ig = { id: "instagram", name: "Instagram", kind: "Reel" };
const stepArt = [<MockConnect key="1" />, <MockPickTime key="2" />, <MockComposer key="3" />, <MockQueue key="4" />, <NetStatus key="5" net={ig} variant="retry" />];
const benefitPhotos = [SITE.teamAroundLaptop, SITE.planningLaptopAndNotepad, SITE.ordersPackingBoxes, SITE.linkedinPresentingToTeam];

export default function SocialMediaContentCalendarFeaturePage() {
  return (
    <PublicShell
      className={`${s.sched} ${s.pub}`}
      breadcrumbs={[
        { name: "Features", path: "/features" },
        { name: "Social media content calendar", path: PATH },
      ]}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld(appJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld(faqJsonLd) }} />
      <OkSymbol />

      <header className="hero">
        <div className={s.heroText}>
          <span className="pill">Week &amp; month views &middot; drag to reschedule</span>
          <p className="eyebrow">Feature &middot; Content calendar</p>
          <h1>
            Social media content calendar <em className="s mark">for planning and publishing</em>
          </h1>
          <p className="lede">
            A social media content calendar shows what you will post, where and when. {BRAND.name} gives you week
            and month views, a publishing queue, drag-to-reschedule, time-zone aware scheduling and a clear status
            for every post.
          </p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">
              Plan your first week free <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link className="btn btn-line" href="/tools/social-media-content-calendar">
              Try the free calendar template
            </Link>
          </div>
          <p className="small">
            Already planning?{" "}
            <Link href="/app" className={s.vlink}>
              Open your calendar
            </Link>
            .
          </p>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={SITE.teamStickyNoteSession} mock={<WeekMock />} />
        </div>
      </header>

      <section>
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Inside the product</p>
            <h2>One calendar, <em className="s">every post and status</em></h2>
            <p>
              The calendar is the home of your schedule. Each chip shows the format, the account and the time, and
              the queue below shows what publishes next.
            </p>
          </div>
          <div className={c.trio}>
            <article className="ipTile ipTileBig">
              <Footage media={SITE.planningNotebookAndLaptop} />
              <div className="ipTileMock"><MonthMock /></div>
              <div className="ipTileCap"><h3>Month view</h3><p>Click any day to add a post. Purple days already have something scheduled.</p></div>
            </article>
            <article className="ipTile ipTileBig">
              <Footage media={MEDIA.packingOrders} />
              <div className="ipTileMock"><QueueMock /></div>
              <div className="ipTileCap"><h3>Publishing queue</h3></div>
            </article>
            <article className="ipTile ipTileBig">
              <Footage media={MEDIA.planningAtDesk} />
              <div className="ipTileMock"><SettingsMock /></div>
              <div className="ipTileCap"><h3>Post settings</h3></div>
            </article>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="howSection ipPanel ipGrad">
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">The workflow</p>
            <h2>How the calendar <em className="s">runs end to end</em></h2>
            <p>
              From connecting an account to seeing a post go live, the calendar keeps the whole path in one place.
            </p>
          </div>
          <div className={`howGrid ${c.how5}`}>
            {steps.map((st, i) => (
              <article key={st.n} className="howStep">
                <div className="howArt">{stepArt[i]}</div>
                <span className="howHead"><span className="howNum" aria-hidden="true">0{st.n}</span><span className="howNo">Step {st.n}</span></span>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="head">
            <p className="eyebrow">Calendar features</p>
            <h2>What you can do <em className="s">on the calendar</em></h2>
          </div>
          <div className={`ipBento ${c.bento}`} data-n={benefits.length}>
            {benefits.map((b, i) => i < 2 ? (
              <article key={b.title} className="ipTile ipTileBig">
                <Footage media={i === 0 ? SITE.agenciesTeamMeeting : MEDIA.postingFromSofa} />
                {i === 0 ? <div className="ipTileMock"><MockWeek /></div> : null}
                <div className="ipTileCap"><span className={c.capNo}>{b.no}</span><h3>{b.title}</h3><p>{b.text}</p></div>
              </article>
            ) : (
              <article key={b.title} className={`ipTile${["", " ipTileDark", " ipTileMint", " ipTileSoft"][(i - 2) % 4]}`}>
                <div className={`ipTileArt ${c.photoArt}`}>
                  <Image className="ipTileBg" src={`/landing/photos/${benefitPhotos[i - 2].name}.webp`} width={benefitPhotos[i - 2].w} height={benefitPhotos[i - 2].h} sizes="(max-width: 760px) 92vw, 25vw" loading="lazy" alt="" />
                </div>
                <span className={c.no}>{b.no}</span>
                <h3>{b.title}</h3>
                <p>{b.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap split ipRow">
          <MediaBlock media={MEDIA.replyingAtDesk} mock={<RescheduleMock />} />
          <div className={`copy ${c.rowCopy}`}>
            <p className="eyebrow">Time zones &amp; media</p>
            <h2>Schedule once, <em className="s mark">publish in the right place</em></h2>
            <p>
              Set your time zone once and every post is scheduled against it. Add an image, a carousel or a Reel
              to the same calendar, and Poskoo publishes the media with the caption at the time you chose.
            </p>
            <ul className={c.checks}>
              <li><Ok /><span>Week and month views for the same schedule.</span></li>
              <li><Ok /><span>Drag a post to reschedule it in one move.</span></li>
              <li><Ok /><span>Images, carousels and Reels in one queue.</span></li>
              <li><Ok /><span>Queued, publishing, published and failed status.</span></li>
            </ul>
            <div className="ctas">
              <Link className="btn btn-line" href="/signup">
                Start free and plan your week <span aria-hidden="true">&rarr;</span>
              </Link>
            </div>
            <p className="small">
              Need to convert a time first?{" "}
              <Link className={s.vlink} href="/tools/instagram-time-zone-converter">
                use the free Instagram time zone converter
              </Link>
              .
            </p>
          </div>
        </div>
      </section>

      <SchedFaqSection faq={{
        eyebrow: "Questions",
        title: "Social media content calendar FAQs",
        items: faqs,
        links: [
          <>
            Want a head start? Read the{" "}
            <Link className={s.vlink} href="/guides/social-media-content-calendar-guide">
              social media content calendar guide
            </Link>{" "}
            or open the{" "}
            <Link className={s.vlink} href="/instagram-posting-schedule">
              Instagram posting schedule hub
            </Link>
            .
          </>,
        ],
      }} />

      <SchedCta cta={{
        title: <>Plan the week <em className="s">and let it publish</em></>,
        text: "Start free, connect an account and add your first post to the calendar in a few minutes.",
        actions: (
          <>
            <Link className="btn" href="/signup">
              Start free <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link className="btn btn-line" href="/tools/social-media-content-calendar">
              Open the free calendar template
            </Link>
          </>
        ),
        alt: "Two friends high-five next to a board of new leads",
      }} />
    </PublicShell>
  );
}
