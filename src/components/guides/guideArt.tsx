import type { ReactNode } from "react";
import {
  MockBio, MockChart, MockChatToQueue, MockCommentToDm, MockComposer, MockConnect, MockEmailAsk, MockInboxReply,
  MockKeyword, MockLeads, MockNetworkPost, MockPickTime, MockQueue, MockThread, MockWeek,
} from "@/components/home/HomeMocks";
import { MEDIA, SITE, type Photo } from "@/components/site/media";

// Product mock-ups per guide (2026-12-18). `hero` floats over the guide's photo in the article hero; `inline` is
// one more photo + mock figure placed after the section `after`, where the guide describes that Poskoo feature.
// The two mocks always differ, and the inline photo is never the guide's own photo or a "Keep reading" photo.
type Art = { hero: ReactNode; inline: { after: string; media: Photo; mock: ReactNode } };

export const GUIDE_ART: Record<string, Art> = {
  "best-instagram-niches-2026": { hero: <MockComposer />, inline: { after: "posting-cadence", media: MEDIA.team, mock: <MockWeek /> } },
  "how-to-get-more-instagram-followers": { hero: <MockChart />, inline: { after: "comments-to-followers", media: SITE.youtubeCreatorTalkingToCamera, mock: <MockCommentToDm /> } },
  "how-to-make-money-on-social-media-2026": { hero: <MockLeads />, inline: { after: "comment-to-dm", media: MEDIA.baker, mock: <MockBio /> } },
  "social-media-seo-2026": { hero: <MockComposer />, inline: { after: "measure", media: MEDIA.onlineShop, mock: <MockChart /> } },
  "best-instagram-auto-dm-tools-2026": { hero: <MockCommentToDm />, inline: { after: "setup-tips", media: MEDIA.realEstate, mock: <MockKeyword /> } },
  "cheapest-social-media-scheduling-tools-2026": { hero: <MockQueue />, inline: { after: "cost-by-setup", media: MEDIA.youtubeCreator, mock: <MockConnect /> } },
  "how-to-schedule-instagram-posts": { hero: <MockWeek />, inline: { after: "poskoo", media: MEDIA.team, mock: <MockPickTime /> } },
  "how-to-schedule-tiktok-videos": { hero: <MockWeek lead="tiktok" only />, inline: { after: "how-to-schedule-tiktok-videos-with-poskoo", media: MEDIA.youtubeCreator, mock: <MockPickTime /> } },
  "instagram-comment-to-dm-automation-guide": { hero: <MockKeyword />, inline: { after: "how-it-works", media: SITE.googleBusinessOwnersOpenSign, mock: <MockCommentToDm /> } },
  "how-to-get-more-comments-on-instagram": { hero: <MockInboxReply />, inline: { after: "comments-to-leads", media: MEDIA.team, mock: <MockLeads /> } },
  "how-to-find-your-best-time-to-post": { hero: <MockPickTime />, inline: { after: "timing-test", media: MEDIA.onlineShop, mock: <MockChart /> } },
  "social-media-content-calendar-guide": { hero: <MockWeek />, inline: { after: "ai-assistant", media: MEDIA.baker, mock: <MockChatToQueue /> } },
  "instagram-reels-strategy-for-small-business": { hero: <MockNetworkPost id="instagram" network="Instagram" kind="Reel" />, inline: { after: "views-to-dms", media: MEDIA.realEstate, mock: <MockCommentToDm /> } },
  "link-in-bio-best-practices": { hero: <MockBio />, inline: { after: "tracking", media: SITE.youtubeCreatorTalkingToCamera, mock: <MockChart /> } },
  "how-to-grow-email-list-from-instagram": { hero: <MockEmailAsk />, inline: { after: "comment-to-dm", media: SITE.googleBusinessOwnersOpenSign, mock: <MockThread /> } },
  "linkedin-posting-strategy-for-founders": { hero: <MockNetworkPost id="linkedin" network="LinkedIn" kind="Post" />, inline: { after: "scheduling", media: MEDIA.team, mock: <MockWeek lead="linkedin" only /> } },
  "threads-vs-bluesky-for-brands": { hero: <MockNetworkPost id="threads" network="Threads" kind="Thread" />, inline: { after: "run-both", media: MEDIA.baker, mock: <MockQueue /> } },
  "how-to-cross-post-on-social-media": { hero: <MockComposer />, inline: { after: "in-poskoo", media: MEDIA.onlineShop, mock: <MockConnect /> } },
};
