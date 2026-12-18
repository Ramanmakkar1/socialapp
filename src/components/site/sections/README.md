# Shared section components (homepage patterns for inner pages)

Import from `@/components/site/sections` (or the single file). All are server components; the client parts
(LoopVideo, MediaBlock, AnimArt) are inside. They use the existing global classes in `src/app/landing.module.css`
(styles for the new marker classes are in the block "Shared section components"), so they work on any page that
renders inside `PublicShell` (or the homepage `main.ipSite`). Every text prop is a `ReactNode`: pass the page's own
wording unchanged. Each component renders its own `<section><div className="wrap">` (except ChecklistCards,
PillLinks and a bare ComparisonTable, which are blocks to put inside your own section).

Media: pick from `MEDIA`, `SITE`, `CARD`, `NETWORK_MEDIA`, `AUDIENCE_MEDIA`... in `@/components/site/media`.
Mocks: `@/components/home/HomeMocks` (MockWeek, MockQueue, MockThread, MockComposer, MockInbox, MockTerminal, ...).
Do not repeat a clip or a mock on one page. No cartoon art except in FinalCtaPanel.

## MediaHero
Copy left, large photo/clip right with a floating mock-up card (stacks on phones).
Props: `badge?`, `title` (h1), `lede?`, `actions?` (buttons), `emailBar?` (`true` or `{ id?, button?, placeholder?, fine? }`,
posts to /signup), `media`, `mock?`, `ratio?`, `children?`, `className?`.
```tsx
<MediaHero badge={<><span>NEW</span>Schedule posts · auto-DM on publish</>}
  title={<>Instagram scheduler that <em className="s">auto-DMs every comment</em></>}
  lede="..." emailBar={{ id: "sched-email", fine: "Free plan · no credit card" }}
  media={NETWORK_MEDIA.instagram} mock={<MockNetworkPost id="instagram" network="Instagram" kind="Reel" />} />
```

## MediaBento
Homepage "What you get" grid: two big footage tiles (media + floating mock + caption) and small mock tiles.
Props: `id?`, `eyebrow?`, `title?`, `lede?`, `big: { media, mock?, title, text?, link? }[]`,
`small?: { art?, title, text?, link?, tone?: "dark"|"mint"|"soft"|"plain"|"photo", photo? }[]`, `after?`.
Four small tiles fill a row; tones default to dark, mint, plain, soft. `link` makes the whole tile clickable.
```tsx
<MediaBento eyebrow="Features" title={<>Everything you need to <em className="s">schedule</em></>}
  big={[{ media: SITE.planningNotebookAndLaptop, mock: <MockQueue />, title: "Calendar", text: "..." },
        { media: SITE.ordersPackingTogether, mock: <MockThread />, title: "Comment to DM", text: "..." }]}
  small={[{ art: <MockComposer />, title: "AI captions", text: "..." }, { art: <MockChart />, title: "Analytics", text: "...", link: { href: "/social-media-analytics", label: "Social media analytics" } }]} />
```

## StepsPanel
Beige-to-mint panel with numbered step cards (01/02/03), mock on each, arrow connectors on desktop.
Props: `id?`, `eyebrow?`, `title?`, `lede?`, `steps: { art?, title, text?, extra? }[]`, `label?` ("Step"), `after?`.
```tsx
<StepsPanel id="how" eyebrow="How it works" title="Three steps to your first post"
  steps={[{ art: <MockConnect />, title: "Connect Instagram", text: "..." }, { art: <MockPickTime />, title: "...", text: "..." }, { art: <MockCommentToDm />, title: "...", text: "..." }]} />
```

## MediaRow
Homepage "three jobs" rows: photo/clip with a floating mock on one side, copy on the other; rows alternate.
Props: `id?`, `eyebrow?`, `title?`, `lede?`, `flip?`, `items: { media, mock?, tag?, title, text? (node or array of
paragraphs), checks? (ChecklistCards), links? (PillLinks), cta? ({href,label}: dark pill), extra?, level?: 2|3 }[]`.
Use one item for a single photo-and-text row; `level: 2` when the row title is the section heading.
```tsx
<MediaRow items={[{ media: SITE.replyingTypingCloseup, mock: <MockLeads />, level: 2,
  title: <>Schedule posts and auto-DM commenters <em className="s">from one place</em></>,
  text: <>...links in the sentence stay as they are...</>, checks: ["...", "..."],
  links: [{ href: "/pricing", label: "plans and limits" }] }]} />
```

