// Pictures and mock-ups for each network scheduler page (WP2, 2026-12-18). The copy lives in the page files;
// this file only decides what each page SHOWS, in the order of that page's features, steps and rows:
// - hero: the network's footage (NETWORK_MEDIA) with a post mock-up of that network's own type and photo;
// - big: footage behind the first one or two feature tiles; featureMocks: one mock-up per feature;
// - stepMocks: one per step; rows/rowMocks: photo and mock-up per copy row; tall: three tall footage tiles.
// Within a page no clip, photo or mock-up is used twice.
import type { ReactNode } from "react";
import { MockComposer, MockConnect, MockWeek } from "@/components/home/HomeMocks";
import { MEDIA, NETWORK_MEDIA, SITE, type Media } from "@/components/site/media";
import { NetChannels, NetDetails, NetFormats, NetLimit, NetLink, NetMedia, NetOptions, NetPickTime, NetPlaces, NetPost, NetSignIn, NetStatus, type NetMock } from "./SchedulerMocks";

export type NetworkKey = "facebook" | "threads" | "tiktok" | "youtube" | "linkedin" | "pinterest" | "x" | "bluesky" | "mastodon" | "google-business";

export type NetworkVisual = {
  net: NetMock;
  hero: Media;
  heroMock: ReactNode;
  big: Media[];
  featureMocks: ReactNode[];
  stepMocks: ReactNode[];
  rows: Media[];
  rowMocks: (ReactNode | undefined)[];
  tall: Media[];
};

const IG: [string, string] = ["instagram", "Instagram"];
const FB: [string, string] = ["facebook", "Facebook Pages"];
const TH: [string, string] = ["threads", "Threads"];

function visual(net: NetMock, rest: Omit<NetworkVisual, "net" | "heroMock" | "hero"> & { hero?: Media }): NetworkVisual {
  return { net, hero: rest.hero ?? NETWORK_MEDIA[net.id], heroMock: <NetPost net={net} />, ...rest };
}

const facebook: NetMock = { id: "facebook", name: "Facebook Pages", kind: "Post", photo: "site/facebook-florist-phone-and-tablet-card" };
const threads: NetMock = { id: "threads", name: "Threads", kind: "Thread" };
const tiktok: NetMock = { id: "tiktok", name: "TikTok", kind: "Video", photo: "net-tiktok" };
const youtube: NetMock = { id: "youtube", name: "YouTube", kind: "Short", photo: "net-youtube" };
const linkedin: NetMock = { id: "linkedin", name: "LinkedIn", kind: "Post", photo: "team-at-laptop" };
const pinterest: NetMock = { id: "pinterest", name: "Pinterest", kind: "Pin", photo: "net-pinterest" };
const x: NetMock = { id: "x", name: "X", kind: "Post" };
const bluesky: NetMock = { id: "bluesky", name: "Bluesky", kind: "Post" };
const mastodon: NetMock = { id: "mastodon", name: "Mastodon", kind: "Post" };
const google: NetMock = { id: "google", name: "Google Business Profile", kind: "Offer", photo: "site/facebook-florist-on-phone-card" };

