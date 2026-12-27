# Instructions for AI workers
Read PROJECT-PLAN.md first. Build in phase order. Keep changes small and match the existing design (tokens in src/app/globals.css, components styled like src/app/page.tsx).
Never commit secrets or .env files. Never add payment code before Phase 4. poskoo.com is LIVE IN SEARCH (Raman launched it 2026-11-12): public pages must stay "index, follow". Never add site-wide noindex, never change BRAND.indexable / NEXT_PUBLIC_SITE_INDEXABLE logic, and never edit tests to expect noindex on poskoo.com. Only /app, auth and checkout pages are noindex. The old staging host socialapp.splitforms.com stays noindex. Search Console's "Excluded by noindex" list is stale (Google crawled during a 2026-11-14 mistake): judge a page by its live <meta name="robots">, never drop pages from the sitemap because of that report.
Check only the files you changed: `npx eslint <files>`. Do not run builds or dev servers.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
