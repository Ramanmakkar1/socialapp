// Contextual links shown as one pill row at the end of a public page (PublicShell looks the page up by
// its last breadcrumb). Add a page here when few other pages link to it; the footer stays as it is.
type RelatedPage = { href: string; label: string };

const AUDIENCES: RelatedPage[] = [
  { href: "/social-media-scheduler-for-small-business", label: "Scheduler for small business" },
  { href: "/social-media-scheduler-for-creators", label: "Scheduler for creators" },
  { href: "/social-media-scheduler-for-agencies", label: "Scheduler for agencies" },
  { href: "/social-media-scheduler-for-coaches", label: "Scheduler for coaches" },
  { href: "/social-media-scheduler-for-ecommerce", label: "Scheduler for ecommerce" },
  { href: "/social-media-scheduler-for-real-estate", label: "Scheduler for real estate" },
  { href: "/social-media-scheduler-for-restaurants", label: "Scheduler for restaurants" },
];

const COMMENT_TO_DM = { href: "/features/instagram-comment-to-dm", label: "Comment-to-DM feature" };
const AUTO_REPLY = { href: "/instagram-auto-reply", label: "Instagram auto-reply FAQ" };
const CALENDAR = { href: "/features/social-media-content-calendar", label: "Content calendar feature" };
const POSTING = { href: "/instagram-posting-schedule", label: "Instagram posting schedule" };
const IG_PRICING = { href: "/instagram-scheduler/pricing", label: "Instagram scheduler pricing" };
const INBOX = { href: "/social-media-inbox", label: "Social media inbox" };
const ANALYTICS = { href: "/social-media-analytics", label: "Social media analytics" };
const GBP = { href: "/google-business-profile-scheduler", label: "Google Business Profile scheduler" };

const RELATED: Record<string, RelatedPage[]> = {
  "/instagram-auto-dm": [COMMENT_TO_DM, AUTO_REPLY, INBOX],
  "/instagram-dm-automation": [COMMENT_TO_DM, AUTO_REPLY, INBOX],
  "/instagram-comment-to-dm": [COMMENT_TO_DM, AUTO_REPLY, ANALYTICS],
  "/instagram-auto-reply": [COMMENT_TO_DM, INBOX, ANALYTICS],
  "/features/instagram-comment-to-dm": [AUTO_REPLY, INBOX, CALENDAR],
  "/features/social-media-content-calendar": [POSTING, ANALYTICS, IG_PRICING],
  "/social-media-inbox": [AUTO_REPLY, ANALYTICS, COMMENT_TO_DM],
  "/social-media-analytics": [INBOX, CALENDAR, POSTING],
  "/instagram-content-planner": [CALENDAR, POSTING, IG_PRICING],
  "/instagram-posting-schedule": [CALENDAR, IG_PRICING, ANALYTICS],
  "/instagram-scheduler/pricing": [POSTING, CALENDAR],
  "/facebook-scheduler": [GBP, INBOX, CALENDAR],
  "/social-media-scheduler": [CALENDAR, GBP, ANALYTICS, INBOX],
  "/google-business-profile-scheduler": [CALENDAR, ...AUDIENCES.filter((a) => /restaurants|real-estate|small-business/.test(a.href))],
};

export function relatedPagesFor(path: string | undefined): RelatedPage[] {
  if (!path) return [];
  if (AUDIENCES.some((a) => a.href === path)) return AUDIENCES.filter((a) => a.href !== path);
  return RELATED[path] ?? [];
}

/** Every page this file knows (tests check that each one exists). */
export const RELATED_PATHS = [...new Set([...Object.keys(RELATED), ...AUDIENCES.map((a) => a.href), ...Object.values(RELATED).flat().map((r) => r.href)])];
