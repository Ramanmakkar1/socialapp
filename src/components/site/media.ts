// Media manifest for public pages (2026-12-17). Pages pick footage and photos by topic, so files are not
// hard-coded per page and reuse can be seen in one place. Every file is credited in NOTICE.md.
// A clip has a `-sm` phone rendition and a `-poster.webp`; LoopVideo handles lazy loading.
export type Clip = { kind: "clip"; name: string; w: number; h: number };
export type Photo = { kind: "photo"; name: string; w: number; h: number; alt: string };
export type Media = Clip | Photo;

const clip = (name: string, w = 1280, h = 960): Clip => ({ kind: "clip", name, w, h });
const photo = (name: string, w: number, h: number, alt: string): Photo => ({ kind: "photo", name, w, h, alt });

export const MEDIA = {
  creatorAtHome: clip("creator-filming-at-home", 1440, 810),
  handsReplying: clip("hands-replying-on-phone", 1280, 720),
  packingOrders: clip("packing-orders-laptop", 1280, 720),
  planningAtDesk: clip("planning-at-desk"),
  smilingAtPhone: clip("smiling-at-phone"),
  shopOwnerPhone: clip("shop-owner-pleased-phone"),
  postingFromSofa: clip("posting-from-sofa"),
  creatorKitchen: clip("creator-filming-kitchen", 720, 960),
  friendsOnPhones: clip("friends-on-phones", 720, 960),
  barista: clip("barista-at-work", 720, 960),
  creatorRingLight: photo("photo-creator", 1120, 1400, "A content creator adjusting her phone on a tripod next to a ring light"),
  coach: photo("photo-coach", 1120, 1400, "A personal trainer guiding a client on a rowing machine in a gym"),
  florist: photo("photo-shop-owner", 1120, 1400, "A florist in an apron laughing on the phone in her flower shop"),
  agency: photo("photo-agency", 1120, 1400, "A young professional talking with a colleague at a laptop in a creative office"),
  restaurant: photo("photo-restaurant", 1120, 1400, "Someone in a cafe taking an order on the phone while holding a tablet"),
  onlineShop: photo("photo-online-shop", 1120, 1400, "Someone sorting clothes at a desk with a laptop, boxes and a clothes rail behind them"),
  realEstate: photo("photo-real-estate", 1120, 1400, "An estate agent showing a bright empty room to a couple"),
  replyingAtDesk: photo("replying-at-desk", 1800, 1200, "Someone at a desk with an open notebook and a laptop, typing on a phone"),
  team: photo("team-at-laptop", 1600, 1053, "A small team working around a laptop at a meeting table"),
  baker: photo("baker-boxing-order", 1200, 800, "A baker boxes an order of pastries while talking on the phone"),
  youtubeCreator: photo("net-youtube", 1600, 900, "A creator sitting on a rug talks to a camera on a tripod"),
  pinterestStylist: photo("net-pinterest", 1600, 1067, "Someone photographs a styled table of ceramics with a phone"),
  tiktokCreator: photo("net-tiktok", 1600, 1067, "A creator gestures while recording himself on a phone held in a gimbal"),
} satisfies Record<string, Media>;

/** Site media sourced for the inner pages (public/landing/video/site, public/landing/photos/site; generated from
 *  public/landing/site-media.json, which also records each file's Pexels id and where the faces are). */
