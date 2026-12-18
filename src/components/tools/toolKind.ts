// What a free tool is about, read from its URL: which network it targets, what kind of tool it is, sample
// content for its mock-ups and which photos/clips illustrate it. One place, so 120+ tool pages get fitting
// visuals without per-page config. Sample strings are mock-up content only (shown inside labelled images).
import { CARD, MEDIA, SITE, pickFrom, type Media } from "@/components/site/media";
import type { ToolCategory } from "./registry";

export type ToolNet =
  | "instagram" | "facebook" | "threads" | "tiktok" | "x" | "youtube" | "linkedin" | "pinterest" | "bluesky" | "mastodon" | "other";

export type ToolKind =
  | "time" | "plan" | "calc" | "size" | "safe" | "counter" | "hashtag" | "font" | "preview" | "dm" | "link" | "bio" | "ideas" | "caption";

const NETS: ToolNet[] = ["instagram", "facebook", "threads", "tiktok", "x", "youtube", "linkedin", "pinterest", "bluesky", "mastodon"];

const slugOf = (path: string) => path.replace(/^.*\/tools\//, "");

export function toolNet(path: string): ToolNet {
  const parts = slugOf(path).split("-");
  if (slugOf(path) === "tweet-generator") return "x";
  return NETS.find((n) => parts.includes(n)) ?? "other";
}

export const NET_LABEL: Record<ToolNet, string> = {
  instagram: "Instagram", facebook: "Facebook", threads: "Threads", tiktok: "TikTok", x: "X", youtube: "YouTube",
  linkedin: "LinkedIn", pinterest: "Pinterest", bluesky: "Bluesky", mastodon: "Mastodon", other: "Instagram",
};

/** Logo id for mock-ups (multi-network tools show Instagram first). */
export const netLogo = (n: ToolNet) => (n === "other" ? "instagram" : n);

const RULES: [ToolKind, RegExp][] = [
  ["time", /best-time|time-zone/],
  ["plan", /calendar|checklist|frequency|plan-calculator|analytics-report/],
  ["calc", /engagement-rate|money|comment-to-dm-calculator/],
  ["safe", /safe-zone/],
  ["size", /size|resizer|splitter|carousel-maker|grid-maker|cover-maker|story-maker|banner|thumbnail/],
  ["counter", /counter/],
  ["hashtag", /hashtag|tag-generator/],
  ["font", /font|formatter|line-break/],
  ["preview", /preview/],
  ["link", /utm|link-generator/],
  ["dm", /comment|keyword|giveaway|picker/],
  ["bio", /bio|username|handle|headline|summary/],
  ["ideas", /hook|ideas|title-generator/],
];

export function toolKind(path: string): ToolKind {
  const slug = slugOf(path);
  return RULES.find(([, re]) => re.test(slug))?.[0] ?? "caption";
}

/* ---------- Sample content per kind (mock-ups only) ---------- */
export type Sample = {
  field: string;
  typed: string;
  options: string[];
  results: string[];
  meters: [string, number, number][];
  file: [string, string];
  action: string;
};

const LIMIT: Record<ToolNet, number> = {
  instagram: 2200, facebook: 63206, threads: 500, tiktok: 4000, x: 280, youtube: 5000, linkedin: 3000, pinterest: 500, bluesky: 300, mastodon: 500, other: 2200,
};
const SIZE: Record<ToolNet, string> = {
  instagram: "1080 × 1350", facebook: "1200 × 630", threads: "1080 × 1350", tiktok: "1080 × 1920", x: "1600 × 900", youtube: "1280 × 720",
  linkedin: "1200 × 627", pinterest: "1000 × 1500", bluesky: "1200 × 675", mastodon: "1200 × 675", other: "1080 × 1350",
};

export const netLimit = (n: ToolNet) => LIMIT[n];
export const netSize = (n: ToolNet) => SIZE[n];
const fmt = (n: number) => n.toLocaleString("en-US");

export function sampleFor(kind: ToolKind, net: ToolNet): Sample {
  const limit = LIMIT[net];
  const base: Sample = {
    field: "Topic or product",
    typed: "new ceramic mugs",
    options: ["Friendly", "Professional", "Playful"],
    results: ["Spring drop lands Friday at 9 AM.", "Three new colours, same soft cotton.", "Comment LINK for early access."],
    meters: [["Characters", 128, limit], ["Hashtags", 3, 30], ["Lines", 4, 12]],
    file: ["spring-drop.jpg", SIZE[net]],
    action: "Generate",
  };
  switch (kind) {
    case "time":
      return { ...base, field: "Your time zone", typed: "London (GMT+0)", options: ["Weekdays", "Weekends", "Every day"], results: ["Tue · 9:00 AM", "Wed · 12:00 PM", "Thu · 6:00 PM"], meters: [["Mon", 42, 100], ["Wed", 78, 100], ["Fri", 61, 100]], action: "Show times" };
    case "plan":
      return { ...base, field: "Posts per week", typed: "5 posts", options: ["Reels", "Carousels", "Stories"], results: ["Mon · Reel · product teaser", "Wed · Carousel · how-to", "Fri · Story · poll"], meters: [["Planned", 5, 7], ["Reels", 2, 5], ["Carousels", 2, 5]], action: "Build plan" };
    case "calc":
      return { ...base, field: "Followers", typed: "12,400", options: ["Per post", "Per reach", "Per view"], results: ["Engagement rate 4.2%", "Above average for 10k–50k", "Likes 380 · Comments 41"], meters: [["Likes", 380, 520], ["Comments", 41, 120], ["Saves", 96, 200]], action: "Calculate" };
    case "size":
    case "safe":
      return { ...base, field: "Format", typed: kind === "safe" ? "Reel · 9:16" : `Feed post · ${SIZE[net]}`, options: ["1:1", "4:5", "9:16"], results: [`${SIZE[net]} px`, "Ratio fits the feed", "Under the file-size limit"], meters: [["Width", 1080, 1080], ["Height", 1350, 1350], ["File size", 3, 8]], action: "Check" };
    case "counter":
      return { ...base, field: "Your text", typed: "Spring drop lands Friday at 9 AM. Three new colours…", options: ["Post", "Bio", "Comment"], results: [`128 / ${fmt(limit)} characters`, "3 hashtags · 1 mention", "Fits before “more”"], meters: [["Characters", 128, limit], ["Words", 22, 60], ["Hashtags", 3, 30]], action: "Count" };
    case "hashtag":
      return { ...base, field: "Niche", typed: "home baking", options: ["Broad", "Niche", "Branded"], results: ["#homebaking #sourdough", "#bakingfromscratch #breadlover", "#weekendbake #bakersofinstagram"], meters: [["Broad", 5, 10], ["Niche", 8, 10], ["Branded", 2, 10]], action: "Get hashtags" };
    case "font":
      return { ...base, field: "Your text", typed: "Grow your page", options: ["𝗕𝗼𝗹𝗱", "𝘐𝘵𝘢𝘭𝘪𝘤", "𝓢𝓬𝓻𝓲𝓹𝓽"], results: ["𝗚𝗿𝗼𝘄 𝘆𝗼𝘂𝗿 𝗽𝗮𝗴𝗲", "𝘎𝘳𝘰𝘸 𝘺𝘰𝘶𝘳 𝘱𝘢𝘨𝘦", "𝒢𝓇𝑜𝓌 𝓎𝑜𝓊𝓇 𝓅𝒶𝑔𝑒"], action: "Style" };
    case "preview":
      return { ...base, field: "Caption", typed: "Spring drop lands Friday at 9 AM.", options: ["Mobile", "Desktop", "Feed"], action: "Preview" };
    case "dm":
      return { ...base, field: "Keyword", typed: "GUIDE", options: ["Exact word", "Contains", "Any comment"], results: ["“guide please” · match", "“GUIDE!” · match", "“great post” · no match"], meters: [["Comments", 48, 60], ["Matches", 31, 60], ["Winners", 1, 3]], action: "Test" };
    case "link":
      return { ...base, field: "Link", typed: "yourshop.com/spring", options: ["Bio link", "Story", "DM"], results: ["?utm_source=instagram", "&utm_medium=bio", "&utm_campaign=spring"], action: "Build link" };
    case "bio":
      return { ...base, field: "About you", typed: "ceramics studio, Leeds", options: ["Friendly", "Bold", "Minimal"], results: ["Handmade mugs, slow mornings ☕", "Small-batch ceramics from Leeds", "New drops every Friday ↓"], meters: [["Characters", 96, net === "tiktok" ? 80 : 150], ["Lines", 3, 5], ["Emojis", 2, 5]], action: "Write bio" };
    case "ideas":
      return { ...base, field: "Topic", typed: "morning routine", options: ["Question", "Bold claim", "Story"], results: ["Nobody tells you this about mornings…", "3 habits that changed my week", "I tried waking up at 5 AM for a month"], action: "Get ideas" };
    default:
      return base;
  }
}

/* ---------- Media ---------- */
const NET_PHOTOS: Record<ToolNet, Media[]> = {
  instagram: [CARD.instagramMountingPhoneOnTripod, CARD.instagramCreatorSettingUpTripod, MEDIA.creatorRingLight],
  facebook: [CARD.facebookFloristOnPhone, CARD.facebookFloristPhoneAndTablet, MEDIA.florist],
  threads: [CARD.threadsPhoneOnBalcony, CARD.threadsPhoneAndCoffee],
  x: [CARD.threadsPhoneAndCoffee, MEDIA.replyingAtDesk, CARD.threadsPhoneOnBalcony],
  tiktok: [CARD.tiktokCreatorNeonTripod, MEDIA.tiktokCreator, CARD.instagramCreatorSettingUpTripod, MEDIA.creatorAtHome],
  youtube: [CARD.youtubeCreatorTalkingToCamera, MEDIA.youtubeCreator, MEDIA.creatorRingLight],
  linkedin: [SITE.linkedinPresentingToTeam, MEDIA.agency, CARD.teamAroundLaptop],
  pinterest: [CARD.pinterestPhotographingBreakfast, MEDIA.pinterestStylist],
  bluesky: [CARD.blueskyLaptopAtOutdoorCafe],
  mastodon: [CARD.blueskyLaptopAtOutdoorCafe],
  other: [MEDIA.creatorRingLight, MEDIA.agency, CARD.planningLaptopAndNotepad],
};
const SIZE_PHOTOS: Media[] = [MEDIA.creatorRingLight, CARD.pinterestPhotographingBreakfast, CARD.instagramMountingPhoneOnTripod];
const PLAN_PHOTOS: Media[] = [CARD.planningLaptopAndNotepad, CARD.teamAroundLaptop, MEDIA.agency];
const DM_PHOTOS: Media[] = [MEDIA.replyingAtDesk, CARD.threadsPhoneOnBalcony, MEDIA.restaurant];

const NET_CLIPS: Record<ToolNet, Media> = {
  instagram: SITE.instagramPhoneTripodShoot, facebook: SITE.facebookShopOwnerOnPhone, threads: SITE.threadsHandsTypingPhone,
  tiktok: SITE.tiktokCreatorTalkingToPhone, youtube: SITE.youtubeCreatorMicRingLight, linkedin: SITE.linkedinLaptopBrightOffice,
  pinterest: SITE.onlineShopsProductPhoto, x: SITE.replyingTypingCloseup, bluesky: SITE.blueskyLaptopOnSofa, mastodon: SITE.blueskyLaptopOnSofa,
  other: MEDIA.creatorAtHome,
};
const SECOND_CLIPS: Media[] = [SITE.planningNotebookAndLaptop, SITE.teamStickyNoteSession, SITE.ordersPackingTogether, MEDIA.postingFromSofa, MEDIA.smilingAtPhone];

/** Wide photos for the photo-and-text rows inside the guide. */
export const ROW_PHOTOS: Media[] = [
  SITE.planningLaptopAndNotepad, SITE.teamAroundLaptop, MEDIA.replyingAtDesk, MEDIA.baker, SITE.ordersPackingBoxes,
  SITE.linkedinPresentingToTeam, SITE.threadsPhoneOnBalcony, SITE.youtubeCreatorTalkingToCamera, SITE.googleBusinessOwnersOpenSign,
  MEDIA.team, SITE.instagramMountingPhoneOnTripod, SITE.threadsPhoneAndCoffee,
];

const base = (m: Media) => m.name.replace(/-card$/, "");

export type ToolMedia = { hero: Media; clips: [Media, Media]; rows: [Media, Media] };

export function toolMedia(path: string, category?: ToolCategory): ToolMedia {
  const net = toolNet(path);
  const kind = toolKind(path);
  const pool =
    kind === "plan" || kind === "time" ? (net === "other" ? PLAN_PHOTOS : NET_PHOTOS[net])
    : category === "dm" ? DM_PHOTOS
    : (kind === "size" || kind === "safe") && net === "other" ? SIZE_PHOTOS
    : NET_PHOTOS[net];
  const hero = pickFrom(pool, path);
  const clip1 = kind === "plan" ? SITE.planningNotebookAndLaptop : category === "dm" ? SITE.replyingTypingCloseup : NET_CLIPS[net];
  const clip2 = pickFrom(SECOND_CLIPS.filter((c) => c.name !== clip1.name), path);
  const rowPool = ROW_PHOTOS.filter((m) => base(m) !== base(hero));
  const row1 = pickFrom(rowPool, path);
  const row2 = pickFrom(rowPool.filter((m) => m !== row1), `${path}#2`);
  return { hero, clips: [clip1, clip2], rows: [row1, row2] };
}
