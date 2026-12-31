import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { publisherRef } from "@/lib/tool-schema";
import { DM_TEMPLATES } from "@/lib/dmTemplates";
import { HelpArticle, HelpCallout, HelpCards, HelpSection } from "@/components/help/HelpArticle";
import { MockConnect } from "@/components/home/HomeMocks";
import { SITE } from "@/components/site/media";
import s from "@/components/site.module.css";

export const metadata: Metadata = withSocial({
  title: { absolute: "Getting Started: Set Up Instagram Auto-DMs in 3 Minutes" },
  description:
    `Connect Instagram, create your first comment-to-DM rule from a template, and schedule a post in ${BRAND.name} — the same three steps as the dashboard checklist.`,
  alternates: { canonical: "/help/getting-started" },
});

const STARTER_SLUGS = ["free-guide", "email-checklist", "follow-bonus"] as const;

const starterTemplates = STARTER_SLUGS.map((slug) => DM_TEMPLATES.find((t) => t.slug === slug)).filter(
  (t): t is (typeof DM_TEMPLATES)[number] => Boolean(t),
);

const articleJsonLd = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: "Getting started in 3 minutes",
  description: metadata.description,
  image: `${BRAND.canonicalUrl}/landing/hero.webp`,
  dateModified: "2026-11-04",
  author: { "@type": "Organization", name: BRAND.company },
  publisher: publisherRef(),
  mainEntityOfPage: `${BRAND.canonicalUrl}/help/getting-started`,
};

export default function GettingStartedHelpPage() {
  return (
    <HelpArticle
      breadcrumbs={[
        { name: "Help center", path: "/help" },
        { name: "Getting started", path: "/help/getting-started" },
      ]}
      jsonLd={[articleJsonLd]}
      title={<>Getting started in <em className="s">3 minutes</em></>}
      lede={<>These three steps match the checklist on your {BRAND.name} dashboard after you sign in.</>}
      media={SITE.planningLaptopAndNotepad}
      mock={<MockConnect />}
      ctaId="help-getting-started"
    >
      <p className="eyebrow">The three steps</p>
      <HelpSection title="Connect, automate, schedule">
        <HelpCards>
          <li><b>Step 1</b> Connect Instagram</li>
          <li><b>Step 2</b> Create your first auto-DM rule from a template</li>
          <li><b>Step 3</b> Schedule your first post in the calendar</li>
        </HelpCards>
      </HelpSection>

      <HelpSection title="Connect Instagram">
        <p>
          Use a free Instagram Business or Creator account. In {BRAND.name}, open{" "}
          <Link className={s.vlink} href="/app/settings">
            Settings
          </Link>{" "}
          and tap <strong>Connect Instagram</strong>. You sign in through Meta&apos;s official login — we never ask for
          your Instagram password.
        </p>
      </HelpSection>

      <HelpSection title={<>Create your first <span className={s.nowrap}>auto-DM</span> rule from a template</>}>
        <p>
          Pick a template below. It opens{" "}
          <Link className={s.vlink} href="/app/auto-dm">
            Auto-DM
          </Link>{" "}
          with keywords and message text filled in. Add your link, set the rule to Active, and put the same keyword in
          your post caption so commenters know what to type.
        </p>
        <ul>
          {starterTemplates.map((t) => (
            <li key={t.slug}>
              <Link className={s.vlink} href={`/app/auto-dm?template=${t.slug}`}>
                {t.title}
              </Link>
              {" "}— keyword example: {t.keywords.join(", ")}
            </li>
          ))}
        </ul>
        <p>
          <Link className={s.vlink} href="/instagram-auto-dm/templates">
            Browse all templates <span aria-hidden="true">→</span>
          </Link>
        </p>
      </HelpSection>

      <HelpSection title="Schedule your first post in the calendar">
        <p>
          Open the{" "}
          <Link className={s.vlink} href="/app/calendar#new">
            calendar
          </Link>
          , write your caption (include your keyword), add media, and choose a time. Optionally attach an auto-DM rule
          to the post — when the post publishes, {BRAND.name} can switch that rule on automatically if you kept it
          paused until launch.
        </p>
      </HelpSection>

      <HelpSection title="Check that it works">
        <p>
          Before you share the post, ask a friend to comment your keyword from another account. {BRAND.name} skips
          comments from the connected account itself, so testing with your own comment will not send a DM. Then open the{" "}
          <Link className={s.vlink} href="/app/inbox">
            Inbox
          </Link>{" "}
          to see the comment and the message that went out.
        </p>
        <p>
          On the calendar, a post shows Scheduled, Publishing, Published or Failed. A failed post tells you why and has
          a Retry button, so you never have to write it again.
        </p>
      </HelpSection>

      <HelpSection title="Where to go next">
        <ul>
          <li>
            <Link className={s.vlink} href="/help/schedule-instagram-reels">Schedule Instagram Reels</Link> and{" "}
            <Link className={s.vlink} href="/help/schedule-instagram-carousel">carousels</Link>.
          </li>
          <li>
            <Link className={s.vlink} href="/help/instagram-story-reply-auto-dm">Send a DM when someone replies to a Story</Link>.
          </li>
          <li>
            <Link className={s.vlink} href="/help/instagram-link-in-bio-setup">Set up your link in bio page</Link>.
          </li>
        </ul>
      </HelpSection>

      <HelpCallout tone="note">
        <p>
          <b>Stuck?</b>{" "}
          Need a fix-it checklist? See{" "}
          <Link className={s.vlink} href="/help/instagram-auto-dm-not-working">
            Instagram auto DM not working
          </Link>
          .
        </p>
      </HelpCallout>
    </HelpArticle>
  );
}
