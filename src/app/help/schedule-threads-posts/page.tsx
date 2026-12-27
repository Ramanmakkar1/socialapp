import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { publisherRef } from "@/lib/tool-schema";
import { HelpArticle, HelpChecklist, HelpSection, HelpSteps, HelpTable } from "@/components/help/HelpArticle";
import { MockNetworkPost } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";
import s from "@/components/site.module.css";

export const metadata: Metadata = withSocial({
  title: { absolute: "Schedule Threads Posts in Poskoo: Step-by-Step Help" },
  description:
    `Step-by-step help for scheduling Threads posts in ${BRAND.name}: connect Threads, write up to 500 characters, add media, pick a time and ${BRAND.name} publishes it.`,
  alternates: { canonical: "/help/schedule-threads-posts" },
});

const articleJsonLd = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: "How to schedule Threads posts",
  description: metadata.description,
  image: `${BRAND.canonicalUrl}/landing/hero.webp`,
  dateModified: "2026-11-11",
  author: { "@type": "Organization", name: BRAND.company },
  publisher: publisherRef(),
  mainEntityOfPage: `${BRAND.canonicalUrl}/help/schedule-threads-posts`,
};

const steps = [
  {
    name: "Connect your Threads account",
    body: (
      <>
        Connect Threads in{" "}
        <Link className={s.vlink} href="/app/settings">
          Settings
        </Link>{" "}
        through Meta&apos;s official login. You approve publishing access on Meta&apos;s screen and never share your
        password with {BRAND.name}.
      </>
    ),
  },
  {
    name: "Open the Calendar and start a new post",
    body: (
      <>
        Open the{" "}
        <Link className={s.vlink} href="/app/calendar#new">
          Calendar
        </Link>{" "}
        and start a new post. The composer opens ready for your text and media.
      </>
    ),
  },
  {
    name: "Write your text",
    body: <>Write the post you want to publish, up to{" "}<Link className={s.vlink} href="/tools/threads-character-counter">500 characters</Link>.</>,
  },
  {
    name: "Add one image or one video (optional)",
    body: (
      <>
        Optionally add one image or one video: upload a file from your device, or paste a public link. A single post cannot contain both an image and a
        video.
      </>
    ),
  },
  {
    name: "Select Threads and pick a date and time",
    body: (
      <>
        Select Threads as the channel, then choose the{" "}
        <Link className={s.vlink} href="/tools/best-time-to-post-on-threads">
          date and time
        </Link>
        {" "}for the post and press <strong>Schedule</strong>.
      </>
    ),
  },
  {
    name: "Check the result in the queue",
    body: (
      <>
        In the queue, each post shows a <strong>published</strong> or <strong>failed</strong> status so you can see
        exactly what went live.
      </>
    ),
  },
];

const faqs = [
  {
    q: "Do I need to give Poskoo my Threads password?",
    a: "No. You sign in through Meta's official login and approve publishing access. Poskoo never asks for, stores or scrapes your Threads password.",
  },
  {
    q: "What can I post to Threads?",
    a: "A Threads post can be text up to 500 characters, one image or one video. A single post cannot contain both an image and a video.",
  },
  {
    q: "Can I edit, reschedule or delete a post?",
    a: "Yes. Scheduled posts can be edited, moved to a new time, duplicated or deleted before they publish.",
  },
  {
    q: "What happens if publishing fails?",
    a: "The post shows a failed status with the error. After you fix the connection or content issue, you can retry the same post from the queue.",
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

const related = [
  { href: "/threads-scheduler", label: "Threads scheduler" },
  { href: "/tools/threads-post-preview", label: "Threads post preview tool" },
  { href: "/help", label: "All help guides" },
];

export default function ScheduleThreadsPostsHelpPage() {
  return (
    <HelpArticle
      breadcrumbs={[
        { name: "Help center", path: "/help" },
        { name: "Schedule Threads Posts", path: "/help/schedule-threads-posts" },
      ]}
      jsonLd={[articleJsonLd, faqJsonLd]}
      title={<>How to schedule Threads <em className="s">posts</em></>}
      lede={
        <>
          Connect Threads, open the Calendar, write your post, pick Threads and a time, and {BRAND.name} publishes it
          automatically. Here is exactly what a scheduled Threads post needs, step by step.
        </>
      }
      media={SITE.threadsPhoneOnBalcony}
      mock={<MockNetworkPost id="threads" network="Threads" kind="Thread" />}
      faqs={faqs}
      related={related}
      footnote={
        <>
          New to {BRAND.name}?{" "}
          <Link className={s.vlink} href="/signup">Create a free account</Link>{" "}
          or email{" "}
          <a className={s.vlink} href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>.
        </>
      }
      ctaId="help-threads"
    >
      <HelpSection title="What you need">
        <HelpChecklist>
          <li>
            A Threads account connected to {BRAND.name} through Meta&apos;s official login.
          </li>
          <li>
            Your post text, up to 500 characters, and optionally one image or video (upload a file or paste a public link).
          </li>
        </HelpChecklist>
      </HelpSection>

      <HelpSection title="Step by step">
        <HelpSteps steps={steps} />
      </HelpSection>

      <HelpSection title="What you can post to Threads">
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
                <td>Text</td>
                <td>up to 500 characters</td>
              </tr>
              <tr>
                <td>Image</td>
                <td>one image, uploaded or linked</td>
              </tr>
              <tr>
                <td>Video</td>
                <td>one video, uploaded or linked</td>
              </tr>
              <tr>
                <td>Image + video together</td>
                <td>not supported</td>
              </tr>
            </tbody>
          </table>
        </HelpTable>
      </HelpSection>
    </HelpArticle>
  );
}
