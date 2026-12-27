import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { publisherRef } from "@/lib/tool-schema";
import { HelpArticle, HelpChecklist, HelpSection, HelpSteps } from "@/components/help/HelpArticle";
import { MockNetworkPost } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";
import s from "@/components/site.module.css";

export const metadata: Metadata = withSocial({
  title: { absolute: "How to Schedule Instagram Reels: A Step-by-Step Guide" },
  description:
    `Schedule Instagram Reels: paste one public .mp4 link, write a caption, pick a date and time and ${BRAND.name} publishes it for you. Specs, tips and fixes inside.`,
  alternates: { canonical: "/help/schedule-instagram-reels" },
});

const articleJsonLd = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: "How to schedule Instagram Reels",
  description: metadata.description,
  image: `${BRAND.canonicalUrl}/landing/hero.webp`,
  dateModified: "2026-11-07",
  author: { "@type": "Organization", name: BRAND.company },
  publisher: publisherRef(),
  mainEntityOfPage: `${BRAND.canonicalUrl}/help/schedule-instagram-reels`,
};

const steps = [
  {
    name: "Connect your Instagram account",
    body: (
      <>
        Reels publish to an Instagram professional account (Business or Creator). Connect it in{" "}
        <Link className={s.vlink} href="/app/settings">
          Settings
        </Link>{" "}
        through Meta&apos;s official login.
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
        and start a new post. The composer opens with Instagram selected by default.
      </>
    ),
  },
  {
    name: "Add your video",
    body: (
      <>
        Upload one MP4 or MOV video from your device, or paste a public <code>https</code> link to a .mp4 file. One
        video is posted as a Reel — if you add 2–10 images instead, the composer makes a carousel post.
      </>
    ),
  },
  {
    name: "Write your caption",
    body: (
      <>
        Write the{" "}
        <Link className={s.vlink} href="/tools/instagram-caption-generator">
          caption
        </Link>{" "}
        that will appear under the Reel. If you run a comment-to-DM rule, put your keyword in the
        caption so viewers know what to comment.
      </>
    ),
  },
  {
    name: "Pick a date and time, then Schedule",
    body: (
      <>
        Choose the{" "}
        <Link className={s.vlink} href="/tools/best-time-to-post-on-instagram">date and time</Link> in your own time zone (the composer shows your time zone under the field), then press{" "}
        <strong>Schedule</strong>.
      </>
    ),
  },
  {
    name: "Watch the Calendar queue",
    body: (
      <>
        In the Calendar, the post&apos;s status changes to <strong>published</strong> when the Reel goes live, or{" "}
        <strong>failed</strong> if publishing hits a problem — failed posts can be retried.
      </>
    ),
  },
];

const faqs = [
  {
    q: "Can I schedule Reels for free?",
    a: "Yes. Scheduling Reels is part of the Free plan's monthly post allowance — a Reel counts as one post, like a feed post — and you don't need a credit card to start.",
  },
  {
    q: "Can I edit a scheduled Reel?",
    a: "Yes. Open the post in the Calendar before it publishes and change the caption, the video link, the date or the time. Once the Reel has published, edit it in the Instagram app or delete and reschedule it in the Calendar.",
  },
  {
    q: "Which video formats work for a Reel?",
    a: "Use an MP4 file with H.264 encoding, 9:16 vertical, 1080 × 1920 px recommended. Paste a public https link to the .mp4 file in the composer.",
  },
  {
    q: "Can I schedule Reels to Facebook and Threads too?",
    a: "Instagram works today, and Facebook Page and Threads publishing work today too. Connect each one in Settings and pick it in the composer; the same .mp4 link is posted as a video on your Facebook Page and on Threads.",
  },
  {
    q: "Can I post more than one video in a Reel?",
    a: "No. A Reel is one .mp4 video. If you want multiple items in a single post, paste 2–10 image links and the composer makes a carousel post instead.",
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
  { href: "/help/schedule-instagram-stories", label: "Schedule Instagram Stories" },
  { href: "/instagram-scheduler", label: "Instagram scheduler" },
  { href: "/instagram-auto-dm", label: "Instagram auto DM" },
  { href: "/tools/instagram-safe-zone-checker", label: "Reel and Story safe zone checker" },
  { href: "/help/getting-started", label: "Getting started" },
];

export default function ScheduleInstagramReelsHelpPage() {
  return (
    <HelpArticle
      breadcrumbs={[
        { name: "Help center", path: "/help" },
        { name: "Schedule Instagram Reels", path: "/help/schedule-instagram-reels" },
      ]}
      jsonLd={[articleJsonLd, faqJsonLd]}
      title={<>How to schedule Instagram <em className="s">Reels</em></>}
      lede={
        <>
          Upload one video or paste a link, write a caption, choose a time and {BRAND.name} publishes your Reel for you. Here
          is exactly what a scheduled Reel needs, step by step.
        </>
      }
      media={SITE.instagramPhoneTripodShoot}
      mock={<MockNetworkPost id="instagram" network="Instagram" kind="Reel" />}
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
      ctaId="help-ig-reels"
    >
      <HelpSection title="What you need">
        <HelpChecklist>
          <li>
            An Instagram professional account (Business or Creator) connected to {BRAND.name} through Meta&apos;s
            official login.
          </li>
          <li>
            One video: an MP4 or MOV file to upload from your device, or a public <code>https</code> link to a .mp4
            file.
          </li>
        </HelpChecklist>
      </HelpSection>

      <HelpSection title="Step by step">
        <HelpSteps steps={steps} />
      </HelpSection>

      <HelpSection title="Reel video specs">
        <p>
          Use 9:16 vertical, 1080 × 1920 px recommended, encoded as MP4 with H.264. Keep your cover frame and any
          on-screen text out of the top and bottom edges — check your layout with the{" "}
          <Link className={s.vlink} href="/tools/instagram-safe-zone-checker">
            Reel and Story safe zone checker
          </Link>{" "}
          so nothing important gets cut off.
        </p>
      </HelpSection>

      <HelpSection title="Tips for Reels that get comments">
        <p>
          Put your comment keyword on screen in the video and in the caption, then set up a{" "}
          <Link className={s.vlink} href="/instagram-auto-dm">
            comment-to-DM rule
          </Link>{" "}
          so everyone who comments the keyword automatically gets a DM with your link.
        </p>
      </HelpSection>

      <HelpSection title="If your Reel did not publish">
        <p>
          If the post shows as <strong>failed</strong> in the Calendar, read the error message on the post first,
          then check these common causes before you retry:
        </p>
        <ul>
          <li>
            If you pasted a link, it must be a public <code>https</code> link that opens the .mp4 file directly, without a
            login or a download page.
          </li>
          <li>
            If Instagram is still processing the video, wait a few minutes and press <strong>Retry</strong>.
          </li>
          <li>
            If the error says your access expired, reconnect Instagram in{" "}
            <Link className={s.vlink} href="/app/settings">
              Settings
            </Link>
            , then retry the post.
          </li>
        </ul>
        <p>
          Still stuck?{" "}
          <Link className={s.vlink} href="/contact">
            Contact support
          </Link>{" "}
          with the error message and we will help.
        </p>
      </HelpSection>
    </HelpArticle>
  );
}
