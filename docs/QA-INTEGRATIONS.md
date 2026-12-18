# QA for the network integrations (local, no real accounts)

No real platform credentials exist in development, and nothing here ever posts publicly. The checks
below prove the publish path end to end on the local throwaway database with mocked network APIs,
and smoke-test the app in a browser. Everything lives in `scripts/e2e/`.

| What | Command | Needs |
| --- | --- | --- |
| Unit tests | `npm test` | nothing |
| Types | `npx tsc --noEmit -p .` | nothing |
| Publisher end to end, every network | `npx tsx scripts/e2e/run-publisher.ts` | local DB on port 55440, `.env.local` |
| Browser smoke, every `/app` route | `scripts/e2e/smoke-routes.sh` | dev server on :4400, agent-browser, logged in |
| Browser smoke, main actions | `scripts/e2e/smoke-actions.sh` | same, plus one Bluesky channel on the login |

## Safety rules built into the harness

- `scripts/e2e/env.ts` pins `DATABASE_URL` to `postgres://poskoo@127.0.0.1:55440/poskoo_parity` whatever
  `.env.local` says, and exits if `E2E_DATABASE_URL` points anywhere else. It never runs against production.
- `TOKEN_ENCRYPTION_KEY` is read from `.env.local` and only used to encrypt fake tokens
  (`e2e-<network>-token`). It is never printed and nothing with a secret is committed.