export const SITE = {
  instagramPhoneTripodShoot: clip("site/instagram-phone-tripod-shoot", 1280, 720),
  tiktokCreatorTalkingToPhone: clip("site/tiktok-creator-talking-to-phone", 1280, 720),
  tiktokGroupDanceToPhone: clip("site/tiktok-group-dance-to-phone", 1280, 676),
  youtubeCreatorMicRingLight: clip("site/youtube-creator-mic-ring-light", 1280, 720),
  linkedinLaptopBrightOffice: clip("site/linkedin-laptop-bright-office", 1280, 674),
  facebookShopOwnerOnPhone: clip("site/facebook-shop-owner-on-phone", 1280, 720),
  threadsHandsTypingPhone: clip("site/threads-hands-typing-phone", 1280, 676),
  blueskyLaptopOnSofa: clip("site/bluesky-laptop-on-sofa", 1280, 720),
  googleBusinessOpeningShop: clip("site/google-business-opening-shop", 1280, 720),
  planningNotebookAndLaptop: clip("site/planning-notebook-and-laptop", 1280, 720),
  teamStickyNoteSession: clip("site/team-sticky-note-session", 1280, 720),
  replyingTypingCloseup: clip("site/replying-typing-closeup", 1280, 676),
  ordersPackingTogether: clip("site/orders-packing-together", 1280, 720),
  coachesHomeWorkoutFilming: clip("site/coaches-home-workout-filming", 1280, 720),
  agenciesTeamMeeting: clip("site/agencies-team-meeting", 1280, 720),
  restaurantsChefPlating: clip("site/restaurants-chef-plating", 1280, 720),
  onlineShopsProductPhoto: clip("site/online-shops-product-photo", 1280, 720),
  realEstateHouseViewing: clip("site/real-estate-house-viewing", 1280, 720),
  googleBusinessOpenSignTall: clip("site/google-business-open-sign-tall", 720, 960),
  threadsTextingByWindowTall: clip("site/threads-texting-by-window-tall", 720, 960),
  planningAtDeskTall: clip("site/planning-at-desk-tall", 720, 960),
  creatorsTalkingToCameraTall: clip("site/creators-talking-to-camera-tall", 720, 960),
  restaurantsManagerOnPhoneTall: clip("site/restaurants-manager-on-phone-tall", 720, 960),
  pinterestStylingFlatLayTall: clip("site/pinterest-styling-flat-lay-tall", 720, 960),
  instagramMountingPhoneOnTripod: photo("site/instagram-mounting-phone-on-tripod", 1800, 1200, "Close-up of hands fixing a phone into a tripod mount."),
  instagramCreatorSettingUpTripod: photo("site/instagram-creator-setting-up-tripod", 1202, 1800, "A young woman adjusts a red phone on a small tripod at a table."),
  tiktokCreatorNeonTripod: photo("site/tiktok-creator-neon-tripod", 1200, 1800, "A woman adjusts a phone on a tall tripod in a studio with neon light bars."),
  youtubeCreatorTalkingToCamera: photo("site/youtube-creator-talking-to-camera", 1800, 1012, "A woman sitting on the floor of a loft talks to a camera on a tripod."),
  linkedinPresentingToTeam: photo("site/linkedin-presenting-to-team", 1800, 1202, "A woman presents a chart to colleagues around a meeting table."),
  pinterestPhotographingBreakfast: photo("site/pinterest-photographing-breakfast", 1200, 1800, "A woman photographs a breakfast bowl with her phone at a table by a window."),
  facebookFloristPhoneAndTablet: photo("site/facebook-florist-phone-and-tablet", 1200, 1800, "A smiling florist talks on her phone while holding a tablet at the shop counter."),
  facebookFloristOnPhone: photo("site/facebook-florist-on-phone", 1200, 1800, "A florist in an apron leans on the counter taking a phone call and writing notes."),
  threadsPhoneAndCoffee: photo("site/threads-phone-and-coffee", 1800, 1200, "A man in a hoodie reads his phone while holding a cup of coffee."),
  threadsPhoneOnBalcony: photo("site/threads-phone-on-balcony", 1800, 1200, "A smiling man in glasses types on his phone on a balcony beside a hammock chair."),
  blueskyLaptopAtOutdoorCafe: photo("site/bluesky-laptop-at-outdoor-cafe", 1200, 1800, "A smiling woman works on a laptop at an outdoor cafe table."),
  googleBusinessOwnersOpenSign: photo("site/google-business-owners-open-sign", 1800, 1012, "Two cafe owners smile while holding an open sign inside their cafe."),
  planningLaptopAndNotepad: photo("site/planning-laptop-and-notepad", 1800, 1200, "Top-down view of a hand on a laptop beside a phone, a pen and a notepad."),
  teamAroundLaptop: photo("site/team-around-laptop", 1800, 1200, "Four colleagues gather around a laptop in a bright office with tall windows."),
  ordersPackingBoxes: photo("site/orders-packing-boxes", 1800, 1202, "Two women pack products into cardboard boxes at a table."),
} satisfies Record<string, Media>;

