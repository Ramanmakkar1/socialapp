import { BookOpenCheck } from "lucide-react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { BtnLink, PageHero } from "@/components/ui/kit";
import ui from "@/components/ui/ui.module.css";
import styles from "../app-page.module.css";

export const metadata = { title: "App review guide", robots: { index: false, follow: false } };

// Order matches the App Review screencasts (docs/APPROVALS.md). One step per permission submitted.
const STEPS: { title: string; permission: string; href: string; cta: string; body: string[] }[] = [
  {
    title: "Log in and look around",
    permission: "Reviewer account",
    href: "/app/publish",
    cta: "Open Calendar",
    body: [
      "Log in with the reviewer e-mail and password from the App Review notes. The account is pre-filled with sample draft posts in the calendar, a paused sample Auto-DM rule and a few sample contacts (marked \"demo\"), so every screen has something to show before a channel is connected.",
      "Nothing in the sample data is connected to a real account: the drafts are not published and the sample rule sends nothing.",
    ],
  },
  {
    title: "Connect Instagram with Instagram Login",
    permission: "instagram_business_basic",
    href: "/app/publish",
    cta: "Open the app",
    body: [
      "In the sidebar click Connect a channel → Instagram → Business or Creator → Continue with Instagram. Instagram's own login and consent screen lists the permissions: instagram_business_basic, instagram_business_content_publish, instagram_business_manage_comments, instagram_business_manage_messages and instagram_business_manage_insights. Approve them.",
      "Back in Poskoo, Settings and the composer show the connected username, profile picture, follower count and post count read from the Instagram API. Comment and message webhooks are subscribed for this account automatically.",
    ],
  },
  {
    title: "Or connect with Facebook Login for Business",
    permission: "pages_show_list · pages_read_engagement · pages_manage_metadata",
    href: "/app/publish",
    cta: "Open the app",
    body: [
      "In the sidebar click Connect a channel → Instagram → Business or Creator → Connect via Facebook Page (or Connect a channel → Facebook → Connect a Page). This opens Facebook Login for Business. It asks for instagram_basic, instagram_content_publish, instagram_manage_comments, instagram_manage_messages, pages_show_list, pages_read_engagement, pages_manage_metadata and pages_manage_posts.",
      "Pick the Facebook Page linked to the Instagram professional account (pages_show_list, pages_read_engagement read the Page name and its Instagram account id). Poskoo then subscribes the Page to the app's webhooks (pages_manage_metadata) so comment and DM events arrive. If that subscription fails or the permission was not granted, Settings shows a red notice with the reason and a Reconnect button: it never fails silently.",
    ],
  },
  {
    title: "Schedule and publish a post",
    permission: "instagram_business_content_publish / instagram_content_publish",
    href: "/app/publish#new",
    cta: "Open Calendar",
    body: [
      "Click New post, upload an image or video from your computer (drag and drop or Browse), write a caption, pick Instagram and choose a time a few minutes from now. Click Schedule.",
      "The post appears on the week/month calendar and in the queue. At the scheduled time the background job publishes it and the status turns to Published (or Failed with the reason and a Retry button). Open the post on instagram.com to see it live.",
    ],
  },
  {
    title: "Publish to the Facebook Page",
    permission: "pages_manage_posts",
    href: "/app/publish#new",
    cta: "Open Calendar",
    body: [
      "Only for accounts connected with Facebook Login for Business: in the composer, select Facebook and check the Page name shown under the channels. At the scheduled time the post is published to that Facebook Page with the Page token.",
    ],
  },
  {
    title: "Read, edit and delete Page posts",
    permission: "pages_read_engagement · pages_manage_posts",
    href: "/app/publish",
    cta: "Open the app",
    body: [
      "Click the connected channel in the sidebar, then Facebook posts. The tab lists the Page's own published posts (pages_read_engagement). Click View on Facebook on one of them to compare it with the live post.",
      "On a test post, click Edit, change the text and click Save changes; then click Delete and Delete from Facebook (pages_manage_posts). Only a workspace owner or admin can do this. Refresh Facebook to see each change.",
    ],
  },
  {
    title: "Create a comment rule and see comments",
    permission: "instagram_business_manage_comments / instagram_manage_comments",
    href: "/app/auto-dm",
    cta: "Open Auto-DM rules",
    body: [
      "Create a rule with a keyword (for example LINK) and a message, for example \"Automated message: here is the link you asked for. Reply STOP to stop automated messages.\" Comment that keyword on the published post from a second (tester) Instagram account.",
      "Open Inbox → Comments: the comment is listed with its auto-DM status, and you can post a public reply under it.",
    ],
  },
  {
    title: "Auto-DM, DM inbox and the STOP opt-out",
    permission: "instagram_business_manage_messages / instagram_manage_messages",
    href: "/app/inbox?tab=messages",
    cta: "Open Inbox → Messages",
    body: [
      "The matching comment gets one private reply (Instagram's private-reply flow, within 7 days of the comment). Follow-up messages are sent only after the person replies, inside Instagram's 24-hour window. Poskoo never messages anyone who has not commented or messaged first, and sends at most 180 automated messages per hour per account.",
      "Inbox → Messages shows the thread. You can reply inside the 24-hour window; outside it the reply box is hidden and the app explains why.",
      "From the tester account, reply STOP (or UNSUBSCRIBE). Poskoo confirms once: \"You won't get automated messages from us again. Reply START to opt back in.\" and sends no further automated messages (keyword replies, links, follow reminders or AI replies) to that person. Contacts shows them as Opted out. Replying START opts them back in. Manual replies from the inbox still work.",
      "AI replies (off unless switched on per account) end with \"(automated reply)\" and pause automatically when someone from the business answers, from Poskoo or from the Instagram app.",
    ],
  },
  {
    title: "View insights",
    permission: "instagram_business_manage_insights",
    href: "/app/insights",
    cta: "Open Analytics",
    body: [
      "Analytics shows account insights for the last 7 days (reach, accounts engaged, interactions, profile views) and, for each published post, reach, likes, comments and saves.",
    ],
  },
  {
    title: "Threads: connect and publish",
    permission: "threads_basic · threads_content_publish",
    href: "/app/publish",
    cta: "Open the app",
    body: [
      "In the sidebar click Connect a channel → Threads and approve threads_basic and threads_content_publish on Threads' consent screen. The connected username and picture appear in Settings (threads_basic).",
      "Create a post, tick Threads, upload an image and schedule it. At the scheduled time it is published to Threads (threads_content_publish). The Threads token is long-lived (60 days) and refreshed by the daily job; if it expires, Settings asks to reconnect.",
    ],
  },
  {
    title: "TikTok and YouTube",
    permission: "TikTok Content Posting API · YouTube Data API",
    href: "/app/publish#new",
    cta: "Open Calendar",
    body: [
      "TikTok: in the composer the TikTok panel shows the creator's nickname and avatar, a privacy dropdown with no default, Comment/Duet/Stitch off by default and the commercial-content disclosure. The consent sentence (Music Usage Confirmation, and Branded Content Policy when it applies) sits next to the Schedule button, and videos longer than the creator's maximum duration can't be scheduled. Posts sent through the REST API or MCP are uploaded to the creator's TikTok inbox as drafts; the creator chooses privacy and publishes in the TikTok app.",
      "YouTube: the YouTube options ask \"Is this video made for kids?\" (Yes / No, no default). A video can't be scheduled until it is answered, and the answer is sent to YouTube with the upload.",
    ],
  },
  {
    title: "Pinterest: connect and create a Pin",
    permission: "user_accounts:read · boards:read · boards:write · pins:read · pins:write",
    href: "/app/publish#new",
    cta: "Open Calendar",
    body: [
      "In the sidebar click Connect a channel → Pinterest and approve the permissions on Pinterest's consent screen. The connected username and picture appear in Settings (user_accounts:read).",
      "Create a post, select Pinterest, upload an image, pick one of your boards in the Pinterest options (boards:read), add a title and link and schedule it. At the scheduled time the Pin is created on that board (pins:write, boards:write). Its statistics appear in Insights (pins:read).",
    ],
  },
  {
    title: "Disconnect and delete data",
    permission: "Deauthorize + data deletion callbacks",
    href: "/data-deletion",
    cta: "Data deletion page",
    body: [
      "Settings → Disconnect wipes the stored token at once. Contacts, message text and webhook events of a disconnected account are deleted after 30 days unless it is reconnected; raw webhook events are deleted after 30 days in any case. Settings → Delete account deletes everything immediately.",
      "Removing the app in Instagram or Facebook calls /api/instagram/deauthorize; a data-deletion request to /api/instagram/data-deletion deletes the Instagram, Facebook Page and Threads data connected by that Meta user (tokens, posts, messages, contacts and webhook events) and returns a status link (/data-deletion/status). Threads has its own callbacks: /api/threads/deauthorize and /api/threads/data-deletion. A deletion that fails is retried by the daily job.",
    ],
  },
];

export default async function ReviewGuidePage() {
  await requireUser();
  return (
    <div className={styles.page}>
      <PageHero icon={<BookOpenCheck width={20} height={20} />}
        eyebrow="A clear path through the product"
        title="App review"
        accent="guide"
        lede={
          <>
            A walkthrough of the Meta, Threads, TikTok, YouTube and Pinterest permissions {BRAND.name} uses, in the order of the review screencasts. See the{" "}
            <Link href="/privacy#instagram" className={ui.link}>privacy policy</Link> for how this data is stored.
          </>
        }
      />
      <ol className={styles.steps}>
        {STEPS.map((s) => (
          <li key={s.title} className={styles.step}>
            <div className={styles.stepTop}>
              <h2 className={styles.stepTitle}>{s.title}</h2>
              <code className={styles.permission}>{s.permission}</code>
            </div>
            <ul className={styles.body}>
              {s.body.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <BtnLink href={s.href} size="sm" className={styles.stepAction}>{s.cta}</BtnLink>
          </li>
        ))}
      </ol>
    </div>
  );
}
