import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import { networkAvailability } from "@/components/ChannelStatusNote";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { HelpArticle, HelpCallout, HelpChecklist, HelpSection, HelpSteps, HelpTable } from "@/components/help/HelpArticle";
import { MockNetworkPost } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";
import s from "@/components/site.module.css";

const PATH = "/help/schedule-x-posts";
const title = "Schedule X (Twitter) Posts in Poskoo: Step-by-Step Help";

const liveDescription =
  "Step-by-step help for scheduling X (Twitter) posts in Poskoo: connect X, write the post, add images or one video, pick a time and Poskoo publishes it.";

const comingSoonDescription =
  "Step-by-step help for scheduling X (Twitter) posts in Poskoo: connect X, write the post, add images or one video and pick a time. Publishing is coming soon.";

export const revalidate = 600;

export function generateMetadata(): Metadata {
  const description = networkAvailability("x") === "live" ? liveDescription : comingSoonDescription;
  return withSocial({
    title: { absolute: title },
    description,
    alternates: { canonical: new URL(PATH, BRAND.canonicalUrl).toString() },
    openGraph: { title, description, url: new URL(PATH, BRAND.canonicalUrl).toString() },
  });
}

const steps = [
  {
    name: "Connect your X account with the official sign-in",
    text: "Connect X in Settings through X's official OAuth screen and approve access. You never share your X password with Poskoo.",
    body: (
      <>
        Connect X in{" "}
        <Link className={s.vlink} href="/app/settings">
          Settings
        </Link>{" "}
        through X&apos;s official <strong>OAuth</strong> screen and approve access. You approve access on X&apos;s own
        screen, and you never share your X password with {BRAND.name}.
      </>
    ),
  },
  {
    name: "Write your post",
    text: "Write the text for your X post. Standard X accounts have a 280-character limit.",
    body: (
      <>
        Write the text for your X post. Standard X accounts have a <strong>280-character limit</strong>.
      </>
    ),
  },
  {
    name: "Add images or one video",
    text: "Add up to 4 images, each up to 5 MB, or one video up to 512 MB. Poskoo uploads media through X's official v2 chunked upload before publishing.",
    body: (
      <>
        Add up to <strong>4 images</strong>, each up to 5 MB, or <strong>one video</strong> up to 512 MB. {BRAND.name}{" "}
        uploads the media through X&apos;s official v2 chunked upload and waits for processing before publishing.
      </>
    ),
  },
  {
    name: "Pick a date and time in your time zone",
    text: "Choose when the post should go out. Times are shown in your browser's time zone, so the post publishes when you expect it to.",
    body: (
      <>
        Choose when the post should go out. Times are shown in your browser&apos;s time zone, so the post publishes when
        you expect it to.
      </>
    ),
  },
  {
    name: "Check it in the calendar and queue",
    text: "Review the scheduled post in the week or month calendar and in the publishing queue before it goes live.",
    body: (
      <>
        Review the scheduled post in the <strong>week or month calendar</strong> and in the publishing queue before it
        goes live.
      </>
    ),
  },
  {
    name: "Edit, reschedule or delete it",
    text: "You can edit the post, move it to a new time or delete it from the queue before it publishes.",
    body: (
      <>
        You can <strong>edit, reschedule or delete</strong> the post from the queue before it publishes.
      </>
    ),
  },
  {
    name: "Check whether it published or failed",
    text: "After the scheduled time, the post shows a published or failed status. If X rate-limits it, the status says so and you can retry it later.",
    body: (
      <>
        After the scheduled time, the post shows a <strong>published</strong> or <strong>failed</strong> status. If X
        rate-limits it, the status says so and you can retry it later.
      </>
    ),
  },
];

function plainText(node: unknown): string {
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (node && typeof node === "object" && "props" in node) {
    return plainText((node as { props: { children: unknown } }).props.children);
  }
  return "";
}

