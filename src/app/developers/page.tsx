import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { ldJson } from "@/lib/tool-schema";
import PublicShell from "@/components/PublicShell";
import s from "@/components/site.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { SITE } from "@/components/site/media";
import { Toc, type TocItem } from "@/components/help/HelpArticle";
import { CodeCard } from "@/components/help/CodeCard";
import { MockTerminal } from "@/components/help/DevMocks";
import { SiteCta } from "@/components/help/SiteCta";
import h from "@/components/help/help.module.css";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { IDEMPOTENCY_TTL_MS, JSON_BODY_MAX_BYTES, PAGE_DEFAULT_LIMIT, PAGE_MAX_LIMIT, REST_IP_LIMIT_PER_MINUTE, REST_KEY_LIMIT_PER_MINUTE } from "@/lib/restApi";

const description =
  "Connect Claude, ChatGPT and other AI assistants to Poskoo with the MCP server at /api/mcp. Draft and schedule posts, manage Auto-DMs and read analytics.";

// The AI campaign tool is listed as available only when AI is switched on (runtime env, so the
// page regenerates in the background like the home page's pricing cards).
export const revalidate = 600;

export const metadata: Metadata = withSocial({
  title: { absolute: "Poskoo API and MCP Server: Let AI Assistants Schedule Posts" },
  description,
  alternates: { canonical: "/developers" },
});

const MCP_URL = `${BRAND.url}/api/mcp`;

const tools = [
  {
    name: "list_channels",
    text: "The channels connected to your account (Instagram, Facebook, Threads, YouTube, LinkedIn, X, Bluesky, Mastodon and more) and their status.",
  },
  {
    name: "list_posts",
    text: "Your drafts, scheduled and published posts, newest first, with an optional status filter.",
  },
  {
    name: "create_post",
    text: "Create a post for one or more channels: caption, per-network captions, up to 10 image or video links (carousels), and a time or “next slot” from your channel schedules.",
  },
  {
    name: "update_post",
    text: "Change the caption, channels, media or time of a post that hasn't started publishing. With a publishing key it can also approve (schedule) a draft.",
  },
  {
    name: "delete_post",
    text: "Delete a draft, scheduled or failed post. Published posts are never deleted.",
  },
  {
    name: "get_post_status",
    text: "Where a post stands on each network: pending, publishing, published or failed, with the error message if one failed.",
  },
  {
    name: "add_idea",
    text: "Save a post idea to your Poskoo ideas board.",
  },
  {
    name: "list_contacts",
    text: "The people your Auto-DMs captured: username, email or phone if they shared it, and which automation found them.",
  },
  {
    name: "create_dm_rule",
    text: "Set up a comment-to-DM automation: keywords, the DM text, a link, and optional email or follow gates.",
  },
  {
    name: "create_campaign_from_brief",
    text: "Give a goal, offer, dates and channels; Poskoo's AI drafts the whole campaign on your calendar at good times, with captions tailored per network.",
    ai: true,
  },
  {
    name: "get_analytics_summary",
    text: "Reach, likes, comments and saves for your published posts over the last 7, 30 or 90 days.",
  },
];

const webhookEvents = [
  { name: "post.published", text: "A post went live on one network. One event per network and account." },
  { name: "post.failed", text: "A post failed on one network for good (after automatic retries), with the error and its kind." },
  { name: "contact.captured", text: "An Auto-DM found a new contact, or a contact shared an email or phone number." },
  { name: "approval.requested", text: "A team member sent a post for approval." },
  { name: "webhook.test", text: "Sent by the “Send test” button in Settings." },
];

const webhookExample = JSON.stringify(
  {
    id: "evt_8f2c1d0a9b7e6f5a4c3b2a1d",
    type: "post.published",
    created_at: "2026-11-29T15:04:05.000Z",
    workspace_id: "6b1f0c9e-2d4a-4e8b-9c7d-1a2b3c4d5e6f",
    data: {
      post_id: "0d9c8b7a-6f5e-4d3c-2b1a-0f9e8d7c6b5a",
      target_id: "1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d",
      network: "instagram",
      account_username: "yourbrand",
      remote_id: "17890000000000000",
      url: null,
      caption_excerpt: "Our winter sale starts today…",
      scheduled_at: "2026-11-29T15:00:00.000Z",
      published_at: "2026-11-29T15:04:03.000Z",
    },
  },
  null,
  2,
);