- Every network call goes through the publisher's test seam (`publishDuePosts(limit, { fetchImpl, publish,
  youtubeRefresh, sleep })`): the mocked `fetch` answers every request, Nostr gets a fake relay, YouTube's
  token refresh is replaced. No request leaves the process; `netGuard` is not touched.
- All data belongs to one user, `e2e-wp6@poskoo.test`. It is deleted and recreated per scenario and removed
  at the end (`--keep` leaves the last scenario's rows for inspection).
- The run refuses to start when another user has due posts in that DB, so it can never publish someone
  else's rows with mocked answers.
- SMTP is switched off for the run: failure alerts are not sent, and reminder channels (Instagram personal,
  Facebook Group) are expected to fail with "Reminder e-mails aren't switched on yet".

## Publisher end to end

```
npx tsx scripts/e2e/run-publisher.ts                          # everything, all 43 targets
npx tsx scripts/e2e/run-publisher.ts --scenario ok x bluesky  # one scenario, chosen networks
npx tsx scripts/e2e/run-publisher.ts --scenario 429 --trace x # also list the requests that were made
npx tsx scripts/e2e/seed.ts [network ...]                     # only seed (accounts + one due post each)
```

Exit code 0 = every check passed; 1 = the failures are listed under `FAIL`. A table "Result per network"
shows status / error kind for every network and response mode.

How it works: `seed.ts` creates the e2e user on the Agency plan, one fake connected account per network
(`social_accounts` / `youtube_channels`, tokens through `encryptToken`, the `meta` each adapter needs from
`networks.ts`), and one post per network through the real `savePostForUser`, then makes the posts due.
`run-publisher.ts` calls the real `publishDuePosts` and reads `post_targets` back.

### Scenarios

| `--scenario` | Mocked answer | Must hold for every network |
| --- | --- | --- |
| `ok` | success | `published`, `external_post_id` set |
| `401` | token rejected | `failed`, kind `refresh_token` / `reconnect`, account marked `expired`, nothing published |
| `429` | rate limited, `Retry-After: 120` | `retrying`, kind `rate_limit`, `attempt_count` 1, next attempt not before Retry-After |
| `503` | request refused | `retrying`, kind `retry`, next attempt in 10 minutes |
| `500` | server error on every request | `failed` with no retry time (the post may have gone out). Instagram, Threads, YouTube and X may retry here because their first request only prepares the post |
| `network` | connection drops | `failed`, kind `ambiguous`, never retried automatically |
| `modes` | all six above | |
| `safety` | | see "Double-post checks" |
| `lastcall` | HTTP 500 on the last request of a publish only | never `retrying`, and the request is not sent again in the same run |
| `ratelimit` | 429, then success | see "Rate limits" |
| `thread` | | 3-part Bluesky thread, see below |
| `repeat` | | a weekly post creates exactly one next occurrence, a week ahead, also under overlapping runs |
| `all` (default) | everything | |

### Double-post checks (`safety`, `lastcall`, `thread`)

1. Three overlapping `publishDuePosts` runs: the runs' publish counts add up to the number of targets, every
   target is published, and no caption-carrying request appears more often than in a single run.
2. Simulated crash: targets left in `publishing` for 30 minutes are failed by the stuck recovery with zero
   network requests; a second recovery touches nothing; a claim younger than 20 minutes is left alone.
3. Published targets are not claimed again, even with the post back in `scheduled` and a stale `next_retry_at`.
4. Retry (`retryFailedPost`) on a published post is refused and sends nothing.
5. Retry on a failed post publishes once; the run after that sends nothing.
6. A channel turned off in its preferences gets no request.
7. `lastcall`: the request that creates the post answers 500. The target must not be retried automatically,
   and the same request must not go out again in that run. YouTube's question to the upload session ("what
   did you store?", a PUT with `Content-Range: bytes */<size>`) is a read and is allowed; the mock answers it
   "stored", so the target ends `published` with that video id and no second upload.
8. `thread`: parts are sent once and in order (each reply's parent is the part before), delayed parts wait for
   their delay, overlapping runs send each part once, a failed part sets `post_targets.warning`, skips the
   later parts and never re-posts the root, and a part stuck in `publishing` is failed, not re-sent.

### Rate limits (`ratelimit`)

- First 429: `retrying` / `rate_limit`, next attempt in 1 hour (later than the mocked `Retry-After: 120`).
- X sends `x-rate-limit-reset` 3 hours ahead: `next_retry_at` must not be earlier than that reset.
- A run before `next_retry_at` sends nothing.
- Second 429: `attempt_count` 2 and a wait of 2 hours or more (doubling).
- When the wait is over and the network answers, the post is published once and the retry fields are cleared.
- Seven 429s in a row: the target fails for good after 5 automatic attempts.

Note: the generic `Retry-After` header is not read. The fixed backoff (1 h, 2 h, 4 h … capped at 24 h) is
longer than the Retry-After values networks send in practice; only X's reset time, which can be up to 24
hours away, is honoured explicitly.

### What the mock is and is not

`networks.ts` answers every API request with one permissive success body that satisfies the response shape
of each adapter (plus a route for Twitch), or one failure per mode. It proves the publisher's own behaviour:
claiming, status changes, error classification, retries, ids stored. It does not prove that a network accepts
our request: field names and limits are covered by each adapter's unit tests, and real acceptance needs a
real account (`scripts/smoke-token-networks.mjs` is the opt-in check for token networks).

Adding a network: add it to the registry as usual; `ALL_TARGETS` picks it up from `NETWORK_IDS`. Give it the
account `meta` / token format it needs in `OVERRIDES` (`networks.ts`) and, if its success response has an
unusual shape, a field in `universal()` or a `ROUTES` entry. Run `--scenario ok <network> --trace`.

## Browser smoke

Log in once in the `wp6` agent-browser session (local login, see the team brief), then:

```
AGENT_BROWSER_SESSION=wp6 scripts/e2e/smoke-routes.sh     # every /app route
npx tsx scripts/e2e/smoke-accounts.ts                     # fake tokens for seeded channels without one
AGENT_BROWSER_SESSION=wp6 scripts/e2e/smoke-actions.sh    # composer, channel preferences, settings, insights
npx tsx scripts/e2e/smoke-accounts.ts --undo              # remove the fake tokens again
```

`smoke-routes.sh` opens each route (static routes, the login's channel pages, first lead magnet and product,
calendar views, insights tabs) and fails a route on the dev error overlay, an uncaught page error, a console
error, a missing `h1`, or a redirect out of `/app`. Console warnings are listed but do not fail.

`smoke-actions.sh` drives the main action of the new features and checks the database after each step:

- Composer: pick Bluesky, add a thread part with a 5-minute delay, weekly repeat, save draft; the draft row has
  the thread, the repeat rule and one follow-up row; reopening the draft restores all three.
- Channel preferences: rename, new customer, per-account time slots, turn off and on; customer filter in the calendar.
- Settings → Preferences: time zone and week start are saved and the week calendar starts on Monday in that zone.
- Insights: platform filter, channel filter, filtered report.

It restores what it changed (names, customers, preferences) and deletes its draft.

## Known gaps

- Reminder channels are only checked for the "e-mail is off" path; sending needs SMTP.
- Instagram carousel / video polling, Facebook video, TikTok photo posts and LinkedIn company pages are covered
  by unit tests only; the e2e posts one image (or one video where the network needs it) per network.
- Nothing here measures real API acceptance, quotas or review status of the platform apps.
