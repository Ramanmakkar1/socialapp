import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { networkAvailability, availabilityPhrase } from "@/components/ChannelStatusNote";
import { HelpArticle, HelpChecklist, HelpSection, HelpSteps, HelpTable } from "@/components/help/HelpArticle";
import { MockNetworkPost } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";
import s from "@/components/site.module.css";

export const revalidate = 600;

const title = "Schedule TikTok Videos in Poskoo: Step-by-Step Help";

const liveDescription =
  "Step-by-step help for scheduling TikTok videos in Poskoo: connect TikTok with its login, upload a vertical video, set privacy, pick a time and publish.";

const soonDescription =
  "How to schedule TikTok videos in Poskoo: connect TikTok, upload a vertical video, set privacy and pick a time. Publishing awaits TikTok's approval.";

export function generateMetadata(): Metadata {
  const description = networkAvailability("tiktok") === "live" ? liveDescription : soonDescription;
  return withSocial({
    title: { absolute: title },
    description,
    alternates: { canonical: new URL("/help/schedule-tiktok-posts", BRAND.canonicalUrl).toString() },
  });
}

const steps = [
  {
    name: "Connect your TikTok account",
    text: "Connect TikTok in Settings through TikTok's official Login Kit. You approve access on TikTok's own screen, and you never share your password with Poskoo.",
    body: (
      <>
        Connect TikTok in{" "}
        <Link className={s.vlink} href="/app/settings">
          Settings
        </Link>{" "}
        through TikTok&apos;s official <strong>Login Kit</strong>. You approve access on TikTok&apos;s own screen, and
        you never share your password with {BRAND.name}.
      </>
    ),
  },
  {
    name: "Add a vertical video and caption",
    text: "Upload a vertical MP4 or MOV video from 3 seconds to 10 minutes, up to 1 GB (250 MB on Free), then write your caption.",
    body: (
      <>
        Upload a vertical MP4 or MOV video from 3 seconds to 10 minutes, up to 1 GB (250 MB on the Free plan), then
        write your <Link className={s.vlink} href="/tools/tiktok-caption-generator">caption</Link>. A 9:16 video such as <Link className={s.vlink} href="/tools/tiktok-video-size-checker">1080×1920</Link> looks best in the TikTok feed.
      </>
    ),
  },
  {
    name: "Choose the privacy level",
    text: "Pick who can see the video. Only the options TikTok allows for your account are shown, because TikTok checks them before posting. You can also send the video to your TikTok inbox to finish it in the app.",
    body: (
      <>
        Pick who can see the video. Only the options TikTok allows for your account are shown, because TikTok checks
        them before posting. {BRAND.name} supports both a direct post and an inbox upload, so you can send the video to
        your TikTok inbox and finish it in the app instead. Until TikTok audits the app, TikTok only accepts posts
        from private accounts with the visibility set to <strong>Only me</strong>.
      </>
    ),
  },
  {
    name: "Pick a date, time and time zone",
    text: "Choose the date and time for the video. Times are shown in your browser's time zone, so the post goes out when you expect it to.",
    body: (
      <>
        Choose the <Link className={s.vlink} href="/tools/best-time-to-post-on-tiktok">date and time</Link> for the video. Times are shown in your browser&apos;s time zone, so the post goes out
        when you expect it to.
      </>
    ),
  },
  {
    name: "Check the queue and calendar",
    text: "Your scheduled video appears in the queue and on the calendar. You can edit, reschedule or delete it before it goes out, then see a success or failure status after publishing.",
    body: (
      <>
        Your scheduled video appears in the queue and on the calendar. You can edit, reschedule or delete it before it
        goes out. After publishing you see a <strong>success</strong> or <strong>failure</strong> status, and you can
        retry the same post from the queue if it fails.
      </>
    ),
  },
];

const faqs = [
  {
    q: "Does TikTok allow scheduling from other apps?",
    a: "Yes. TikTok allows approved apps to schedule and publish videos through its official Content Posting API. Poskoo uses that API, so you connect with TikTok's own login and never share your password.",
  },
  {
    q: "What video size and length does TikTok accept?",
    a: "TikTok takes MP4 or MOV videos from 3 seconds to 10 minutes. Poskoo allows up to 1 GB per video on Pro (250 MB on Free). Vertical 9:16 video such as 1080×1920 looks best in the feed.",
  },
  {
    q: "What does sending to the TikTok inbox mean?",
    a: "Instead of publishing directly, Poskoo sends the video to your TikTok inbox. You open TikTok, find the video in your inbox and finish the post in the app, where you can add sounds, effects or extra edits before it goes live.",
  },
  {
    q: "Why did my TikTok post fail?",
    a: "The queue shows the exact error. Common reasons are an expired TikTok connection, a privacy option that TikTok no longer allows for your account, a daily posting limit, or TikTok not having audited the app yet. Fix the issue, reconnect if needed, then retry the same post.",
  },
];