const verifySnippet = `import { createHmac, timingSafeEqual } from "node:crypto";

// rawBody: the exact request body as a string (read it before JSON.parse).
function verifyPoskoo(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false; // 5-minute window
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest();
  const given = Buffer.from(parts.v1 ?? "", "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// verifyPoskoo(body, req.headers["poskoo-signature"], process.env.POSKOO_WEBHOOK_SECRET)`;

// ---- REST API (src/app/api/v1, described in full by /api/v1/openapi.json) ----
const REST_URL = `${BRAND.url}/api/v1`;
const AUTH = `-H "Authorization: Bearer poskoo_YOUR_API_KEY"`;
const pretty = (value: unknown) => JSON.stringify(value, null, 2);

const examplePost = {
  id: "0d9c8b7a-6f5e-4d3c-2b1a-0f9e8d7c6b5a",
  status: "scheduled",
  caption: "Our winter sale starts today",
  scheduledAt: "2026-12-20T09:00:00.000Z",
  createdAt: "2026-12-17T10:12:00.000Z",
  updatedAt: "2026-12-17T10:12:00.000Z",
  firstComment: null,
  tags: ["winter-sale"],
  instagramFormat: "feed",
  media: [{ type: "image", url: "https://example.com/sale.jpg", alt: null }],
};
const exampleTarget = {
  id: "1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d",
  network: "instagram",
  channelId: null,
  status: "pending",
  captionOverride: null,
  options: null,
  remotePostId: null,
  remoteUrl: null,
  publishedAt: null,
  error: null,
  warning: null,
  attempts: 0,
  nextRetryAt: null,
};
const exampleAsset = {
  id: "7c6b5a4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d",
  name: "sale.jpg",
  kind: "image",
  mime: "image/jpeg",
  bytes: 284113,
  width: 1080,
  height: 1350,
  durationSec: null,
  alt: "",
  url: `${BRAND.url}/api/media/…/….jpg?exp=…&sig=…`,
  thumbUrl: null,
  createdAt: "2026-12-17T10:10:00.000Z",
};
const examplePage = { limit: PAGE_DEFAULT_LIMIT, offset: 0, hasMore: false, nextOffset: null };