/** Hero media per scheduler page (network slug from the URL). */
export const NETWORK_MEDIA: Record<string, Media> = {
  instagram: SITE.instagramPhoneTripodShoot, facebook: SITE.facebookShopOwnerOnPhone, threads: SITE.threadsHandsTypingPhone,
  tiktok: SITE.tiktokCreatorTalkingToPhone, youtube: SITE.youtubeCreatorMicRingLight, linkedin: SITE.linkedinLaptopBrightOffice,
  pinterest: SITE.pinterestPhotographingBreakfast, x: SITE.threadsPhoneAndCoffee, bluesky: SITE.blueskyLaptopOnSofa,
  mastodon: SITE.blueskyLaptopAtOutdoorCafe, "google-business": SITE.googleBusinessOpeningShop,
};

/** Hero media per audience page. */
export const AUDIENCE_MEDIA: Record<string, Media> = {
  creators: SITE.instagramCreatorSettingUpTripod, coaches: SITE.coachesHomeWorkoutFilming, "small-business": SITE.facebookFloristPhoneAndTablet,
  agencies: SITE.agenciesTeamMeeting, restaurants: SITE.restaurantsChefPlating, ecommerce: SITE.onlineShopsProductPhoto,
  "real-estate": SITE.realEstateHouseViewing,
};

/** Pools that pages draw from by a hash of their URL, so one family does not share one picture. */
export const ALTERNATIVE_POOL: Media[] = [
  SITE.instagramMountingPhoneOnTripod, SITE.tiktokCreatorNeonTripod, SITE.youtubeCreatorTalkingToCamera, SITE.linkedinPresentingToTeam,
  SITE.facebookFloristOnPhone, SITE.threadsPhoneOnBalcony, SITE.googleBusinessOwnersOpenSign, SITE.planningLaptopAndNotepad,
  SITE.teamAroundLaptop, SITE.ordersPackingBoxes,
];
export const MESSAGING_POOL: Media[] = [SITE.replyingTypingCloseup, MEDIA.handsReplying, SITE.threadsPhoneAndCoffee, SITE.threadsPhoneOnBalcony, MEDIA.replyingAtDesk];
/** Where a floating mock-up may sit over each file without covering a face, from the `facesSafeArea` notes in
 *  public/landing/site-media.json (bl = bottom-left, br = bottom-right, tl = top-left, tr = top-right). The
 *  `-card` crops share the note of their source photo. Files without a note use bottom-left. */
export type MockCorner = "bl" | "br" | "tl" | "tr";
const MOCK_CORNER: Record<string, MockCorner> = {
  "site/instagram-phone-tripod-shoot": "bl", "site/tiktok-creator-talking-to-phone": "br", "site/tiktok-group-dance-to-phone": "bl",
  "site/youtube-creator-mic-ring-light": "br", "site/linkedin-laptop-bright-office": "bl", "site/facebook-shop-owner-on-phone": "br",
  "site/threads-hands-typing-phone": "br", "site/bluesky-laptop-on-sofa": "bl", "site/google-business-opening-shop": "bl",
  "site/planning-notebook-and-laptop": "br", "site/team-sticky-note-session": "br", "site/replying-typing-closeup": "tl",
  "site/orders-packing-together": "bl", "site/coaches-home-workout-filming": "br", "site/agencies-team-meeting": "br",
  "site/restaurants-chef-plating": "bl", "site/online-shops-product-photo": "br", "site/real-estate-house-viewing": "bl",
  "site/google-business-open-sign-tall": "bl", "site/threads-texting-by-window-tall": "bl", "site/planning-at-desk-tall": "tl",
  "site/creators-talking-to-camera-tall": "tr", "site/restaurants-manager-on-phone-tall": "bl", "site/pinterest-styling-flat-lay-tall": "bl",
  "site/instagram-mounting-phone-on-tripod": "br", "site/instagram-creator-setting-up-tripod": "br", "site/tiktok-creator-neon-tripod": "bl",
  "site/youtube-creator-talking-to-camera": "br", "site/linkedin-presenting-to-team": "br", "site/pinterest-photographing-breakfast": "br",
  "site/facebook-florist-phone-and-tablet": "bl", "site/facebook-florist-on-phone": "bl", "site/threads-phone-and-coffee": "bl",
  "site/threads-phone-on-balcony": "bl", "site/bluesky-laptop-at-outdoor-cafe": "tr", "site/google-business-owners-open-sign": "bl",
  "site/planning-laptop-and-notepad": "bl", "site/team-around-laptop": "tl", "site/orders-packing-boxes": "br",
};
export const mockCorner = (m: Media): MockCorner => MOCK_CORNER[m.name.replace(/-card$/, "")] ?? "bl";

