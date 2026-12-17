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
- Homepage fonts: Outfit and Lexend (SIL Open Font Licence 1.1), loaded through `next/font/google`.

Other dependencies keep their own licences (see `package.json` and `node_modules/*/LICENSE`).
