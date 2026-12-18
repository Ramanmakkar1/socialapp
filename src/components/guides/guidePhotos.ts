import { MEDIA, SITE, type Photo } from "@/components/site/media";

// One photo per guide (2026-12-18): the article hero, the /guides card and the "Keep reading" card all show the
// same picture, and no two guides share one, so the hub never repeats a photo. Picked by topic. People shown are
// anonymous stock models (credits in NOTICE.md).
export const GUIDE_PHOTO: Record<string, Photo> = {
  "best-instagram-niches-2026": SITE.instagramCreatorSettingUpTripod,
  "how-to-get-more-instagram-followers": MEDIA.creatorRingLight,
  "how-to-make-money-on-social-media-2026": SITE.ordersPackingBoxes,
  "social-media-seo-2026": MEDIA.agency,
  "best-instagram-auto-dm-tools-2026": SITE.threadsPhoneAndCoffee,
  "cheapest-social-media-scheduling-tools-2026": SITE.teamAroundLaptop,
  "how-to-schedule-instagram-posts": SITE.instagramMountingPhoneOnTripod,
  "how-to-schedule-tiktok-videos": SITE.tiktokCreatorNeonTripod,
  "instagram-comment-to-dm-automation-guide": MEDIA.replyingAtDesk,
  "how-to-get-more-comments-on-instagram": MEDIA.florist,
  "how-to-find-your-best-time-to-post": SITE.blueskyLaptopAtOutdoorCafe,
  "social-media-content-calendar-guide": SITE.planningLaptopAndNotepad,
  "instagram-reels-strategy-for-small-business": SITE.facebookFloristOnPhone,
  "link-in-bio-best-practices": SITE.pinterestPhotographingBreakfast,
  "how-to-grow-email-list-from-instagram": MEDIA.coach,
  "linkedin-posting-strategy-for-founders": SITE.linkedinPresentingToTeam,
  "threads-vs-bluesky-for-brands": SITE.threadsPhoneOnBalcony,
  "how-to-cross-post-on-social-media": SITE.facebookFloristPhoneAndTablet,
};

/** Photos for the non-guide "Keep reading" cards (help articles, planner); never used as a guide photo. */
export const EXTRA_PHOTO: Record<string, Photo> = {
  "/help/schedule-instagram-reels": MEDIA.tiktokCreator,
  "/help/auto-dm-instagram-comments": MEDIA.restaurant,
  "/instagram-content-planner": MEDIA.pinterestStylist,
};

/** Any photo not used above: a fallback for a guide added to the registry before it gets its own. */
export const FALLBACK_PHOTO: Photo = MEDIA.realEstate;

export const guidePhoto = (slug: string): Photo => GUIDE_PHOTO[slug] ?? FALLBACK_PHOTO;
