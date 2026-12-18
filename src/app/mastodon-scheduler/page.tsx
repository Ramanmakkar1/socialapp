import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import s from "@/components/site.module.css";
import { BRAND } from "@/lib/brand";
import { softwareOffers } from "@/lib/plans";
import { planReadiness } from "@/lib/featureReadiness";
import { faqJsonLd, toolSoftwareJsonLd } from "@/lib/tool-schema";
import { NetworkSchedulerPage } from "@/components/scheduler/NetworkSchedulerPage";

// Readiness / platform copy follows the RUNTIME env (the Docker build has no env): regenerate at most every 10 minutes.
export const revalidate = 600;

const PATH = "/mastodon-scheduler";
const title = `Mastodon Scheduler: Schedule Toots on Any Server | ${BRAND.name}`;
const description = "Schedule Mastodon posts on any server with OAuth. Write up to 500 characters or your server's limit, add images or video, and pick a time with Poskoo.";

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
    title: "Connect any Mastodon server with OAuth",
    text: "Type your server, for example mastodon.social, and approve Poskoo on your server. No app password is needed, and Poskoo never asks for your Mastodon password.",
  },
  {
    no: "02 / Post",
    title: "Write up to 500 characters—or your server's limit",
    text: "Mastodon's default limit is 500 characters, but servers can raise it. Poskoo reads the limit for your connected account and checks your post against it before publishing.",
  },
  {
    no: "03 / Media",
    title: "Add images or an MP4 or MOV video",
    text: "Attach up to 4 images, each up to 16 MB, or one MP4 or MOV video up to 99 MB. Poskoo checks the media limits before your post is scheduled.",
  },
  {
    no: "04 / Status",
    title: "See a published or failed status",
    text: "Every scheduled post shows a published or failed status in the queue. Poskoo publishes your Mastodon posts as public at the date and time you choose.",
  },
];

const steps = [
  {
    n: "1",
    title: "Enter your Mastodon server",
    text: "Type the server where your account lives, for example mastodon.social. Poskoo works with any Mastodon server, so there is no fixed list of instances to choose from.",
  },
  {
    n: "2",
    title: "Approve Poskoo with OAuth",
    text: "Approve Poskoo on your Mastodon server to connect your account. This secure OAuth flow needs no app password, developer app or Mastodon password in Poskoo.",
  },
  {
    n: "3",
    title: "Write, add media and pick a time",
    text: "Write your post, add images or a video, and choose the date and time. Poskoo publishes it publicly and shows a published or failed status.",
  },
];

const faqs = [
  {
    q: "Can I schedule Mastodon posts?",
    a: "Yes. Connect your Mastodon account, write the post, add images or a video and pick a time. Poskoo publishes it publicly for you and shows a published or failed status.",
  },
  {
    q: "Which Mastodon servers work?",
    a: "Poskoo works with any Mastodon server. Type your server name, for example mastodon.social, then approve Poskoo on that server with OAuth. No app password or developer app is needed.",
  },
  {
    q: "What is the character limit?",
    a: "Mastodon's default limit is 500 characters, but your server can raise it. Poskoo reads the character limit for each connected account and uses that limit when you write a post.",
  },
  {
    q: "Can I schedule images and videos?",
    a: "Yes. Add up to 4 images, each up to 16 MB, or one MP4 or MOV video up to 99 MB. Poskoo uploads the media and publishes it with your post at the scheduled time.",
  },
];

const appJsonLd = {
  ...toolSoftwareJsonLd({
    name: `${BRAND.name} Mastodon scheduler`,
    description,
    url: `${BRAND.canonicalUrl}${PATH}`,
  }),
  featureList: [
    "Mastodon OAuth connection on any server",
    "Public posts with a 500-character default limit",
    "Account-specific server character limits",
    "Up to 4 images, each up to 16 MB",
    "One MP4 or MOV video up to 99 MB",
    "Published or failed status for each post",
  ],
  // Paid offers only once Pro/Agency checkout is live, matching /pricing.
  offers: softwareOffers(planReadiness()),
};