export const NETWORK_VISUALS: Record<NetworkKey, NetworkVisual> = {
  facebook: visual(facebook, {
    big: [MEDIA.shopOwnerPhone],
    featureMocks: [
      <NetFormats key="f" net={facebook} formats={[["Text update", "Words only"], ["One photo", "JPG or PNG link"], ["Album", "2–10 photos"], ["Video", "One .mp4 link"]]} />,
      <MockWeek key="w" lead="facebook" />,
      <NetChannels key="c" net={facebook} others={[IG, TH]} />,
    ],
    stepMocks: [<NetSignIn key="1" net={facebook} method="Meta login" />, <NetPickTime key="2" net={facebook} kinds={["Photo album", "Video"]} />, <NetStatus key="3" net={facebook} />],
    rows: [SITE.ordersPackingBoxes],
    rowMocks: [],
    tall: [SITE.restaurantsManagerOnPhoneTall, MEDIA.friendsOnPhones, SITE.pinterestStylingFlatLayTall],
  }),
  threads: visual(threads, {
    big: [SITE.threadsPhoneAndCoffee, MEDIA.handsReplying],
    featureMocks: [
      <NetFormats key="f" net={threads} formats={[["Text", "Up to 500 characters"], ["One image", "Public image link"], ["One video", "Public video link"]]} />,
      <MockWeek key="w" lead="threads" />,
      <NetChannels key="c" net={threads} others={[IG, FB]} />,
      <NetStatus key="s" net={threads} variant="retry" />,
    ],
    stepMocks: [<NetSignIn key="1" net={threads} method="Meta login" />, <NetPickTime key="2" net={threads} kinds={["Thread", "Image post"]} />, <NetStatus key="3" net={threads} />],
    rows: [SITE.threadsPhoneOnBalcony],
    rowMocks: [],
    tall: [SITE.threadsTextingByWindowTall, MEDIA.friendsOnPhones, SITE.creatorsTalkingToCameraTall],
  }),
  tiktok: visual(tiktok, {
    big: [SITE.tiktokGroupDanceToPhone, SITE.tiktokCreatorNeonTripod],
    featureMocks: [
      <NetFormats key="f" net={tiktok} formats={[["Video", "One MP4 or MOV"], ["Photo post", "Up to 35 photos"]]} />,
      <NetOptions key="v" net={tiktok} title="Video file" rows={[["Format", "MP4"], ["Length", "0:42"], ["Size", "180 MB"]]} />,
      <NetOptions key="o" net={tiktok} title="Who can see" rows={[["Visibility", "Everyone"], ["Comments", "on"], ["Duet", "on"], ["Stitch", "on"]]} />,
      <NetChannels key="c" net={tiktok} others={[IG, TH]} />,
    ],
    stepMocks: [<NetSignIn key="1" net={tiktok} method="TikTok login" />, <NetMedia key="2" net={tiktok} photos={["net-tiktok", "photo-creator", "photo-coach"]} count="3 photos" />, <NetPickTime key="3" net={tiktok} kinds={["Video", "Photo post"]} />],
    rows: [MEDIA.creatorAtHome],
    rowMocks: [],
    tall: [MEDIA.creatorKitchen, MEDIA.friendsOnPhones, SITE.creatorsTalkingToCameraTall],
  }),
  youtube: visual(youtube, {
    big: [SITE.youtubeCreatorTalkingToCamera, MEDIA.creatorAtHome],
    featureMocks: [
      <MockConnect key="c" />,
      <NetDetails key="d" net={youtube} fields={[["Title", "Spring lookbook in 60 seconds"], ["Description", "Three new colours, same soft cotton."], ["Tags", "lookbook, spring, cotton"]]} />,
      <NetFormats key="f" net={youtube} formats={[["Video", "Public, unlisted or private"], ["Short", "#Short marker added"]]} />,
      <NetStatus key="s" net={youtube} variant="retry" />,
    ],
    stepMocks: [
      <NetSignIn key="1" net={youtube} method="Google sign-in" />,
      <MockComposer key="2" />,
      <NetOptions key="3" net={youtube} title="Privacy" rows={[["Visibility", "Unlisted"], ["Short", "on"]]} />,
      <NetPickTime key="4" net={youtube} kinds={["Video", "Short"]} />,
    ],
    rows: [MEDIA.postingFromSofa, SITE.planningLaptopAndNotepad],
    rowMocks: [undefined, <MockWeek key="w" lead="youtube" />],
    tall: [SITE.creatorsTalkingToCameraTall, SITE.planningAtDeskTall, MEDIA.creatorKitchen],
  }),
  linkedin: visual(linkedin, {
    big: [SITE.linkedinPresentingToTeam, SITE.agenciesTeamMeeting],
    featureMocks: [
      <NetPlaces key="p" net={linkedin} title="Publish as" places={["Your profile", "Company page"]} />,
      <NetMedia key="m" net={linkedin} photos={["photo-agency", "site/team-around-laptop-card", "site/planning-laptop-and-notepad-card", "photo-coach"]} count="4 of 20 images" />,
      <MockWeek key="w" lead="linkedin" />,
      <NetStatus key="s" net={linkedin} variant="retry" />,
    ],
    stepMocks: [<NetSignIn key="1" net={linkedin} method="LinkedIn sign-in" />, <NetPickTime key="2" net={linkedin} kinds={["Text post", "Image post"]} />, <NetStatus key="3" net={linkedin} />],
    rows: [SITE.teamAroundLaptop],
    rowMocks: [],
    tall: [SITE.planningAtDeskTall, SITE.threadsTextingByWindowTall, MEDIA.friendsOnPhones],
  }),
  pinterest: visual(pinterest, {
    big: [SITE.onlineShopsProductPhoto, SITE.restaurantsChefPlating],
    featureMocks: [
      <NetPlaces key="b" net={pinterest} title="Board" places={["Spring recipes", "Home ideas", "Shop the look"]} />,
      <NetDetails key="d" net={pinterest} fields={[["Title", "Five-minute breakfast bowl"], ["Description", "Oats, berries and a spoon of honey."]]} />,
      <NetLink key="l" net={pinterest} photo="photo-restaurant" url="https://example.com/recipe" />,
      <NetMedia key="m" net={pinterest} photos={["photo-online-shop", "photo-shop-owner", "site/orders-packing-boxes-card"]} count="3 of 5 images" />,
    ],
    stepMocks: [<NetSignIn key="1" net={pinterest} method="Pinterest login" />, <NetPickTime key="2" net={pinterest} kinds={["Pin", "Carousel Pin"]} />, <NetStatus key="3" net={pinterest} />],
    rows: [MEDIA.baker, SITE.planningLaptopAndNotepad],
    rowMocks: [undefined, <NetChannels key="c" net={pinterest} others={[IG]} />],
    tall: [SITE.pinterestStylingFlatLayTall, MEDIA.creatorKitchen, MEDIA.barista],
  }),
  x: visual(x, {
    big: [MEDIA.smilingAtPhone, SITE.replyingTypingCloseup],
    featureMocks: [
      <MockComposer key="t" />,
      <NetMedia key="m" net={x} photos={["photo-creator", "photo-shop-owner", "photo-restaurant", "photo-online-shop"]} count="4 of 4 images" />,
      <NetFormats key="v" net={x} formats={[["One video", "Up to 512 MB"], ["Images", "Up to 4, 5 MB each"]]} />,
      <NetStatus key="s" net={x} variant="retry" />,
    ],
    stepMocks: [<NetSignIn key="1" net={x} method="X sign-in" />, <NetPickTime key="2" net={x} kinds={["Post", "Post with video"]} />, <NetStatus key="3" net={x} />],
    rows: [MEDIA.replyingAtDesk, SITE.threadsPhoneOnBalcony],
    rowMocks: [undefined, <NetChannels key="c" net={x} others={[IG]} />],
    tall: [SITE.threadsTextingByWindowTall, MEDIA.friendsOnPhones, SITE.planningAtDeskTall],
  }),
  bluesky: visual(bluesky, {
    big: [SITE.blueskyLaptopAtOutdoorCafe, MEDIA.postingFromSofa],
    featureMocks: [
      <NetOptions key="o" net={bluesky} title="Connect" rows={[["Handle", "@you.bsky.social"], ["App password", "••••-••••"]]} />,
      <NetMedia key="m" net={bluesky} photos={["photo-creator", "photo-restaurant", "photo-online-shop", "photo-coach"]} count="4 of 4 images" />,
      <NetLink key="l" net={bluesky} photo="photo-shop-owner" url="https://example.com/spring" />,
      <NetStatus key="s" net={bluesky} variant="retry" />,
    ],
    stepMocks: [
      <NetDetails key="1" net={bluesky} fields={[["App password name", "Poskoo"], ["App password", "xxxx-xxxx-xxxx-xxxx"]]} />,
      <NetSignIn key="2" net={bluesky} method="App password" />,
      <NetPickTime key="3" net={bluesky} kinds={["Post", "Post with images"]} />,
    ],
    rows: [SITE.planningLaptopAndNotepad, SITE.threadsPhoneOnBalcony],
    rowMocks: [undefined, <NetChannels key="c" net={bluesky} others={[IG, TH]} />],
    tall: [SITE.threadsTextingByWindowTall, SITE.creatorsTalkingToCameraTall, MEDIA.barista],
  }),
  mastodon: visual(mastodon, {
    big: [SITE.teamStickyNoteSession, MEDIA.handsReplying],
    featureMocks: [
      <NetPlaces key="p" net={mastodon} title="Server" places={["mastodon.social", "fosstodon.org", "your.server"]} />,
      <NetLimit key="l" net={mastodon} used="412" limit="500" />,
      <NetFormats key="f" net={mastodon} formats={[["Images", "Up to 4, 16 MB each"], ["Video", "MP4 or MOV, up to 99 MB"]]} />,
      <NetStatus key="s" net={mastodon} variant="retry" />,
    ],
    stepMocks: [
      <NetDetails key="1" net={mastodon} fields={[["Your server", "mastodon.social"]]} />,
      <NetSignIn key="2" net={mastodon} method="OAuth" />,
      <NetPickTime key="3" net={mastodon} kinds={["Post", "Post with video"]} />,
    ],
    rows: [MEDIA.replyingAtDesk, SITE.planningNotebookAndLaptop],
    rowMocks: [undefined, <MockWeek key="w" lead="mastodon" />],
    tall: [MEDIA.friendsOnPhones, SITE.planningAtDeskTall, SITE.restaurantsManagerOnPhoneTall],
  }),
  "google-business": visual(google, {
    hero: NETWORK_MEDIA["google-business"],
    big: [SITE.googleBusinessOwnersOpenSign, SITE.restaurantsChefPlating],
    featureMocks: [
      <NetFormats key="f" net={google} formats={[["What's new", "An update"], ["Offer", "Coupon code and redeem link"], ["Event", "Start and end dates"]]} />,
      <NetOptions key="b" net={google} title="Button" rows={[["Button", "Book"], ["Link", "https://example.com"]]} />,
      <NetLimit key="l" net={google} used="640" limit="1,500" />,
      <NetPlaces key="p" net={google} title="Location" places={["High Street cafe", "Market Square"]} />,
      <NetStatus key="s" net={google} variant="retry" />,
    ],
    stepMocks: [
      <NetSignIn key="1" net={google} method="Google sign-in" />,
      <NetDetails key="2" net={google} fields={[["Location", "High Street cafe"]]} />,
      <NetMedia key="3" net={google} photos={["photo-restaurant"]} count="1 photo" />,
      <NetPickTime key="4" net={google} kinds={["Offer", "Event"]} />,
    ],
    rows: [MEDIA.florist, SITE.ordersPackingBoxes],
    rowMocks: [undefined, <MockWeek key="w" />],
    tall: [SITE.googleBusinessOpenSignTall, SITE.restaurantsManagerOnPhoneTall, MEDIA.barista],
  }),
};
