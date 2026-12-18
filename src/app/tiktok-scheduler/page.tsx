import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { ChannelStatusNote, networkAvailability } from "@/components/ChannelStatusNote";
import s from "@/components/site.module.css";
import { BRAND } from "@/lib/brand";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { faqJsonLd, toolSoftwareJsonLd } from "@/lib/tool-schema";
import { NetworkSchedulerPage } from "@/components/scheduler/NetworkSchedulerPage";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const PATH = "/tiktok-scheduler";
const title = `TikTok Scheduler: Plan and Auto-Post TikTok Videos | ${BRAND.name}`;
const description = `Schedule TikTok videos and photo posts on one calendar and publish them automatically through TikTok's official API. Plan ahead and post on time.`;
const SOON_DESCRIPTION = "Plan TikTok videos and photo posts on one calendar. TikTok publishing is built and awaiting approval; Instagram, Threads and Facebook work today.";

// The description only says publishing works once TikTok is live (src/lib/platform-support.ts).
export async function generateMetadata(): Promise<Metadata> {
  const desc = networkAvailability("tiktok") === "live" ? description : SOON_DESCRIPTION;
  return withSocial({
    title: { absolute: title },
    description: desc,
    alternates: { canonical: new URL(PATH, BRAND.canonicalUrl).toString() },
    openGraph: { title, description: desc, url: PATH },
    twitter: { card: "summary_large_image", title, description: desc },
  });
}

const features = [
  {
    no: "01 / Formats",
    title: "One video or up to 35 photos",
    text: "A TikTok post takes either a single video or a photo carousel of up to 35 photos, not both. Photo posts need the photos uploaded in Poskoo, because TikTok pulls them from our verified media domain.",
  },
  {
    no: "02 / Video limits",
    title: "Videos from 3 seconds to 10 minutes",
    text: "TikTok videos need to be MP4 or MOV, at least 3 seconds and no longer than 10 minutes, with a 1 GB limit per file in Poskoo. Photos can be JPG up to 20 MB each. Vertical 9:16 video looks best.",
  },
  {
    no: "03 / Visibility",
    title: "Choose who can see each post",
    text: "TikTok tells Poskoo which visibility options your account can use, so you pick from Everyone, Friends, Followers or Only me where available. Turn comments, Duet and Stitch on or off, and disclose branded content when it applies.",
  },
  {
    no: "04 / Calendar",
    title: "Plan TikTok beside Instagram and Facebook",
    text: "Select TikTok, Instagram, Threads and Facebook Pages in the same composer, customise the caption per channel, and keep one publishing queue for every account.",
  },
];

const steps = [
  {
    n: "1",
    title: "Connect TikTok with the official login",
    text: "Sign in on TikTok's official screen and allow Poskoo to publish to your account. We never ask for your TikTok password.",
  },
  {
    n: "2",
    title: "Upload your video or photos and caption",
    text: "Add one video or up to 35 photos, write the caption, and choose visibility plus comment, Duet and Stitch settings where your account allows them.",
  },
  {
    n: "3",
    title: "Pick a time and let the queue post",
    text: "Choose the date and time. Poskoo publishes through TikTok's Content Posting API when the post is due and shows a published or failed status you can retry.",
  },
];

const comparison = [
  { task: "Choosing a consistent posting time", manual: "You set a reminder and post by hand", scheduled: "You pick the time once and it is queued" },
  { task: "Planning a week of TikTok posts", manual: "Open the app each day and film from scratch", scheduled: "Plan the week in one calendar session" },
  { task: "Posting while busy or offline", manual: "The post waits until you are free", scheduled: "The worker publishes at the scheduled time" },
  { task: "Changing a planned post", manual: "Remember and re-upload it later", scheduled: "Edit, reschedule or delete it from the queue" },
  { task: "Checking what went live", manual: "Scroll your TikTok profile to check", scheduled: "See published or failed status in the queue" },
  { task: "Recovering from a failed post", manual: "Start again from the app", scheduled: "Fix the cause and retry the failed post" },
];