const restEndpoints: { method: string; path: string; text: string; curl: string; response: string }[] = [
  {
    method: "GET",
    path: "/me",
    text: "Who the key belongs to, the workspace, the plan and whether the key can publish.",
    curl: `curl ${REST_URL}/me \\\n  ${AUTH}`,
    response: pretty({
      user: { id: "6b1f0c9e-2d4a-4e8b-9c7d-1a2b3c4d5e6f", email: "you@example.com", name: "You" },
      workspace: { id: "6b1f0c9e-2d4a-4e8b-9c7d-1a2b3c4d5e6f", name: "You" },
      plan: "Free",
      key: { canPublish: false, mode: "draft_only" },
    }),
  },
  {
    method: "GET",
    path: "/channels",
    text: "Your connected accounts. needsReconnect is true when a channel has to be connected again in Settings before it can post.",
    curl: `curl ${REST_URL}/channels \\\n  ${AUTH}`,
    response: pretty({
      data: [
        { id: "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b", network: "instagram", name: "yourbrand", handle: "yourbrand", status: "active", needsReconnect: false, connectedAt: "2026-11-20T08:00:00.000Z" },
      ],
    }),
  },
  {
    method: "GET",
    path: "/channels/{id}/next-slot",
    text: "The next slot of the posting schedule for that channel's network. nextSlot is null when the network has no schedule yet.",
    curl: `curl ${REST_URL}/channels/9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b/next-slot \\\n  ${AUTH}`,
    response: pretty({ channelId: "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b", network: "instagram", nextSlot: "2026-12-18T09:00:00.000Z" }),
  },
  {
    method: "GET",
    path: "/posts",
    text: "Your posts, newest first. Filters: status, from and to (a date or ISO time), channel (a channel id), network and tag.",
    curl: `curl "${REST_URL}/posts?status=scheduled&from=2026-12-01&tag=winter-sale&limit=20" \\\n  ${AUTH}`,
    response: pretty({ data: [{ ...examplePost, networks: ["instagram", "threads"] }], pagination: examplePage }),
  },
  {
    method: "POST",
    path: "/posts",
    text: "Create a post. mode is draft, schedule (with scheduledAt), queue (the next free slot of your posting schedule) or now. media takes up to 10 https links or library assets ({ \"assetId\": \"…\" }). Also accepted: accounts (exact channels per network), captions (per-network text), firstComment, tags, networkOptions, youtube and instagramFormat. With a draft-only key the post is saved as a draft and the reply has draftOnly: true.",
    curl: `curl -X POST ${REST_URL}/posts \\\n  ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: winter-sale-1" \\\n  -d '{\n    "caption": "Our winter sale starts today",\n    "networks": ["instagram", "threads"],\n    "captions": { "threads": "Winter sale: now on" },\n    "media": ["https://example.com/sale.jpg"],\n    "tags": ["winter-sale"],\n    "mode": "schedule",\n    "scheduledAt": "2026-12-20T09:00:00Z"\n  }'`,
    response: pretty({ ...examplePost, targets: [exampleTarget, { ...exampleTarget, id: "2b3c4d5e-6f7a-4b9c-8d0e-1f2a3b4c5d6e", network: "threads", captionOverride: "Winter sale: now on" }], requestedMode: "schedule", draftOnly: false, needsApproval: false }),
  },
  {
    method: "GET",
    path: "/posts/{id}",
    text: "One post with the status of each network it goes to (pending, retrying, publishing, published or failed), the network's post id once published, and the error if one failed.",
    curl: `curl ${REST_URL}/posts/0d9c8b7a-6f5e-4d3c-2b1a-0f9e8d7c6b5a \\\n  ${AUTH}`,
    response: pretty({
      ...examplePost,
      status: "published",
      targets: [{ ...exampleTarget, status: "published", remotePostId: "17890000000000000", publishedAt: "2026-12-20T09:00:04.000Z", attempts: 1 }],
    }),
  },
  {
    method: "PATCH",
    path: "/posts/{id}",
    text: "Change a draft or a scheduled post that has not started publishing. Send only the fields to change (the same fields as creating a post). A post that is publishing or published answers 409.",
    curl: `curl -X PATCH ${REST_URL}/posts/0d9c8b7a-6f5e-4d3c-2b1a-0f9e8d7c6b5a \\\n  ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -d '{ "caption": "Winter sale: last day", "scheduledAt": "2026-12-21T09:00:00Z" }'`,
    response: pretty({ ...examplePost, caption: "Winter sale: last day", scheduledAt: "2026-12-21T09:00:00.000Z", targets: [exampleTarget] }),
  },
  {
    method: "DELETE",
    path: "/posts/{id}",
    text: "Delete a draft, scheduled or failed post. Published posts are never deleted.",
    curl: `curl -X DELETE ${REST_URL}/posts/0d9c8b7a-6f5e-4d3c-2b1a-0f9e8d7c6b5a \\\n  ${AUTH}`,
    response: pretty({ id: "0d9c8b7a-6f5e-4d3c-2b1a-0f9e8d7c6b5a", deleted: true }),
  },
  {
    method: "GET",
    path: "/media",
    text: "Your media library, newest first. Filters: query (file name or alt text) and kind (image or video).",
    curl: `curl "${REST_URL}/media?kind=image&limit=20" \\\n  ${AUTH}`,
    response: pretty({ data: [exampleAsset], pagination: examplePage }),
  },
  {
    method: "POST",
    path: "/media",
    text: "Upload one JPG, PNG, MP4 or MOV file as the request body (or as multipart/form-data with a file field, up to 100 MB). Your plan's file-size and storage limits apply, exactly as in the app.",
    curl: `curl -X POST ${REST_URL}/media \\\n  ${AUTH} \\\n  -H "Content-Type: image/jpeg" \\\n  -H "X-File-Name: sale.jpg" \\\n  --data-binary @sale.jpg`,
    response: pretty(exampleAsset),
  },
  {
    method: "POST",
    path: "/media/from-url",
    text: "Import a public https image or video into your library. Poskoo downloads it under the same limits as an upload; links to private or internal addresses are refused.",
    curl: `curl -X POST ${REST_URL}/media/from-url \\\n  ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -d '{ "url": "https://example.com/sale.jpg" }'`,
    response: pretty(exampleAsset),
  },
  {
    method: "GET",
    path: "/analytics/summary",
    text: "Reach, likes, comments and saves for your published posts over the last 7, 30 (default) or 90 days.",
    curl: `curl "${REST_URL}/analytics/summary?days=30" \\\n  ${AUTH}`,
    response: pretty({
      days: 30,
      publishedPosts: 12,
      totalReach: 48210,
      totalImpressions: 61344,
      totalLikes: 2310,
      totalComments: 184,
      totalSaves: 96,
      topPosts: [{ caption: "Our winter sale starts today", reach: 9120, likes: 512, comments: 44 }],
    }),
  },
  {
    method: "GET",
    path: "/contacts",
    text: "The people your Auto-DMs captured, most recently active first. Filters: search (username, name, email or phone) and withEmail=true.",
    curl: `curl "${REST_URL}/contacts?withEmail=true&limit=50" \\\n  ${AUTH}`,
    response: pretty({
      data: [
        { id: "3c4d5e6f-7a8b-4c0d-9e1f-2a3b4c5d6e7f", username: "a_customer", name: "A Customer", email: "customer@example.com", phone: null, tags: [], automation: "Winter sale guide", firstSeen: "2026-12-10T14:03:00.000Z", lastSeen: "2026-12-16T18:40:00.000Z" },
      ],
      pagination: { ...examplePage, limit: 50 },
    }),
  },
];