/** Portrait crops (1120x1400) of the site photos, for pages that need a picture of their own. */
const card = (m: Photo): Photo => ({ ...m, name: `${m.name}-card`, w: 1120, h: 1400 });
export const CARD = {
  instagramMountingPhoneOnTripod: card(SITE.instagramMountingPhoneOnTripod), instagramCreatorSettingUpTripod: card(SITE.instagramCreatorSettingUpTripod),
  tiktokCreatorNeonTripod: card(SITE.tiktokCreatorNeonTripod), youtubeCreatorTalkingToCamera: card(SITE.youtubeCreatorTalkingToCamera),
  pinterestPhotographingBreakfast: card(SITE.pinterestPhotographingBreakfast), facebookFloristPhoneAndTablet: card(SITE.facebookFloristPhoneAndTablet),
  facebookFloristOnPhone: card(SITE.facebookFloristOnPhone), threadsPhoneAndCoffee: card(SITE.threadsPhoneAndCoffee),
  threadsPhoneOnBalcony: card(SITE.threadsPhoneOnBalcony), blueskyLaptopAtOutdoorCafe: card(SITE.blueskyLaptopAtOutdoorCafe),
  googleBusinessOwnersOpenSign: card(SITE.googleBusinessOwnersOpenSign), planningLaptopAndNotepad: card(SITE.planningLaptopAndNotepad),
  teamAroundLaptop: card(SITE.teamAroundLaptop), ordersPackingBoxes: card(SITE.ordersPackingBoxes),
} satisfies Record<string, Photo>;

/** Hero picture per comparison page (slug before "-alternative"): one each, so the family does not repeat. */
export const ALTERNATIVE_MEDIA: Record<string, Media> = {
  agorapulse: CARD.facebookFloristOnPhone, buffer: CARD.planningLaptopAndNotepad, hootsuite: CARD.googleBusinessOwnersOpenSign,
  influence: CARD.threadsPhoneOnBalcony, later: CARD.instagramMountingPhoneOnTripod, linktree: CARD.pinterestPhotographingBreakfast,
  loomly: CARD.teamAroundLaptop, manychat: CARD.threadsPhoneAndCoffee, "meta-business-suite": CARD.facebookFloristPhoneAndTablet,
  metricool: SITE.linkedinPresentingToTeam, planoly: CARD.blueskyLaptopAtOutdoorCafe, publer: CARD.ordersPackingBoxes,
  sendible: CARD.youtubeCreatorTalkingToCamera, socialbee: CARD.tiktokCreatorNeonTripod, "sprout-social": MEDIA.agency,
  tailwind: CARD.instagramCreatorSettingUpTripod, "vista-social": MEDIA.restaurant, "zoho-social": MEDIA.onlineShop,
};

/** Hero media per free-tools hub (/tools/<network>-tools). */
export const TOOL_HUB_MEDIA: Record<string, Media> = {
  instagram: SITE.instagramCreatorSettingUpTripod, facebook: SITE.facebookFloristOnPhone, threads: SITE.threadsPhoneOnBalcony,
  tiktok: SITE.tiktokCreatorNeonTripod, x: SITE.threadsPhoneAndCoffee, youtube: SITE.youtubeCreatorTalkingToCamera,
};

export const pickFrom = (pool: Media[], seed: string): Media => pool[[...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % pool.length];
