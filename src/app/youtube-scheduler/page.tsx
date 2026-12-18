import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import s from "@/components/site.module.css";
import { BRAND } from "@/lib/brand";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { faqJsonLd, toolSoftwareJsonLd } from "@/lib/tool-schema";
import { NetworkSchedulerPage } from "@/components/scheduler/NetworkSchedulerPage";
import { networkAvailability, availabilityPhrase } from "@/components/ChannelStatusNote";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const PATH = "/youtube-scheduler";
const title = `YouTube Scheduler: Schedule Videos & Shorts | ${BRAND.name}`;
const description = "Schedule YouTube videos and Shorts with titles, descriptions, tags and privacy settings. Poskoo uploads at your chosen time and shows clear status.";

export const metadata: Metadata = withSocial({
  title: { absolute: title },
  description,
  alternates: { canonical: new URL(PATH, BRAND.canonicalUrl).toString() },
  openGraph: { title, description, url: new URL(PATH, BRAND.canonicalUrl).toString() },
  twitter: { card: "summary_large_image", title, description },
});

const features = [
  {
    no: "01 / Connect",
    title: "Connect your channel with Google sign-in",
    text: "Grant publishing access through Google's official OAuth flow and YouTube Data API. Poskoo never sees or asks for your Google password, and you stay in control of the connection.",
  },
  {
    no: "02 / Video details",
    title: "Add your video, title, description and tags",
    text: "Upload one video per YouTube post, then add its title, description and tags. Poskoo sends these details with your video when the scheduled upload begins.",
  },
  {
    no: "03 / Privacy and Shorts",
    title: "Choose who can watch and mark Shorts",
    text: "Set each upload to public, unlisted or private. Turn on the Short option to add the #Short marker to your description when it is not already there.",
  },
  {
    no: "04 / Publishing",
    title: "Get a clear status and automatic retries",
    text: "Poskoo uses resumable uploads and retries with a fresh upload session when needed. Your queue shows whether the YouTube upload published or failed.",
  },
];

const steps = [
  {
    n: "1",
    title: "Connect your channel with Google sign-in",
    text: "Approve Poskoo on Google's official sign-in screen. The connection uses the YouTube Data API, and Poskoo never sees your password.",
  },
  {
    n: "2",
    title: "Add the video and its details",
    text: "Upload your video, then write the title and description and add any tags you want to include with the upload.",
  },
  {
    n: "3",
    title: "Choose privacy and Short settings",
    text: "Pick public, unlisted or private visibility. If the video is a Short, turn on the Short option before scheduling it.",
  },
  {
    n: "4",
    title: "Pick a time and let Poskoo upload",
    text: "Choose the date and time. Poskoo uploads the video when it is due, retries when needed, and shows a clear published or failed status.",
  },
];