const faqs = [
  {
    q: "Can you schedule X posts for free?",
    a: (
      <>
        No. Scheduling posts to X is part of the <strong>Agency plan</strong>, because X charges per post.
        Scheduling for Instagram, Facebook and Threads is included in the <strong>Free plan</strong>. Compare all{" "}
        <Link className={s.vlink} href="/pricing">plans and pricing</Link>.
      </>
    ),
  },
  {
    q: "What is the character limit for an X post?",
    a: "Standard X accounts have a 280-character limit. You can also add up to 4 images or one video to the scheduled post.",
  },
  {
    q: "How many images or videos can one scheduled X post have?",
    a: "A post can have text plus up to 4 images, or one video. Images can be up to 5 MB each and video up to 512 MB.",
  },
  {
    q: "Why did my scheduled X post fail?",
    a: "The queue shows a published or failed status for every scheduled post. If X rate-limits the post, the status says so, and you can retry it later.",
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: plainText(f.a) },
  })),
};

const howToJsonLd = {
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: "How to schedule X (Twitter) posts",
  description: networkAvailability("x") === "live" ? liveDescription : comingSoonDescription,
  image: `${BRAND.canonicalUrl}/landing/hero.webp`,
  totalTime: "PT5M",
  step: steps.map((st, i) => ({
    "@type": "HowToStep",
    position: i + 1,
    name: st.name,
    text: st.text,
    url: `${BRAND.canonicalUrl}${PATH}#step-${i + 1}`,
  })),
};

const related = [
  { href: "/x-scheduler", label: "X scheduler features and media limits" },
  { href: "/help/getting-started", label: "Getting started with Poskoo" },
  { href: "/pricing", label: "Poskoo pricing and free plan" },
];

export default function ScheduleXPostsHelpPage() {
  return (
    <HelpArticle
      breadcrumbs={[
        { name: "Help center", path: "/help" },
        { name: "Schedule X Posts", path: PATH },
      ]}
      jsonLd={[howToJsonLd, faqJsonLd]}
      title={<>How to schedule X (Twitter) <em className="s">posts</em></>}
      lede={
        <>
          To schedule an X post, connect your X account through its official OAuth screen in {BRAND.name}, write the
          post, add images or one video, then choose a date and time. {BRAND.name} publishes it through X&apos;s
          official API at that moment. Here is exactly how it works, step by step.
        </>
      }
      media={SITE.threadsPhoneAndCoffee}
      mock={<MockNetworkPost id="x" network="X" kind="Post" />}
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
      ctaId="help-x"
    >
      <HelpSection title="What you need">
        <HelpChecklist>
          <li>The{" "}<Link className={s.vlink} href="/pricing">Agency plan</Link>. X charges per post, so posting to X is not part of Free or Pro.</li>
          <li>An X account connected to {BRAND.name} through X&apos;s official OAuth sign-in.</li>
          <li>Your post text, up to{" "}<Link className={s.vlink} href="/tools/x-character-counter">280 characters</Link>{" "}for standard X accounts.</li>
          <li>Optionally, up to 4 images of 5 MB each or one video of up to 512 MB.</li>
        </HelpChecklist>
        <HelpCallout tone="note">
          <p>
            Prefer the product page? See the{" "}
            <Link className={s.vlink} href="/x-scheduler">
              X scheduler features and media limits
            </Link>{" "}
            for publishing through the official X API on one calendar.
          </p>
        </HelpCallout>
      </HelpSection>

      <HelpSection title="Step by step">
        <HelpSteps steps={steps} />
      </HelpSection>

      <HelpSection title="What you can schedule on X">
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
                <td>Post text</td>
                <td>up to 280 characters for standard accounts</td>
              </tr>
              <tr>
                <td>Images</td>
                <td>up to 4 images, each up to 5 MB</td>
              </tr>
              <tr>
                <td>Video</td>
                <td>one video up to 512 MB instead of images</td>
              </tr>
              <tr>
                <td>Media upload</td>
                <td>official X v2 chunked upload</td>
              </tr>
              <tr>
                <td>Scheduling</td>
                <td>week and month calendar with one publishing queue</td>
              </tr>
              <tr>
                <td>Publishing status</td>
                <td>published or failed, with retries</td>
              </tr>
            </tbody>
          </table>
        </HelpTable>
      </HelpSection>
    </HelpArticle>
  );
}