export default function MastodonSchedulerPage() {
  return (
    <NetworkSchedulerPage
      network="mastodon"
      breadcrumbs={[{ name: "Mastodon scheduler", path: PATH }]}
      jsonLd={[appJsonLd, faqJsonLd(faqs)]}
      hero={{
        pill: "Official Mastodon OAuth · No app password",
        eyebrow: "Mastodon scheduler",
        title: <>Schedule Mastodon posts <em className="s mark">on any server</em></>,
        lede: (
          <p className="lede">
            Yes, you can schedule Mastodon posts on any server: connect your account, write up to 500 characters (or your server&apos;s limit), add images or a video, pick a time, and Poskoo publishes it for you. The Free plan is $0 with no credit card, and Mastodon shares one calendar with your other channels.
          </p>
        ),
        actions: (
          <>
            <Link className="btn btn-dark" href="/signup">Start scheduling Mastodon posts <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-line" href="/signup">Create your free account</Link>
          </>
        ),
        fine: "Free plan included. No credit card needed.",
      }}
      features={{
        eyebrow: "Mastodon scheduling features",
        title: <>What you can <em className="s">schedule on Mastodon.</em></>,
        items: features,
      }}
      steps={{
        eyebrow: "How Mastodon scheduling works",
        title: <>Schedule your first <em className="s mark">Mastodon post.</em></>,
        items: steps,
      }}
      rows={[
        {
          eyebrow: "OAuth, not an app password",
          title: <>How do I connect my <em className="s">Mastodon server?</em></>,
          body: (
            <>
              <p>
                Type your Mastodon server, for example mastodon.social, and approve Poskoo on your server. Poskoo uses
                OAuth to connect your account, so you do not need to create an app password or a developer app.
              </p>
              <p>
                Your Mastodon password stays with your server. Once you approve the connection, return to Poskoo to write
                your post, add media and choose a publishing time.
              </p>
            </>
          ),
        },
        {
          eyebrow: "One content calendar",
          title: <>Plan Mastodon next to <em className="s">your other channels.</em></>,
          body: (
            <p>
              Select Mastodon and your other channels in the same composer, tailor the copy for each one, and review the
              week or month without switching between separate planning tools. Scheduled posts stay in one queue where
              you can edit, reschedule or delete them before they go live.
            </p>
          ),
          items: [
            { no: "01 / Text", title: "Write to your server's character limit", text: <p>Use Mastodon&apos;s 500-character default or the higher limit set by your server, which Poskoo reads for your connected account. Check your draft with the <Link className={s.vlink} href="/tools/mastodon-character-counter">free Mastodon character counter</Link>.</p> },
            { no: "02 / Media", title: "Schedule images and video", text: <p>Add up to 4 images of 16 MB each, or one MP4 or MOV video up to 99 MB, with your public Mastodon post.</p> },
            { no: "03 / Compare", title: "Choose the right scheduling setup", text: <p>Read the <Link className={s.vlink} href="/social-media-scheduler-comparison">social media scheduler comparison</Link> to review supported channels, publishing and planning features.</p> },
          ],
        },
      ]}
      tall={["Mastodon OAuth connection on any server", "Account-specific server character limits", "Published or failed status for each post"]}
      faq={{
        eyebrow: "Mastodon scheduler FAQs",
        title: "Servers, character limits and media",
        items: faqs,
        links: [<>Need more detail? Read the{" "}<Link className={s.vlink} href="/help/schedule-mastodon-posts">step-by-step guide to scheduling Mastodon posts</Link>.</>],
      }}
      cta={{
        title: <>Put your next Mastodon post <em className="s">on the calendar.</em></>,
        text: "Start free, connect your server with OAuth, and schedule public text, image and video posts beside your other channels.",
        actions: <Link className="btn" href="/signup">Start scheduling Mastodon posts free <span aria-hidden="true">→</span></Link>,
        alt: "Two friends high-five next to a board of new leads",
      }}
    />
  );
}
