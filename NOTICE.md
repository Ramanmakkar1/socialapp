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
- Homepage "Who it's for" pictures and the "Sound familiar?" picture: generated images (no third-party
  rights; not real people). Files in `public/landing/photos/`: `portrait-creator-v2.webp`,
  `portrait-coach-v2.webp`, `portrait-shop-owner-v2.webp`, `portrait-agency-v2.webp`, `replying-by-hand.webp`.
- Homepage fonts: Outfit and Lexend (SIL Open Font Licence 1.1), loaded through `next/font/google`.

Other dependencies keep their own licences (see `package.json` and `node_modules/*/LICENSE`).