function faqsFor(isLive: boolean) {
  return [
  {
    q: "Is it safe to connect TikTok to Poskoo?",
    a: "Yes. Poskoo uses TikTok's official Login Kit and Content Posting API. You sign in on TikTok, approve publishing access, and never give Poskoo your TikTok password. You can revoke access from your TikTok account at any time.",
  },
  {
    q: "Can I schedule TikTok photo posts?",
    a: isLive
      ? "Yes, up to 35 photos in one post. The photos must be uploaded in Poskoo rather than linked from another site, because TikTok only pulls photo posts from our verified media domain. A photo post uses the first caption line as its title (up to 90 characters) and the rest as the description (up to 4,000 characters)."
      : "TikTok publishing is built and waiting for TikTok's approval. Once it is switched on, photo posts take up to 35 photos. The photos must be uploaded in Poskoo rather than linked from another site, because TikTok only pulls photo posts from our verified media domain. A photo post uses the first caption line as its title (up to 90 characters) and the rest as the description (up to 4,000 characters).",
  },
  {
    q: "What video length and size does TikTok accept?",
    a: "Video must be MP4 or MOV, at least 3 seconds and no longer than 10 minutes, up to 1 GB per file in Poskoo. Vertical 9:16 video, such as 1080 by 1920, fills the screen best.",
  },
  {
    q: "Can I change the time after scheduling?",
    a: "Yes. Scheduled posts can be edited, moved to a new time or deleted from the queue before they publish.",
  },
  {
    q: "Is there a free plan?",
    a: "Yes. Every account starts on the $0 Free plan with 2 social accounts and 10 scheduled posts per month. No credit card is needed to sign up. Pro and Agency add more accounts, unlimited scheduling and more auto-DMs.",
  },
  ];
}

function appJsonLdFor(desc: string, isLive: boolean) {
  return {
    ...toolSoftwareJsonLd({
      name: `${BRAND.name} TikTok scheduler`,
      description: desc,
      url: `${BRAND.canonicalUrl}${PATH}`,
    }),
    featureList: [
      isLive ? "TikTok video and photo post scheduling" : "TikTok video and photo post planning (publishing awaiting TikTok approval)",
      "Videos from 3 seconds to 10 minutes, up to 1 GB",
      "Photo posts with up to 35 photos",
      "Visibility, comment, Duet and Stitch options",
      "Week and month content calendar",
      "Instagram, Threads and Facebook Page scheduling in the same queue",
    ],
    // Paid offers only once Pro/Agency checkout is live, matching /pricing.
    offers: softwareOffers(planReadiness()),
  };
}

