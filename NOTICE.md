# Notice

Poskoo is free software, licensed under the GNU Affero General Public License v3.0 (see `LICENSE`).
Copyright (C) 2026 Town Media Labs.

## Third-party work

Poskoo includes or adapts work from these AGPL-3.0 projects. Thank you to their authors.

- **Postiz** (https://github.com/gitroomhq/postiz-app), AGPL-3.0, Copyright (C) Gitroom.
  The per-network publish error mappings in `src/lib/publishErrors.ts` are adapted from Postiz's
  social providers (`handleErrors`). The Medium, Lemmy and Moltbook adapters
  (`src/lib/networks/moreTokens.ts`) and the Reddit, Dribbble, VK, Kick, Whop, MeWe and TikTok
  Business adapters (`src/lib/networks/moreApps.ts`) are adapted from the matching Postiz providers.
- **TryPost** (https://github.com/trypostit/trypost), AGPL-3.0.
  The in-app dashboard layout and colour palette are inspired by TryPost's interface (no code copied).

- Homepage hero video: Pexels video 8126231 (Pexels licence). Files: `public/landing/hero-people.mp4`,
  `public/landing/hero-people-poster.webp`.
- Homepage photos: Pexels photos (Pexels licence), cropped. Files in `public/landing/photos/`:
  `photo-creator.webp` (Pexels photo 13929353), `photo-coach.webp` (6551439), `photo-shop-owner.webp` (5410096),
  `photo-agency.webp` (7212926), `photo-restaurant.webp` (6612701), `photo-online-shop.webp` (6995108),
  `photo-real-estate.webp` (7641856), `replying-at-desk.webp` (8367843), `team-at-laptop.webp` (6147022), `net-youtube.webp` (39219438), `net-pinterest.webp` (7667453),
  `net-tiktok.webp` (8360441), `baker-boxing-order.webp` (8902305)
  (each at https://www.pexels.com/photo/<id>/). The people shown are stock models, not Poskoo customers.
- Homepage background clips (Pexels licence; trimmed, resized and looped forwards then backwards; posters are
  their first frames; each has a smaller `-sm` rendition for phones). Files in `public/landing/video/`:
  `creator-filming-at-home` = Pexels video 7514448, `hands-replying-on-phone` = 7278611,
  `friends-on-phones` = 7128627, `barista-at-work` = 13736688, `planning-at-desk` = 8512948,
  `smiling-at-phone` = 7426672, `shop-owner-pleased-phone` = 4391503, `packing-orders-laptop` = 7855150,
  `posting-from-sofa` = 7570665, `creator-filming-kitchen` = 12691879
  (each at https://www.pexels.com/video/<id>/).
- Inner-page clips and photos (Pexels licence; trimmed, resized, looped; each clip has a `-sm` rendition and a
  `-poster.webp`). Files in `public/landing/video/site/` and `public/landing/photos/site/`, with their Pexels ids
  (full list with URLs in `public/landing/site-media.json`):
  `instagram-phone-tripod-shoot` = 7480517, `tiktok-creator-talking-to-phone` = 7677195,
  `tiktok-group-dance-to-phone` = 8368665, `youtube-creator-mic-ring-light` = 6617464,
  `linkedin-laptop-bright-office` = 7710924, `facebook-shop-owner-on-phone` = 6023470,
  `threads-hands-typing-phone` = 8142388, `bluesky-laptop-on-sofa` = 8090898,
  `google-business-opening-shop` = 8465746, `planning-notebook-and-laptop` = 7393794,
  `team-sticky-note-session` = 7683084, `replying-typing-closeup` = 6963836,
  `orders-packing-together` = 7287926, `coaches-home-workout-filming` = 8171421,
  `agencies-team-meeting` = 6563906, `restaurants-chef-plating` = 19905887,
  `online-shops-product-photo` = 7308106, `real-estate-house-viewing` = 7348146,
  `google-business-open-sign-tall` = 6201679, `threads-texting-by-window-tall` = 6000606,
  `planning-at-desk-tall` = 7596680, `creators-talking-to-camera-tall` = 4994156,
  `restaurants-manager-on-phone-tall` = 6602230, `pinterest-styling-flat-lay-tall` = 3626537,
  `instagram-mounting-phone-on-tripod` = 6954104, `instagram-creator-setting-up-tripod` = 7514812,
  `tiktok-creator-neon-tripod` = 7676488, `youtube-creator-talking-to-camera` = 36730142,
  `linkedin-presenting-to-team` = 8424484, `pinterest-photographing-breakfast` = 7791104,
  `facebook-florist-phone-and-tablet` = 3932728, `facebook-florist-on-phone` = 5414327,
  `threads-phone-and-coffee` = 8217363, `threads-phone-on-balcony` = 27086529,
  `bluesky-laptop-at-outdoor-cafe` = 6280572, `google-business-owners-open-sign` = 39910843,
  `planning-laptop-and-notepad` = 4195501, `team-around-laptop` = 3865639, `orders-packing-boxes` = 7674983.
- Final call-to-action panel photos (Pexels licence; cropped, resized, WebP) in `public/landing/photos/site/`:
  `cta-high-five-at-laptop` = Pexels photo 3866352 (https://www.pexels.com/photo/3866352/),
  `cta-friends-smiling-at-phone` = Pexels photo 9049690 (https://www.pexels.com/photo/9049690/).
- Homepage fonts: Outfit and Lexend (SIL Open Font Licence 1.1), loaded through `next/font/google`.

Other dependencies keep their own licences (see `package.json` and `node_modules/*/LICENSE`).