## FootageTiles
Three tall clips with white captions (scroll-snap on phones). Props: `items: { media, caption }[]`, `label?`, `after?`.
```tsx
<FootageTiles items={[{ media: SITE.creatorsTalkingToCameraTall, caption: "Free plan" }, { media: SITE.planningAtDeskTall, caption: "..." }, { media: SITE.threadsTextingByWindowTall, caption: "..." }]} />
```

## ChecklistCards
Check lines as small white cards in an auto-fit grid. Props: `items: ReactNode[]`, `title?` (h3), `cross?` (muted
crosses, for "without" lists), `label?` (aria-label).
```tsx
<ChecklistCards title="What you need" items={["A Business or Creator account", "A Facebook Page"]} />
```

## PillLinks
Turns a run of links into one row of pill links. Anchor text and hrefs are kept exactly; the arrow is CSS (not part
of the link text). Props: `links: { href, label }[]`, `title?` ("Related", "Keep exploring"), `label?` (aria),
`center?`, `scroll?` (one sideways-scrolling row on phones), `className?`.
If a paragraph had 10-15 inline links, keep its sentence(s) as a short intro `<p>` only if you must keep the words;
otherwise group the links into PillLinks rows (one per topic) with a `title`.
```tsx
<PillLinks title="Keep exploring" center links={[{ href: "/instagram-auto-dm", label: "Instagram auto DM" }, { href: "/tools", label: "Free Instagram tools" }]} />
```

## ComparisonTable
Card-style table: sticky header, zebra rows, mint highlighted column; phones get stacked cards (StackTables in
PublicShell). Props: `columns` (first = row-label header), `rows: { label, cells: (ReactNode|boolean)[] }[]`,
`highlight?` (column index, default 1; -1 none), `caption?` (sr-only), `yes?`/`no?` words for true/false,
`note?`; with `id/eyebrow/title/lede/note` it renders as its own section, otherwise only the table block.
```tsx
<ComparisonTable id="compare" eyebrow="Compare" title="Poskoo vs Buffer" caption="Poskoo and Buffer compared"
  columns={["Feature", "Poskoo", "Buffer"]} rows={[{ label: "Comment to DM", cells: [true, false] }, { label: "Free plan", cells: ["$0", "$0"] }]} />
```

## FaqSection
Homepage FAQ: sticky intro with the help card, numbered accordion. `jsonLd` is printed unchanged (pass your existing
FAQPage object, or keep rendering your own script and omit it, never both).
Props: `id?` ("faq"), `eyebrow?` ("Questions"), `title`, `lede?`, `faqs: { q, a }[]`, `jsonLd?`, `links?`, `help?` (true), `openFirst?` (true).
```tsx
<FaqSection title="Instagram scheduler questions" faqs={faqs} jsonLd={faqJsonLd} />
```

## FinalCtaPanel
The homepage final CTA: dark panel, eyebrow, headline, line, email bar (posts to /signup), three checks, optional
login line, high-five art. Use it at the end of every page instead of a button-only CTA; keep the page's wording.
Props: `eyebrow?` ("Ready when you are"), `title`, `text?`, `button?` ("Get started free"), `checks?`
(["Free plan", "No credit card", "Official Meta API"]), `login?` (`true` or node), `inputId?` ("final-cta-email"), `after?`.
```tsx
<FinalCtaPanel title={<>Schedule your next post <em className="s">in minutes</em></>} text="Connect Instagram in one tap..." />
```
`FinalCta` in `@/components/site/FinalCta` now renders this panel too (its `title`/`text` props are unchanged).

## CodeCard (client)
Dark code card with a label bar and a Copy button, for setup snippets and API examples (adopted from WP4's kit).
Props: `label` (file name or language, also the pre's aria-label), `code` (string, shown as-is).
```tsx
<CodeCard label="claude_desktop_config.json" code={configJson} />
```

## Relation to src/components/product (WP4)
WP4 built a page-specific kit there before this folder existed. Its shared parts now live here or in HomeMocks:
FinalPanel -> FinalCtaPanel, Faq -> FaqSection, StepsPanel -> StepsPanel, MediaRow -> MediaRow, Checks -> ChecklistCards,
TallTiles -> FootageTiles, RelatedChips -> PillLinks, CodeCard -> CodeCard, ProductMocks/LeadMocks MockEngagement ->
HomeMocks. Other packages: use THIS folder and HomeMocks, not product/ (WP4's own files may keep using product/).
