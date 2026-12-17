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

/** Hero media per scheduler page (network slug from the URL). */
export const NETWORK_MEDIA: Record<string, Media> = {
  instagram: MEDIA.creatorAtHome, facebook: MEDIA.shopOwnerPhone, threads: MEDIA.handsReplying, tiktok: MEDIA.tiktokCreator,
  youtube: MEDIA.youtubeCreator, linkedin: MEDIA.planningAtDesk, pinterest: MEDIA.pinterestStylist, x: MEDIA.smilingAtPhone,
  bluesky: MEDIA.postingFromSofa, mastodon: MEDIA.replyingAtDesk,
};

/** Hero media per audience page. */
export const AUDIENCE_MEDIA: Record<string, Media> = {
  creators: MEDIA.creatorRingLight, coaches: MEDIA.coach, "small-business": MEDIA.florist, agencies: MEDIA.agency,
  restaurants: MEDIA.restaurant, ecommerce: MEDIA.onlineShop, "real-estate": MEDIA.realEstate,
};