const restErrorExample = pretty({ error: { code: "invalid_request", message: "limit must be a whole number from 1 to 100." } });

const restErrorCodes = [
  { status: "400", code: "invalid_request, invalid_json", text: "The request is not valid: a missing or wrong field, a bad filter or page size, or a body that is not JSON." },
  { status: "401", code: "unauthorized", text: "The API key is missing, wrong or revoked." },
  { status: "403", code: "publish_not_allowed", text: "A draft-only key tried to change a scheduled post or to schedule one." },
  { status: "404", code: "not_found", text: "No such post or channel in your account." },
  { status: "409", code: "conflict", text: "The post is publishing or published, so it can't be changed or deleted." },
  { status: "413", code: "payload_too_large", text: "The body or file is too big, or your media library is full." },
  { status: "422", code: "unprocessable, idempotency_key_reused", text: "A Poskoo rule refused the post (the message says which, in the same words as the app), or an Idempotency-Key was reused with a different body." },
  { status: "429", code: "rate_limited", text: "Too many requests. Wait for the seconds in the Retry-After header." },
];

const collectionJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: "Poskoo developers",
  url: `${BRAND.canonicalUrl}/developers`,
  description,
};

const toc: TocItem[] = [
  { id: "api-key", label: "Get your API key" },
  { id: "connect", label: "Connect to Claude / ChatGPT" },
  { id: "tools", label: "What the assistant can do" },
  { id: "rest-api", label: "REST API" },
  { id: "endpoints", label: "Endpoints" },
  { id: "webhooks", label: "Webhooks" },
  { id: "your-data", label: "Your data" },
  { id: "guides", label: "Setup for your assistant" },
  { id: "source-code", label: "Open source" },
];

const mcpConfig = JSON.stringify(
  {
    mcpServers: {
      poskoo: {
        url: MCP_URL,
        headers: { Authorization: "Bearer poskoo_YOUR_API_KEY" },
      },
    },
  },
  null,
  2,
);

const assistantGuides = [
  { href: "/schedule-posts-with-chatgpt", label: "Schedule posts with ChatGPT" },
  { href: "/schedule-posts-with-claude", label: "Schedule posts with Claude" },
  { href: "/schedule-posts-with-claude-code", label: "Schedule posts with Claude Code" },
  { href: "/schedule-posts-with-cursor", label: "Schedule posts with Cursor" },
];