const faqJsonLdFor = (list: typeof faqs) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: list.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
});

const howToJsonLdFor = (state: ReturnType<typeof networkAvailability>) => ({
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: "How to schedule TikTok videos",
  description: state === "live" ? liveDescription : soonDescription,
  image: `${BRAND.canonicalUrl}/landing/hero.webp`,
  totalTime: "PT5M",
  step: steps.map((st, i) => ({
    "@type": "HowToStep",
    position: i + 1,
    name: st.name,
    text: st.text,
    url: `${BRAND.canonicalUrl}/help/schedule-tiktok-posts#step-${i + 1}`,
  })),
});

const related = [
  { href: "/tiktok-scheduler", label: "TikTok scheduler" },
  { href: "/tools/tiktok-safe-zone-checker", label: "9:16 safe zone checker" },
  { href: "/guides/how-to-schedule-tiktok-videos", label: "How to schedule TikTok videos (full guide)" },
];

export default function ScheduleTikTokPostsHelpPage() {
  const state = networkAvailability("tiktok");
  const pageFaqs =
    state === "live"
      ? faqs
      : faqs.map((f) =>
          f.q === "Does TikTok allow scheduling from other apps?"
            ? {
                ...f,
                a: `Yes, TikTok allows approved apps to post through its official Content Posting API. TikTok publishing in Poskoo is ${availabilityPhrase(
                  state,
                  "TikTok"
                )}; once it is switched on you connect with TikTok's own login and never share your password.`,
              }
            : f
        );
  return (
    <HelpArticle
      breadcrumbs={[
        { name: "Help center", path: "/help" },
        { name: "Schedule TikTok Videos", path: "/help/schedule-tiktok-posts" },
      ]}
      jsonLd={[howToJsonLdFor(state), faqJsonLdFor(pageFaqs)]}
      title={<>How to schedule TikTok <em className="s">videos</em></>}
      lede={
        <>
          To schedule a TikTok video, connect TikTok in {BRAND.name} with TikTok&apos;s official login, upload a
          vertical video, write a caption and pick a date and time.{" "}
          {state !== "live" ? (
            <>
              TikTok publishing is {availabilityPhrase(state, "TikTok")}; once it is on, {BRAND.name} publishes it or
              sends it to your TikTok inbox at that moment.
            </>
          ) : (
            <>
              {BRAND.name} then publishes it, or sends it to your TikTok inbox, at that moment.
            </>
          )}{" "}
          Here is exactly how it works, step by step.
        </>
      }
      media={SITE.tiktokCreatorNeonTripod}
      mock={<MockNetworkPost id="tiktok" network="TikTok" kind="Video" />}
      faqs={pageFaqs}
      related={related}
      footnote={
        <>
          New to {BRAND.name}?{" "}
          <Link className={s.vlink} href="/signup">Create a free account</Link>{" "}
          or email{" "}
          <a className={s.vlink} href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>.
        </>
      }
      ctaId="help-tiktok"
    >
      <HelpSection title="What you need">
        <HelpChecklist>
          <li>
            A TikTok account connected to {BRAND.name} through TikTok&apos;s official Login Kit with permission to
            post videos.
          </li>
          <li>
            A vertical MP4 or MOV video from 3 seconds to 10 minutes, up to 1 GB, plus a caption for the post.
          </li>
        </HelpChecklist>
      </HelpSection>

      <HelpSection title="Step by step">
        <HelpSteps steps={steps} />
      </HelpSection>

      <HelpSection title="What you can post to TikTok">
        <HelpTable>
          <table>
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Limit</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Video format</td>
                <td>MP4 or MOV</td>
              </tr>
              <tr>
                <td>Video length</td>
                <td>3 seconds to 10 minutes</td>
              </tr>
              <tr>
                <td>Video size</td>
                <td>up to 1 GB (250 MB on Free)</td>
              </tr>
              <tr>
                <td>Best aspect ratio</td>
                <td>9:16, for example 1080×1920</td>
              </tr>
              <tr>
                <td>Publishing</td>
                <td>direct post or send to TikTok inbox</td>
              </tr>
              <tr>
                <td>Scheduling</td>
                <td>date, time and time zone in one queue</td>
              </tr>
            </tbody>
          </table>
        </HelpTable>
      </HelpSection>
    </HelpArticle>
  );
}
