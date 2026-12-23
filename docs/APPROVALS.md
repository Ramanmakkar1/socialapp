# Channel approvals and keys: what to apply for

Written 2026-12-17. One-click connect works for a network only when Poskoo's server has that
network's app keys, and (for most big networks) the network has approved the app. The code for
every network below is built; this list is what is still needed from outside.

Which keys are set on the production server was **not checked** for this list (no access to the
production environment). In the app, open **New > Connect a channel**: networks under "Ready to
connect" have their keys; networks under "Coming soon" are missing a key or an approval.

Redirect / callback URL for every network: `https://poskoo.com/api/<network>/callback`
(for example `https://poskoo.com/api/tiktok/callback`). Env variable names are in `.env.example`.

Meta callback URLs (set them in the app dashboards):

| App | Deauthorize / Uninstall callback | Data deletion callback |
|---|---|---|
| Instagram / Facebook Login for Business (Meta app, Basic settings and Instagram settings) | `https://poskoo.com/api/instagram/deauthorize` | `https://poskoo.com/api/instagram/data-deletion` |
| Threads (Threads use case > Settings: Uninstall callback URL and Delete callback URL) | `https://poskoo.com/api/threads/deauthorize` | `https://poskoo.com/api/threads/data-deletion` |

Both Threads routes verify the `signed_request` with `THREADS_APP_SECRET` and delete the Threads
account data. The Data Deletion Instructions URL for every app is `https://poskoo.com/data-deletion`.

## 1. Needs an app review (apply first: these take days to weeks)