export default async function DevelopersPage() {
  const aiReady = await isFeatureReadyNow("ai");
  return (
    <PublicShell className={s.sched} breadcrumbs={[{ name: "Developers", path: "/developers" }]}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(collectionJsonLd) }} />
      <header className={`hero ${h.hero}`}>
        <div className={s.heroText}>
          <span className="pill">MCP server · API keys · for builders</span>
          <h1>
            Let your <em className="s">AI</em> schedule posts
          </h1>
          <p className="lede">
            Poskoo speaks MCP, the model context protocol. Point Claude, ChatGPT or any other AI assistant at{" "}
            <code style={{ fontFamily: "ui-monospace, monospace" }}>{MCP_URL}</code> with your Poskoo API key, and it
            can draft and schedule posts, set up Auto-DMs and read your analytics — with the same checks the Poskoo app uses.
          </p>
          <div className="ctas">
            <Link className="btn btn-dark" href="/signup">Get your API key <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-line" href="/app/settings#api-keys">I have an account: open API keys</Link>
          </div>
          <p className="small">API keys work on every plan, including Free. No credit card needed.</p>
        </div>
        <div className="hero-art">
          <MediaBlock priority media={SITE.linkedinLaptopBrightOffice} mock={<MockTerminal url={MCP_URL} />} />
        </div>
      </header>

      <section className={h.body}>
        <div className="wrap">
          <div className={`${h.layout} ${h.layoutWide}`}>
            <aside className={h.rail}><Toc items={toc} /></aside>
            <article className={h.article}>
              <section className={h.section} id="api-key">
                <p className="eyebrow">Step 1</p>
                <h2>Get your API key</h2>
                <p className={h.lead}>
                  Open <Link href="/app/settings">Poskoo Settings</Link> and go to the “API
                  keys” section. Create a key, name it (for example “Claude”) and copy it right away — Poskoo stores only a
                  hash, so the full key is shown once. You can revoke a key any time.
                </p>
                <div className={`${h.callout} ${h.tip}`}>
                  <span className={h.calloutIcon} aria-hidden="true">✓</span>
                  <div className={h.calloutBody}>
                    <p>
                      New keys are <strong>draft-only</strong>: the assistant can prepare posts and Auto-DMs, and you approve
                      them in Poskoo. Tick “Allow publishing” when you create a key if you want the assistant to schedule posts
                      and switch Auto-DMs on by itself.
                    </p>
                  </div>
                </div>
              </section>

              <section className={h.section} id="connect">
                <p className="eyebrow">Step 2</p>
                <h2>Connect to Claude / ChatGPT</h2>
                <p className={h.lead}>
                  The MCP server lives at <strong>{MCP_URL}</strong>. Add it to your assistant with your API key as a
                  Bearer token:
                </p>
                <CodeCard label="MCP server URL" title="MCP server">{MCP_URL}</CodeCard>
                <p>Claude (claude.ai and Claude Code):</p>
                <CodeCard label="Claude Code MCP setup" title="shell">{`claude mcp add --transport http poskoo ${MCP_URL} \\
  --header "Authorization: Bearer poskoo_YOUR_API_KEY"`}</CodeCard>
                <p>ChatGPT (and other MCP clients) — custom connector:</p>
                <CodeCard label="Generic MCP client config" title="mcp.json">{mcpConfig}</CodeCard>
                <p>
                  Then ask your assistant things like “draft a post for Instagram and LinkedIn tomorrow at 9am with this
                  caption”, “did yesterday’s post publish everywhere?” or “what did my last 30 days of posts perform like?”
                </p>
              </section>

              <section className={h.section} id="tools">
                <p className="eyebrow">What the assistant can do</p>
                <h2>{tools.length} tools</h2>
                <div className={h.toolGrid}>
                  {tools.map((t) => (
                    <article key={t.name}>
                      <h3>{t.name}</h3>
                      <p>{t.text}</p>
                      {t.ai && !aiReady && <p className="small">Not available yet: AI isn&apos;t switched on in Poskoo. The tool replies with a short explanation until it is.</p>}
                    </article>
                  ))}
                </div>
              </section>

              <section className={h.section} id="rest-api">
                <p className="eyebrow">REST API</p>
                <h2>Use Poskoo from your own code</h2>
                <p className={h.lead}>
                  The same API keys work with a plain JSON API for scripts, back-ends and tools like Zapier, Make and n8n.
                  Every request runs the same checks as the Poskoo app, and a draft-only key only ever saves drafts for you
                  to approve. The base URL is:
                </p>
                <CodeCard label="REST API base URL" title="Base URL">{REST_URL}</CodeCard>
                <div className={h.factGrid}>
                  <div className={h.fact}>
                    <p>
                      <strong>Authentication.</strong> Send your key as a Bearer token on every request. The API is made for
                      servers: it sends no CORS headers, so browsers can&apos;t call it from another website (which also keeps
                      your key out of web pages).
                    </p>
                  </div>
                  <div className={h.fact}>
                    <p>
                      <strong>Rate limits.</strong> {REST_KEY_LIMIT_PER_MINUTE} requests per minute per API key and{" "}
                      {REST_IP_LIMIT_PER_MINUTE} per IP address. Over the limit you get status 429 with a{" "}
                      <code>Retry-After</code> header saying how many seconds to wait.
                    </p>
                  </div>
                  <div className={h.fact}>
                    <p>
                      <strong>Pages.</strong> Lists take <code>limit</code> (1 to {PAGE_MAX_LIMIT}, default {PAGE_DEFAULT_LIMIT})
                      and <code>offset</code>, and answer with <code>data</code> and <code>pagination</code>. Pass{" "}
                      <code>pagination.nextOffset</code> as the next <code>offset</code> until <code>hasMore</code> is false.
                      JSON bodies can be up to {Math.round(JSON_BODY_MAX_BYTES / 1024)} KB.
                    </p>
                  </div>
                  <div className={h.fact}>
                    <p>
                      <strong>Safe retries.</strong> Add an <code>Idempotency-Key</code> header (any unique text, up to 128
                      characters) when you create a post. If your request times out and you send it again with the same key and
                      body, you get the first reply back (with <code>Idempotent-Replayed: true</code>) instead of a second post.
                      Keys are remembered for {Math.round(IDEMPOTENCY_TTL_MS / 60_000)} minutes in the server&apos;s memory and are
                      forgotten if Poskoo restarts, so use them for quick retries, not as a permanent record.
                    </p>
                  </div>
                </div>
                <CodeCard label="REST API authentication example" title="Authentication">{`curl ${REST_URL}/me \\\n  ${AUTH}`}</CodeCard>
                <p>
                  <strong>Errors.</strong> Every error has the same shape, with a stable <code>code</code> for your program
                  and a <code>message</code> for people:
                </p>
                <CodeCard label="REST API error example" title="Error">{restErrorExample}</CodeCard>
                <div className={h.toolGrid}>
                  {restErrorCodes.map((e) => (
                    <article key={e.status}>
                      <h3>{e.status} · {e.code}</h3>
                      <p>{e.text}</p>
                    </article>
                  ))}
                </div>
                <p>
                  A machine-readable description (OpenAPI 3.1) is at{" "}
                  <a className={s.vlink} href="/api/v1/openapi.json">{REST_URL}/openapi.json</a>.
                </p>
              </section>

              <section className={h.section} id="endpoints" aria-label="Endpoints">
                <div className={h.endpoints}>
                  {restEndpoints.map((e) => (
                    <article key={`${e.method} ${e.path}`} className={h.endpoint}>
                      <h3>
                        <span className={h.method} data-m={e.method}>{e.method}</span> /api/v1{e.path}
                      </h3>
                      <p>{e.text}</p>
                      <details className={h.more}>
                        <summary>Example request and response</summary>
                        <div className={h.moreBody}>
                          <CodeCard label={`Example request: ${e.method} ${e.path}`} title="Request">{e.curl}</CodeCard>
                          <CodeCard label={`Example response: ${e.method} ${e.path}`} title="Response">{e.response}</CodeCard>
                        </div>
                      </details>
                    </article>
                  ))}
                </div>
              </section>

              <section className={h.section} id="webhooks">
                <p className="eyebrow">Webhooks</p>
                <h2>Get told when things happen</h2>
                <p className={h.lead}>
                  Add an HTTPS URL in <Link href="/app/settings#webhooks">Settings → Webhooks</Link> and
                  pick events. Poskoo sends a JSON POST to it. Zapier, Make and n8n &ldquo;catch hook&rdquo; URLs work as they are.
                  Free includes 1 endpoint, Pro 5 and Agency 20.
                </p>
                <div className={h.toolGrid}>
                  {webhookEvents.map((e) => (
                    <article key={e.name}>
                      <h3>{e.name}</h3>
                      <p>{e.text}</p>
                    </article>
                  ))}
                </div>
                <p>
                  Every event has the same envelope. <code>data</code> depends on the event type, and fields are only ever added,
                  never renamed. Tokens and secrets are never included.
                </p>
                <details className={h.more}>
                  <summary>Example webhook payload</summary>
                  <CodeCard label="Example webhook payload" title="post.published">{webhookExample}</CodeCard>
                </details>
                <p>
                  Headers: <code>Poskoo-Event</code> (the event type), <code>Poskoo-Delivery</code> (a unique id, the same on
                  retries), <code>User-Agent: Poskoo-Webhooks/1.0</code> and <code>Poskoo-Signature: t=&lt;unix time&gt;,v1=&lt;hex&gt;</code>,
                  where <code>v1</code> is the HMAC-SHA256 of <code>&lt;t&gt;.&lt;raw body&gt;</code> with your endpoint&apos;s signing secret.
                </p>
                <details className={h.more}>
                  <summary>Verify a webhook signature in Node.js</summary>
                  <CodeCard label="Verify a webhook signature in Node.js" title="verify.js">{verifySnippet}</CodeCard>
                </details>
                <div className={`${h.callout} ${h.note}`}>
                  <span className={h.calloutIcon} aria-hidden="true">↻</span>
                  <div className={h.calloutBody}>
                    <p>
                      Reply with any 2xx status within 8 seconds. Anything else is retried up to 6 times (after about 1 minute,
                      5 minutes, 30 minutes, 2 hours and 12 hours). Redirects are not followed. After 15 failed deliveries in a row
                      the endpoint is switched off, and Settings shows why. Use <code>id</code> to ignore an event you already handled.
                    </p>
                  </div>
                </div>
              </section>

              <section className={h.section} id="your-data">
                <p className="eyebrow">Your data</p>
                <h2>Only yours, only what you allow</h2>
                <ul className={h.checks}>
                  {[
                    ["Scoped to your account", "Every request runs as the owner of the API key. One key can never read or change another user's posts, channels or ideas."],
                    ["Same rules as the app", "Posts created through MCP pass the exact same checks as the Poskoo calendar: caption limits, media links, connected channels and plan limits."],
                    ["Drafts until you approve", "With a draft-only key, everything the assistant makes lands as a draft or a paused Auto-DM. Nothing is posted or sent until you schedule it or switch it on."],
                    ["Revoke any time", "Keys are stored hashed and can be revoked in Settings the moment you no longer need them."],
                  ].map(([b, t]) => (
                    <li key={b} className={h.checkItem}>
                      <span className={h.checkIcon} aria-hidden="true">✓</span>
                      <span><strong>{b}</strong><br />{t}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={h.section} id="guides">
                <p className="eyebrow">Step-by-step guides</p>
                <h2>Setup for your assistant</h2>
                <ul className={`${h.relGrid} ${h.flat}`} style={{ ["--cols" as string]: 2 }}>
                  {assistantGuides.map((g) => (
                    <li key={g.href}>
                      <Link className={h.relCard} href={g.href}>
                        <span className={h.relKind}>Guide</span>
                        <span className={h.relLabel}>{g.label}</span>
                        <span className={h.relGo} aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={h.section} id="source-code">
                <p className="eyebrow">Open source</p>
                <h2>Poskoo is open source</h2>
                <p>
                  Poskoo&apos;s code is free software under the GNU Affero General Public License v3.0. Read it, run it
                  yourself or contribute:{" "}
                  <a className={s.vlink} href="https://github.com/Ramanmakkar1/socialapp" rel="noopener">source code on GitHub</a>.
                </p>
              </section>

              <p className={h.footnote}>
                Questions? Email {BRAND.supportEmail} and we will help you connect your assistant.
              </p>
            </article>
          </div>
        </div>
      </section>

      <SiteCta id="dev-cta" title={<>Let your AI <em className="s">schedule posts</em></>} text="Create a free account, make an API key in Settings and connect Claude, ChatGPT or your own code in minutes." />
    </PublicShell>
  );
}