const faqs = [
  {
    q: "Can you schedule YouTube videos with Poskoo?",
    a: "Yes. Connect your channel with Google sign-in, add a video with its title, description and tags, choose privacy and pick a time. Poskoo uploads it through the official YouTube Data API and shows the result in your queue.",
  },
  {
    q: "Can you schedule YouTube Shorts?",
    a: "Yes. Choose the Short option while composing your YouTube post. Poskoo adds the #Short marker to the description if it is not already present, then uploads the video with your chosen details, privacy setting and publishing time.",
  },
  {
    q: "Is it safe to connect my YouTube channel?",
    a: "Yes. You connect through Google's official OAuth sign-in and approve access for the YouTube Data API. Poskoo never sees or asks for your Google password, and you can revoke the connection from your Google account.",
  },
  {
    q: "Can I schedule unlisted or private videos?",
    a: "Yes. Every scheduled YouTube upload can be public, unlisted or private. Choose the visibility you need before picking the publishing time.",
  },
  {
    q: "Can I post the same video to TikTok and Instagram Reels too?",
    a: "Yes. Select YouTube, TikTok and Instagram in the same composer and tailor the details for each channel before scheduling. TikTok video and Instagram Reels scheduling are both available in Poskoo.",
  },
  {
    q: "What happens if a YouTube upload fails?",
    a: "Poskoo retries the upload with a fresh resumable session when needed. If it still cannot publish, the queue shows a failed status and a clear reason so you can fix the issue and try again.",
  },
];

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} YouTube scheduler`,
    description,
    url: `${BRAND.canonicalUrl}${PATH}`,
  }),
  featureList: [
    "YouTube channel connection with Google OAuth",
    "Video titles, descriptions and tags",
    "Public, unlisted and private privacy settings",
    "YouTube Shorts option",
    "Scheduled resumable video uploads",
    "Published or failed status with retries",
  ],
  // Paid offers only once Pro/Agency checkout is live, matching /pricing.
  offers: softwareOffers(planReadiness()),
};

export default function YouTubeSchedulerPage() {
  const tiktok = networkAvailability("tiktok");
  const tiktokLive = tiktok === "live";

  const pageFaqs = faqs.map((faq) => {
    if (faq.q === "Can I post the same video to TikTok and Instagram Reels too?" && !tiktokLive) {
      return {
        ...faq,
        a: `Instagram Reels, yes: select YouTube and Instagram in the same composer and tailor each version before scheduling. TikTok publishing is ${availabilityPhrase(tiktok, "TikTok")}, so post the TikTok version from the TikTok app for now.`,
      };
    }
    return faq;
  });

  return (
    <NetworkSchedulerPage
      network="youtube"
      breadcrumbs={[{ name: "YouTube scheduler", path: PATH }]}
      jsonLd={[appJsonLd, faqJsonLd(pageFaqs)]}
      hero={{
        pill: "Official YouTube Data API · No password needed",
        eyebrow: "YouTube scheduler",
        title: <>Schedule YouTube videos and <em className="s mark">Shorts</em></>,
        lede: (
          <p className="lede">
            Poskoo schedules YouTube videos and Shorts through Google&apos;s official YouTube Data API. Connect your channel,
            add your video and details, choose a time, and Poskoo uploads it with a clear success or failure status. The Free
            plan is $0 with no credit card and includes 2 social accounts and 10 scheduled posts a month.
          </p>
        ),
        actions: (
          <>
            <Link className="btn btn-dark" href="/signup">Start scheduling YouTube videos <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-line" href="/signup">Create your free account</Link>
          </>
        ),
        fine: <>Free plan included. No credit card needed. <Link className={s.vlink} href="/pricing">Compare scheduler plans</Link>.</>,
      }}
      features={{
        eyebrow: "YouTube scheduling features",
        title: <>What you can <em className="s">schedule on YouTube.</em></>,
        items: features,
        links: [
          <>Get title ideas with the <Link className={s.vlink} href="/tools/youtube-title-generator">free YouTube title generator</Link>, check the title, description and combined tag limits with the <Link className={s.vlink} href="/tools/youtube-title-counter">free YouTube title and description counter</Link>, then build tags with the <Link className={s.vlink} href="/tools/youtube-tag-generator">free YouTube tag generator</Link>, add hashtags with the <Link className={s.vlink} href="/tools/youtube-hashtag-generator">YouTube hashtag generator</Link>, then write the description with the <Link className={s.vlink} href="/tools/youtube-description-generator">free YouTube description generator</Link>.</>,
          <>Not sure when to publish? Find the{" "}<Link className={s.vlink} href="/tools/best-time-to-post-on-youtube">best time to post on YouTube</Link>.</>,
          <>Starting a channel? Get @handle ideas with our{" "}<Link className={s.vlink} href="/tools/youtube-handle-generator">free YouTube handle generator</Link>.</>,
          <>Check your cover image with the <Link className={s.vlink} href="/tools/youtube-thumbnail-size-checker">YouTube thumbnail size checker</Link> and your channel banner with the <Link className={s.vlink} href="/tools/youtube-banner-size-checker">YouTube banner size checker</Link>.</>,
          <>Posting a Short? Check the file first with our free <Link className={s.vlink} href="/tools/youtube-shorts-size-checker">YouTube Shorts size checker</Link> so it fills the 9:16 screen, then keep text clear of the interface with the <Link className={s.vlink} href="/tools/youtube-shorts-safe-zone-checker">YouTube Shorts safe zone checker</Link>.</>,
          <>Refreshing your channel? Check your channel photo with the <Link className={s.vlink} href="/tools/youtube-profile-picture-size-checker">YouTube profile picture size checker</Link> and your banner with the <Link className={s.vlink} href="/tools/youtube-banner-size-checker">YouTube banner size checker</Link>.</>,
          <>Track how each upload performs with the <Link className={s.vlink} href="/tools/youtube-engagement-rate-calculator">free YouTube engagement rate calculator</Link>.</>,
          <>Browse all <Link className={s.vlink} href="/tools/youtube-tools">free YouTube tools</Link>.</>,
        ],
      }}
      steps={{
        eyebrow: "How YouTube scheduling works",
        title: <>Schedule your first <em className="s mark">YouTube video.</em></>,
        items: steps,
        after: <>Want the full walkthrough? Read{" "}<Link className={s.vlink} href="/help/schedule-youtube-videos">how to schedule YouTube videos and Shorts</Link>.</>,
      }}
      rows={[
        {
          eyebrow: "Official Google sign-in, never your password",
          title: <>How do I connect my <em className="s">YouTube channel safely?</em></>,
          body: (
            <>
              <p>
                Connect your channel through Google&apos;s official OAuth sign-in and approve publishing access for the
                YouTube Data API. You sign in with Google, so Poskoo never sees or asks for your Google password.
              </p>
              <p>
                You stay in control of the connection and can revoke Poskoo&apos;s access from your Google account at any time.
              </p>
              <p>
                New to Poskoo? Follow the <Link className={s.vlink} href="/help/getting-started">step-by-step getting started guide</Link> to
                set up your workspace and schedule your first post.
              </p>
            </>
          ),
        },
        {
          eyebrow: "One content calendar",
          title: <>Plan YouTube next to <em className="s">your other channels.</em></>,
          body: (
            <p>
              Select YouTube and your other channels in the same composer, tailor the details for each one, and review the
              week or month without switching between separate planning tools. Scheduled posts stay in one queue where
              you can edit, reschedule or delete them before they go live.
            </p>
          ),
          items: [
            { no: "01 / Shorts", title: "Schedule videos and Shorts together", text: <p>Plan standard YouTube uploads and Shorts on the same calendar. Turn on the Short option for each Short you want to publish. Before you upload, check the file with the <Link className={s.vlink} href="/tools/youtube-shorts-size-checker">YouTube Shorts size checker</Link>.</p> },
            { no: "02 / Privacy", title: "Control every upload's visibility", text: <p>Choose public for a launch, unlisted for anyone with the link, or private for a restricted audience before you schedule.</p> },
            {
              no: "03 / More channels",
              title: "Reuse your video across social channels",
              text: (
                <p>
                  {tiktokLive ? (
                    <>Schedule the same idea with the <Link className={s.vlink} href="/tiktok-scheduler">TikTok video scheduler</Link> and <Link className={s.vlink} href="/instagram-scheduler">Instagram Reels scheduler</Link>, with details tailored to each channel.</>
                  ) : (
                    <>Schedule the same idea with the <Link className={s.vlink} href="/instagram-scheduler">Instagram Reels scheduler</Link>, with details tailored to each channel. <Link className={s.vlink} href="/tiktok-scheduler">TikTok publishing</Link> is {availabilityPhrase(tiktok, "TikTok")}.</>
                  )}
                </p>
              ),
            },
          ],
        },
      ]}
      tall={["Video titles, descriptions and tags", "Public, unlisted and private privacy settings", "YouTube Shorts option"]}
      faq={{
        eyebrow: "YouTube scheduler FAQs",
        title: "Shorts, privacy and publishing",
        items: pageFaqs,
        links: [<>New to it? Read{" "}<Link className={s.vlink} href="/help/schedule-youtube-videos">how to schedule YouTube videos and Shorts</Link>.</>],
      }}
      cta={{
        title: <>Put your next YouTube video <em className="s">on the calendar.</em></>,
        text: "Start free, connect with Google sign-in, and schedule videos and Shorts beside your other channels.",
        actions: <Link className="btn" href="/signup">Start scheduling YouTube videos free <span aria-hidden="true">→</span></Link>,
        alt: "Two friends high-five next to a board of new leads",
      }}
    />
  );
}