| Network | Apply at | What to request | Env variables | Until approved |
|---|---|---|---|---|
| Instagram + Facebook Pages (Meta) | developers.facebook.com > your app > App Review | Business Verification of the company is **done** (Town Media Labs); next is Advanced access for the permissions the code asks for. Facebook Login for Business flow: `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_messages`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, and `pages_manage_posts` (needed to publish to Facebook Pages). **Owner action:** add `pages_manage_metadata` to the Facebook Login for Business configuration (`META_LOGIN_CONFIG_ID`) and request it in App Review. The code doesn't require it (the dashboard configuration decides what the dialog asks for), but the Page webhook subscription needs it; Settings shows a lasting alert with a Reconnect link when the subscription failed. Instagram Login flow: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_comments`, `instagram_business_manage_messages`, `instagram_business_manage_insights` | `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN` | Only accounts added as testers of the Meta app can connect |
| Threads (Meta) | Same Meta app > Threads use case | `threads_basic`, `threads_content_publish` | `THREADS_APP_ID`, `THREADS_APP_SECRET` | Testers only |
| TikTok | developers.tiktok.com > your app > submit for audit | Content Posting API (Direct Post) with `user.info.basic`, `video.publish`, `video.upload`; verify the domain poskoo.com for photo posts. TikTok posts created through the Poskoo REST API or MCP server are never Direct Posts: they are always uploaded to the creator's TikTok inbox as drafts (Content Posting API inbox/upload mode), and the creator reviews, chooses privacy and publishes them in the TikTok app. Privacy level and other TikTok options sent by a script are ignored. Direct Post with the creator-info, privacy, interaction and disclosure UX is only available in the Poskoo composer, which also blocks videos longer than the creator's maximum duration and shows the consent sentence next to Schedule. | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | Posts go out as private ("Only me") |
| TikTok Business | business-api.tiktok.com > developer app | Content publishing scope | `TIKTOK_BUSINESS_CLIENT_ID`, `TIKTOK_BUSINESS_CLIENT_SECRET` | Not available |
| LinkedIn profile | linkedin.com/developers > your app > Products | "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect" (usually granted at once) | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | Not available |
| LinkedIn Pages | Same app > Products > "Community Management API" (review form) | Posting as an organization | Above, plus `LINKEDIN_PAGES_ENABLED=1` | Profiles only, no company pages |
| Pinterest | developers.pinterest.com > your app > request Standard access | `boards:read`, `boards:write`, `pins:read`, `pins:write`, `user_accounts:read`. Auto Post (RSS) to Pinterest, LinkedIn and Business Profile always creates drafts, so every Pin/post is chosen by the user | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`; remove `PINTEREST_SANDBOX` after approval | Sandbox only: pins are not public |
| Google Business Profile | Google Cloud Console > request access to the Business Profile APIs (form) | Business Profile API quota (it is 0 until granted) | `GBP_CLIENT_ID`, `GBP_CLIENT_SECRET`, `GBP_ENABLED=1` | Not available |
| YouTube | Google Cloud Console > OAuth consent screen > verification | `youtube.upload` and `youtube.readonly` (sensitive scopes: needs verification; a YouTube API compliance audit lifts the default daily quota and private-only uploads). YouTube uploads carry the user's own 'Made for kids' answer: the composer asks 'Is this video made for kids? (required by YouTube)' with no default, a video can't be scheduled or queued until it is answered, and the answer is sent as `status.selfDeclaredMadeForKids` (REST API: `youtube.madeForKids`; MCP: `ytMadeForKids`, also required to schedule) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Unverified apps: 100-user cap and uploads locked private |
| MeWe | MeWe partner programme | Partner API access | `MEWE_APP_ID`, `MEWE_API_KEY`, `MEWE_HOST` | Not available |

## 2. Needs keys only (no review, or a light one): create the app, paste the keys

| Network | Create the app at | Env variables | Note |
|---|---|---|---|
| X (Twitter) | developer.x.com | `X_CLIENT_ID`, `X_CLIENT_SECRET` | Posting needs a paid X API plan |
| Reddit | reddit.com/prefs/apps (type "web app") | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | |
| Tumblr | tumblr.com/oauth/apps | see `.env.example` | |
| WordPress.com | developer.wordpress.com/apps | see `.env.example` | |
| Twitch | dev.twitch.tv/console/apps | see `.env.example` | Chat messages only |
| Kick | kick.com developer settings | `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` | Chat messages only |
| Dribbble | dribbble.com/account/applications | `DRIBBBLE_CLIENT_ID`, `DRIBBBLE_CLIENT_SECRET` | Upload scope needs Dribbble's approval |
| VK | id.vk.com business > apps | `VK_CLIENT_ID` | |
| Whop | whop.com developer dashboard | `WHOP_CLIENT_ID` | |
| Plurk | plurk.com/PlurkApp | see `.env.example` | |
| Farcaster | neynar.com (Sign in with Neynar) | see `.env.example` | Paid Neynar plan |

## 3. Works now with no keys and no approval

- **One short form:** Bluesky (handle + app password), Mastodon (server name, then approve).
- **Paste a key or webhook link** (Connect a channel > "Chat, blogs and self-hosted"): Telegram,
  Discord, Slack, Mattermost, Matrix, Misskey, Pixelfed, PeerTube, DEV, Hashnode, Ghost,
  WordPress (self-hosted), Discourse, Listmonk, Nostr, Medium, Lemmy, Moltbook.
- **Reminder channels** (Instagram personal, Facebook Groups: these have no posting API, so Poskoo
  e-mails a reminder): need e-mail switched on (`SMTP_HOST` and the other `SMTP_*` variables).

## 4. Not network approvals, but needed for a full launch

| Feature | Needs |
|---|---|
| Paid plans (Pro / Agency) | Live Stripe key, `STRIPE_BILLING_WEBHOOK_SECRET`, `STRIPE_BILLING_LIVE_PRICES=1` |
| Card payments for creator products | Live Stripe key + `STRIPE_WEBHOOK_SECRET` |
| E-mail (password reset, verification, alerts, team invites, approval e-mails) | `SMTP_*` |
| AI (captions, tailor per network, campaigns, Auto Post "Write with AI") | Anthropic key in env or in Admin > Settings > AI |
| AI DM replies | The AI key and `AI_REPLIES_ENABLED=1` |
| New features on branch `feat/postiz-parity` | Run migrations 057 to 060 on the production database, then deploy |

## Order to apply in

1. **Meta business verification + App Review** (Instagram, Facebook, Threads): the longest wait and
   the core of the product.
2. **TikTok audit** and **Google** (OAuth verification for YouTube; Business Profile API access).
3. **LinkedIn Community Management API** and **Pinterest Standard access**.
4. The key-only networks in section 2, in whatever order you want them.

Each review asks for the same material: a privacy policy URL (`/privacy`), terms (`/terms`), a data
deletion URL (`/data-deletion`), a screen recording of the connect flow and of a post being
published, and a test login. The reviewer walkthrough already in the app is at `/app/review-guide`
(set `REVIEWER_EMAIL` / `REVIEWER_PASSWORD` for their login). To give that login a populated app
(sample posts in the calendar, a paused sample Auto-DM rule, sample contacts; no connected account),
run `DATABASE_URL=... REVIEWER_EMAIL=... node scripts/seed-reviewer.mjs` once (safe to re-run).