export default function TikTokSchedulerPage() {
  const availability = networkAvailability("tiktok");
  const isLive = availability === "live";
  const stepList = isLive ? steps : steps.map((st) => st.n === "3" ? { ...st, text: "Choose the date and time. Once TikTok approves Poskoo, the post will publish through TikTok's Content Posting API when it is due, with a published or failed status you can retry." } : st);
  const comparisonRows = isLive ? comparison : comparison.map((row) => row.task === "Posting while busy or offline" ? { ...row, scheduled: "Once TikTok approves Poskoo, the worker will publish at the scheduled time" } : row);
  const faqs = faqsFor(isLive);
  const appJsonLd = appJsonLdFor(isLive ? description : SOON_DESCRIPTION, isLive);
  return (
    <NetworkSchedulerPage
      network="tiktok"
      breadcrumbs={[{ name: "TikTok scheduler", path: PATH }]}
      jsonLd={[appJsonLd, faqJsonLd(faqs)]}
      hero={{
        pill: isLive ? "Official TikTok API · No password needed" : "Official TikTok API · Not live yet",
        eyebrow: "TikTok scheduler",
        title: <>Schedule TikTok videos and <em className="s mark">post them automatically</em></>,
        lede: (
          <>
            {isLive ? (
            <p className="lede">
              Yes, you can schedule TikTok posts: connect your account with TikTok&apos;s official login, upload a video,
              write the caption, pick a date and time, and Poskoo posts it for you through TikTok&apos;s API. The Free plan
              is $0 with no credit card, and TikTok sits on the same calendar as Instagram, Threads and Facebook.
            </p>
            ) : (
            <p className="lede">
              TikTok scheduling in Poskoo is built and waiting on TikTok&apos;s platform approval. Once it&apos;s approved you&apos;ll connect your account with TikTok&apos;s official login, upload a video, write the caption, pick a date and time, and Poskoo will post it through TikTok&apos;s API. The Free plan is $0 with no credit card.
            </p>
            )}
            <p className="lede">
              {isLive
                ? "Upload one video or up to 35 photos, write the caption, pick who can see it, and let the queue publish it while you are busy."
                : "Once it is on, you will upload one video or up to 35 photos, write the caption, pick who can see it, and let the queue publish it while you are busy."}
            </p>
          </>
        ),
        actions: (
          <>
            <Link className="btn btn-dark" href="/signup">Start free <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-line" href="/app/calendar">Open the calendar</Link>
          </>
        ),
        fine: "Free plan included. No credit card needed.",
        note: <ChannelStatusNote state={availability} network="TikTok" />,
      }}
      features={{
        eyebrow: "TikTok scheduling features",
        title: <>What you can <em className="s">schedule on TikTok.</em></>,
        items: features,
        links: [
          <>Planning other channels too? See the{" "}<Link className={s.vlink} href="/instagram-scheduler">Instagram scheduler</Link>, the{" "}<Link className={s.vlink} href="/threads-scheduler">Threads scheduler</Link> and the{" "}<Link className={s.vlink} href="/social-media-scheduler-comparison">social media scheduler comparison</Link>.</>,
        ],
      }}
      steps={{
        eyebrow: "How TikTok scheduling works",
        title: <>Schedule your first <em className="s mark">TikTok post.</em></>,
        items: stepList,
      }}
      table={{
        eyebrow: "One calendar for every channel",
        title: <>Plan TikTok next to <em className="s">Instagram, Threads and Facebook.</em></>,
        head: ["Task", "Manual posting", <>Scheduling with {BRAND.name}</>],
        rows: comparisonRows.map((row) => [row.task, row.manual, row.scheduled]),
      }}
      tall={["Videos from 3 seconds to 10 minutes, up to 1 GB", "Photo posts with up to 35 photos", "Visibility, comment, Duet and Stitch options"]}
      faq={{
        eyebrow: "TikTok scheduler FAQs",
        title: "Accounts, formats and publishing",
        items: faqs,
        links: [
          <>New to it? Follow our step-by-step guide:{" "}<Link className={s.vlink} href="/help/schedule-tiktok-posts">how to schedule TikTok videos</Link>.</>,
          <>For the full walkthrough, read the{" "}<Link className={s.vlink} href="/guides/how-to-schedule-tiktok-videos">step-by-step guide to scheduling TikTok videos</Link>.</>,
          <>Writing a caption first? Check the 4,000-character limit and feed preview with our{" "}<Link className={s.vlink} href="/tools/tiktok-caption-counter">TikTok caption character counter</Link>.</>,
          <>Check the file first with our free{" "}<Link className={s.vlink} href="/tools/tiktok-video-size-checker">TikTok video size checker</Link> so it fills the 9:16 screen.</>,
          <>Posting photos or a slideshow? Check each image with the{" "}<Link className={s.vlink} href="/tools/tiktok-photo-size-checker">TikTok photo size checker</Link> first.</>,
          <>Freshen up your avatar with the{" "}<Link className={s.vlink} href="/tools/tiktok-profile-picture-size-checker">TikTok profile picture size checker</Link>.</>,
          <>Need words for your video? Get opening lines with our{" "}<Link className={s.vlink} href="/tools/tiktok-hook-generator">free TikTok hook generator</Link>{" "}or draft six hooks and captions with our{" "}<Link className={s.vlink} href="/tools/tiktok-caption-generator">free TikTok caption generator</Link>.</>,
          <>Need a topic? Get six ideas with our{" "}<Link className={s.vlink} href="/tools/tiktok-video-ideas-generator">TikTok video ideas generator</Link>.</>,
          <>Need hashtags? Build a small set of 3 to 15 niche tags with our{" "}<Link className={s.vlink} href="/tools/tiktok-hashtag-generator">free TikTok hashtag generator</Link>.</>,
          <>Need a new handle? Try our{" "}<Link className={s.vlink} href="/tools/tiktok-username-generator">free TikTok username generator</Link>.</>,
          <>Writing your profile? Use our{" "}<Link className={s.vlink} href="/tools/tiktok-bio-generator">free TikTok bio generator</Link>.</>,
          <>Browse all <Link className={s.vlink} href="/tools/tiktok-tools">free TikTok tools</Link>.</>,
          <>Measure how each video did with the <Link className={s.vlink} href="/tools/tiktok-engagement-rate-calculator">free TikTok engagement rate calculator</Link>.</>,
          <>Keep text clear of the interface with the <Link className={s.vlink} href="/tools/tiktok-safe-zone-checker">TikTok safe zone checker</Link>.</>,
          <>Not sure when to post? Get three starting times for your audience with the{" "}<Link className={s.vlink} href="/tools/best-time-to-post-on-tiktok">best time to post on TikTok</Link>{" "}finder.</>,
        ],
      }}
      cta={{
        title: <>Put your next TikTok post <em className="s">on the calendar.</em></>,
        text: "Start free, connect with TikTok, and manage TikTok, Instagram, Threads and Facebook in one queue.",
        actions: (
          <>
            <Link className="btn" href="/signup">Start scheduling free <span aria-hidden="true">→</span></Link>
            <Link className="btn" href="/pricing">Compare plans</Link>
          </>
        ),
        alt: "Two friends celebrate beside a task board and a rising chart after scheduling their posts",
      }}
    />
  );
}
