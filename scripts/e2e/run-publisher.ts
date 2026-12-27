// WP6 e2e: runs the real publisher (publishDuePosts via the WP1 seam) against the local DB with
// mocked network APIs, then asserts post_targets per network. Local throwaway DB only; no request
// ever leaves the process. See docs/QA-INTEGRATIONS.md.
//   npx tsx scripts/e2e/run-publisher.ts [--scenario <name>] [--trace] [network ...]
//   scenarios: ok | 401 | 429 | 500 | 503 | network   one response mode for every network
//              modes     all six response modes
//              safety    double-post checks (concurrent runs, crash recovery, published never re-sent, Retry)
//              lastcall  HTTP 500 on the request that creates the post is never auto-retried
//              ratelimit 429 handling (backoff, X reset header, no early re-attempt, recovery)
//              thread    3-part thread on Bluesky + concurrent follow-up runs
//              repeat    a repeating post schedules exactly one next occurrence
//              all       everything above (default)
import { E2E_EMAIL } from "./env";
import { getPool } from "@/lib/db";
import { publishDuePosts, recoverStuckPublishing, type PublishSeam } from "@/lib/publisher";
import { NETWORKS } from "@/lib/networks/registry";
import { publishToNostr, replyToNostr } from "@/lib/networks/nostr";
import { YouTubeAuthError } from "@/lib/youtubeAuth";
import { retryFailedPost } from "@/lib/postRetry";
import { ALL_TARGETS, MODES, X_RESET_IN_SEC, mockNetworks, mockRelay, type Mode, type Target } from "./networks";
import { resetUser, seedAccounts, seedPosts, SEED_REFUSED } from "./seed";

type Row = {
  id: string;
  post_id: string;
  platform: string;
  status: string;
  external_post_id: string | null;
  error: string | null;
  error_kind: string | null;
  attempt_count: number | null;
  next_retry_at: Date | null;
  post_status: string;
  account_status: string | null;
};

const noSleep = async () => {};
const TRACE = process.argv.includes("--trace");
/** Reminder channels have no posting API: Poskoo e-mails the owner (SMTP is off locally, so nothing is sent). */
const REMINDER = new Set(["ig_personal", "fb_group"]);
/** Nostr talks to relays over WebSockets and signs with a local key: HTTP statuses do not apply. */
const NO_HTTP = new Set(["nostr"]);
/** Networks whose first request only prepares the post (IG / Threads container, YouTube session, X media upload). */
const PREP_STEP_FIRST = new Set(["instagram", "threads", "youtube", "x"]);

/** The seam for one run: mocked fetch for every loop, a fake relay for Nostr, no polling waits. */
function seam(mode: Mode, failApiCall = 0) {
  const net = mockNetworks(mode, failApiCall);
  const relay = mockRelay(mode);
  const opts: PublishSeam = {
    fetchImpl: net.fetchImpl,
    sleep: noSleep,
    youtubeRefresh: async () => {
      if (mode === "401") throw new YouTubeAuthError("exchange_failed", true); // Google's invalid_grant
      return "e2e-yt-access";
    },
    publish: (platform, input) => {
      const full = { ...input, fetchImpl: net.fetchImpl, sleep: noSleep };
      if (platform === "nostr") return input.reply ? replyToNostr(full, relay.factory) : publishToNostr(full, relay.factory);
      return input.reply ? NETWORKS[platform].reply!(full) : NETWORKS[platform].publish(full);
    },
  };
  /** Requests that reached a network (API calls + relay events). */
  const sent = () => net.apiCalls().length + relay.events.length;
  return { opts, net, relay, sent };
}

async function otherDuePosts(userId: string): Promise<number> {
  const r = await getPool().query<{ n: string }>(
    "select count(*) n from socialapp.scheduled_posts where user_id<>$1 and status in ('scheduled','publishing') and scheduled_at <= now() + interval '1 hour'",
    [userId],
  );
  return Number(r.rows[0].n);
}

async function targets(userId: string): Promise<Row[]> {
  const r = await getPool().query<Row>(
    `select t.id, t.post_id, t.platform, t.status, t.external_post_id, t.error, t.error_kind, t.attempt_count, t.next_retry_at,
            p.status post_status, a.status account_status
     from socialapp.post_targets t join socialapp.scheduled_posts p on p.id=t.post_id
     left join socialapp.social_accounts a on a.id=t.social_account_id
     where p.user_id=$1 order by t.platform`,
    [userId],
  );
  return r.rows;
}

const secondsAhead = (d: Date | null) => (d ? (d.getTime() - Date.now()) / 1000 : -1);

/** What a response mode must produce for a target; null = as expected. */
function expectRow(mode: Mode, row: Row): string | null {
  if (row.status === "publishing") return "left in 'publishing'";
  if (REMINDER.has(row.platform)) {
    // No SMTP on the local machine: the reminder must fail with the clear reason, in every mode.
    if (row.status === "reminded") return null;
    return row.status === "failed" && /Reminder e-mails aren't switched on/.test(row.error ?? "") ? null : `reminder: ${row.status}: ${row.error ?? ""}`;
  }
  if (mode === "ok") {
    if (row.status !== "published") return `status ${row.status}: ${row.error ?? ""}`;
    if (!row.external_post_id) return "published without external_post_id";
    return null;
  }
  if (row.status === "published") return "published on an error response";
  if (row.external_post_id) return `external_post_id kept on a ${row.status} target`;
  if (NO_HTTP.has(row.platform)) return row.status === "failed" ? null : `relay refused: expected failed, got ${row.status}`;
  const kind = row.error_kind ?? "";
  if (mode === "401") {
    if (row.status !== "failed") return `401: expected failed, got ${row.status}`;
    if (!["reconnect", "refresh_token"].includes(kind)) return `401: kind ${kind || "(none)"}: ${row.error ?? ""}`;
    return null;
  }
  if (mode === "429") {
    if (row.status !== "retrying" || kind !== "rate_limit") return `429: expected retrying/rate_limit, got ${row.status}/${kind}: ${row.error ?? ""}`;
    if (row.attempt_count !== 1) return `429: attempt_count ${row.attempt_count}`;
    // Retry-After said 120 s: the next attempt must not come sooner.
    if (secondsAhead(row.next_retry_at) < 110) return `429: next_retry_at only ${Math.round(secondsAhead(row.next_retry_at))}s ahead (Retry-After 120)`;
    return null;
  }
  if (mode === "503") {
    if (row.status !== "retrying" || kind !== "retry") return `503: expected retrying/retry, got ${row.status}/${kind}: ${row.error ?? ""}`;
    if (row.attempt_count !== 1 || secondsAhead(row.next_retry_at) < 60) return `503: attempt_count ${row.attempt_count}, next retry in ${Math.round(secondsAhead(row.next_retry_at))}s`;
    return null;
  }
  // These publish in steps and the mock fails the FIRST one (media container / upload session), where
  // nothing is posted yet: a retry is safe. The step that creates the post is checked by `lastcall`.
  if (mode === "500" && PREP_STEP_FIRST.has(row.platform) && row.status === "retrying" && kind === "retry") return null;
  // 500 and a dropped connection may have happened AFTER the network took the post: never auto-retried.
  if (row.status !== "failed") return `${mode}: expected failed (no automatic retry), got ${row.status}/${kind}`;
  if (row.next_retry_at) return `${mode}: failed but next_retry_at is set`;
  if (["reconnect", "refresh_token"].includes(kind)) return `${mode}: classified as ${kind} (account would be marked expired)`;
  return null;
}

async function seed(list: Target[], label: string, thread?: unknown, repeat?: unknown) {
  const userId = await resetUser();
  if ((await otherDuePosts(userId)) > 0) throw new Error("other users have due posts on this DB; refusing to run the publisher");
  await seedAccounts(userId, list);
  await seedPosts(userId, list, label, { ...(thread ? { thread } : {}), ...(repeat ? { repeat } : {}) });
  return userId;
}

const matrix: Record<string, Partial<Record<Mode, string>>> = {};

async function runMode(mode: Mode, list: Target[]): Promise<string[]> {
  const userId = await seed(list, `e2e-${mode}`);
  const s = seam(mode);
  const res = await publishDuePosts(100, s.opts);
  const rows = await targets(userId);
  if (TRACE) for (const c of s.net.calls) console.log(`  call ${c.method} ${c.url.slice(0, 160)}`);
  const fail: string[] = [];
  for (const r of rows) {
    const problem = expectRow(mode, r);
    if (problem) fail.push(`${r.platform}: ${problem}`);
    (matrix[r.platform] ??= {})[mode] = `${problem ? "✗" : "✓"} ${r.status}${r.error_kind ? `/${r.error_kind}` : ""}`;
    // A rejected token must flag the account so Settings asks for a reconnect.
    if (mode === "401" && !problem && !REMINDER.has(r.platform) && !NO_HTTP.has(r.platform) && r.platform !== "youtube" && r.account_status === "active") {
      fail.push(`${r.platform}: token rejected but the account is still 'active'`);
    }
  }
  const seen = new Set(rows.map((r) => r.platform));
  for (const t of list) if (!seen.has(t)) fail.push(`${t}: no post_target saved${SEED_REFUSED[t] ? ` (savePostForUser: ${SEED_REFUSED[t]})` : ""}`);
  console.log(`\n[${mode}] publishDuePosts -> ${JSON.stringify(res)}; ${rows.length - fail.length}/${list.length} as expected`);
  for (const r of rows) {
    console.log(
      `  ${r.platform.padEnd(16)} ${r.status.padEnd(10)} kind=${String(r.error_kind).padEnd(13)} att=${r.attempt_count ?? 0} ext=${(r.external_post_id ?? "-").slice(0, 44).padEnd(44)} ${r.error ? "err=" + r.error.slice(0, 110) : ""}`,
    );
  }
  return fail;
}

/** Double-post safety: concurrent runs, crash recovery, published targets never sent again, manual Retry. */
async function safety(list: Target[]): Promise<string[]> {
  const fail: string[] = [];
  const pool = getPool();
  const real = list.filter((t) => !REMINDER.has(t));

  // 1. Three overlapping runs: every target is published once, by exactly one run.
  {
    const userId = await seed(real, "e2e-concurrent");
    const runs = [seam("ok"), seam("ok"), seam("ok")];
    const results = await Promise.all(runs.map((r) => publishDuePosts(100, r.opts)));
    const rows = await targets(userId);
    const published = rows.filter((r) => r.status === "published").length;
    const counted = results.reduce((n, r) => n + r.published, 0);
    // Every network's "create the post" request must appear once across the three runs.
    const creates = runs.flatMap((r) => r.net.apiCalls()).filter((c) => /e2e-concurrent post for /.test(decodeURIComponent(c.body.replace(/\+/g, " "))));
    const perTarget = new Map<string, number>();
    for (const c of creates) {
      const t = /e2e-concurrent post for (\w+)/.exec(decodeURIComponent(c.body.replace(/\+/g, " ")))?.[1] ?? "?";
      perTarget.set(t, (perTarget.get(t) ?? 0) + 1);
    }
    // Some networks send the caption in two requests of ONE publish (e.g. a media container, then the post).
    const single = seam("ok");
    await seed(real, "e2e-concurrent");
    await publishDuePosts(100, single.opts);
    const solo = new Map<string, number>();
    for (const c of single.net.apiCalls()) {
      const t = /e2e-concurrent post for (\w+)/.exec(decodeURIComponent(c.body.replace(/\+/g, " ")))?.[1];
      if (t) solo.set(t, (solo.get(t) ?? 0) + 1);
    }
    const doubled = [...perTarget].filter(([t, n]) => n > (solo.get(t) ?? 1)).map(([t, n]) => `${t} x${n} (one run sends ${solo.get(t) ?? 1})`);
    console.log(`\n[safety] 3 concurrent runs: ${results.map((r) => r.published).join(" + ")} = ${counted} publishes for ${published}/${rows.length} published targets; caption-carrying requests match a single run: ${doubled.length === 0}`);
    if (counted !== published) fail.push(`concurrent: runs counted ${counted} publishes but ${published} targets are published`);
    if (published !== rows.length) fail.push(`concurrent: ${rows.length - published} targets not published: ${rows.filter((r) => r.status !== "published").map((r) => `${r.platform}=${r.status}`).join(", ")}`);
    if (doubled.length) fail.push(`concurrent: sent more than once: ${doubled.join(", ")}`);
  }

  // 2. Simulated crash: targets stuck in 'publishing' > 20 min are failed, never sent again.
  {
    const userId = await seed(real, "e2e-crash");
    await pool.query(`update socialapp.scheduled_posts set status='publishing', updated_at=now() - interval '50 minutes' where user_id=$1`, [userId]);
    await pool.query(`update socialapp.post_targets t set status='publishing' from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1`, [userId]);
    const s = seam("ok");
    const res = await publishDuePosts(100, s.opts);
    const rows = await targets(userId);
    const notFailed = rows.filter((r) => r.status !== "failed");
    console.log(`[safety] crash recovery: recovered ${res.recovered}/${rows.length}, published ${res.published}, requests sent ${s.sent()}`);
    if (res.recovered !== rows.length) fail.push(`crash: recovered ${res.recovered} of ${rows.length} stuck targets`);
    if (notFailed.length) fail.push(`crash: stuck targets not failed: ${notFailed.map((r) => `${r.platform}=${r.status}`).join(", ")}`);
    if (s.sent() > 0) fail.push(`crash: ${s.sent()} network requests after recovery (re-publish!)`);
    if (rows.some((r) => !/interrupted|could not confirm|check/i.test(r.error ?? ""))) fail.push("crash: recovered target has no 'interrupted, check the network before retrying' reason");
    const again = await recoverStuckPublishing();
    if (again !== 0) fail.push(`crash: second recovery touched ${again} rows`);
    // A fresh claim (younger than 20 min) is somebody's live run: it must be left alone.
    await pool.query(`update socialapp.scheduled_posts set status='publishing', updated_at=now() where user_id=$1`, [userId]);
    await pool.query(`update socialapp.post_targets t set status='publishing', error=null from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1`, [userId]);
    const s2 = seam("ok");
    const res2 = await publishDuePosts(100, s2.opts);
    console.log(`[safety] live claim (< 20 min) left alone: recovered ${res2.recovered}, requests sent ${s2.sent()}`);
    if (res2.recovered !== 0 || s2.sent() !== 0) fail.push(`crash: a live claim was touched (recovered ${res2.recovered}, requests ${s2.sent()})`);
  }

  // 3. Published targets are never claimed again, even with the post back in 'scheduled' and a stale retry time.
  {
    const userId = await seed(real, "e2e-republish");
    await publishDuePosts(100, seam("ok").opts);
    const before = await targets(userId);
    await pool.query(`update socialapp.scheduled_posts set status='scheduled', scheduled_at=now() - interval '1 minute' where user_id=$1`, [userId]);
    await pool.query(`update socialapp.post_targets t set next_retry_at=now() - interval '1 minute' from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1`, [userId]);
    const s = seam("ok");
    await publishDuePosts(100, s.opts);
    const after = await targets(userId);
    const changed = after.filter((r, i) => r.external_post_id !== before[i].external_post_id || r.status !== "published");
    console.log(`[safety] second run over ${before.length} published targets: requests sent ${s.sent()}, rows changed ${changed.length}`);
    if (s.sent() > 0) fail.push(`republish: ${s.sent()} network requests for already-published targets`);
    if (changed.length) fail.push(`republish: rows changed: ${changed.map((r) => r.platform).join(", ")}`);
    // 4. The user's Retry on a published post is refused.
    const refused: string[] = [];
    for (const r of after) {
      const res = await retryFailedPost(r.post_id, userId);
      if (res.ok) refused.push(r.platform);
    }
    const s3 = seam("ok");
    await publishDuePosts(100, s3.opts);
    console.log(`[safety] Retry on published posts: accepted ${refused.length}/${after.length}, requests sent afterwards ${s3.sent()}`);
    if (refused.length) fail.push(`retry: Retry was accepted on published posts: ${refused.join(", ")}`);
    if (s3.sent() > 0) fail.push(`retry: ${s3.sent()} requests after Retry on published posts`);
  }

  // 5. Retry on a FAILED post re-sends once and only the failed target.
  {
    const userId = await seed(real, "e2e-retry");
    await publishDuePosts(100, seam("network").opts);
    const failed = (await targets(userId)).filter((r) => r.status === "failed");
    // A post that may already be live (kind ambiguous): Retry must first ask, and only then send it.
    for (const r of failed) {
      const asked = await retryFailedPost(r.post_id, userId);
      const confirm = asked.ok ? undefined : asked.unconfirmed;
      if (r.error_kind === "ambiguous" && !confirm) fail.push(`retry: ${r.platform} was requeued without asking whether the post is live`);
      if (confirm) await retryFailedPost(r.post_id, userId, confirm);
    }
    const s = seam("ok");
    const res = await publishDuePosts(100, s.opts);
    const rows = await targets(userId);
    const s2 = seam("ok");
    await publishDuePosts(100, s2.opts);
    console.log(`[safety] Retry on ${failed.length} failed posts: published ${res.published}, a further run sent ${s2.sent()} requests`);
    if (rows.some((r) => r.status !== "published")) fail.push(`retry: not published after Retry: ${rows.filter((r) => r.status !== "published").map((r) => `${r.platform}=${r.status}`).join(", ")}`);
    if (s2.sent() > 0) fail.push(`retry: ${s2.sent()} requests on the run after a successful Retry`);
  }

  // 6. A channel turned off in its preferences (WP4) is never published to.
  {
    const some = real.filter((t) => !["facebook", "youtube"].includes(t)).slice(0, 8);
    const userId = await seed(some, "e2e-disabled");
    await pool.query("update socialapp.social_accounts set disabled_at=now() where user_id=$1", [userId]);
    const s = seam("ok");
    const res = await publishDuePosts(100, s.opts);
    const rows = await targets(userId);
    console.log(`[safety] channels turned off: published ${res.published}, requests sent ${s.sent()}, targets ${[...new Set(rows.map((r) => r.status))].join("/")} (${rows[0]?.error?.slice(0, 90) ?? "no reason"})`);
    if (s.sent() > 0 || rows.some((r) => r.status === "published")) fail.push(`disabled: ${s.sent()} requests / ${rows.filter((r) => r.status === "published").length} published for channels that are turned off`);
    if (rows.some((r) => r.status === "publishing")) fail.push("disabled: targets left in 'publishing'");
  }
  return fail;
}

/**
 * The request that creates the post answers HTTP 500. The network may have taken the post anyway,
 * so the target must never go to 'retrying' (an automatic second attempt could post it twice).
 */
async function lastCall(list: Target[]): Promise<string[]> {
  const fail: string[] = [];
  const out: string[] = [];
  for (const t of list.filter((x) => !REMINDER.has(x) && !NO_HTTP.has(x))) {
    await seed([t], "e2e-lastcall");
    const dry = seam("ok");
    await publishDuePosts(100, dry.opts);
    const n = dry.net.apiCalls().length;
    const userId = await seed([t], "e2e-lastcall");
    const s = seam("ok", n);
    await publishDuePosts(100, s.opts);
    const row = (await targets(userId))[0];
    const last = dry.net.apiCalls()[n - 1];
    // The same request sent again inside this run (status polls and YouTube's "what did you store?"
    // question are reads and may repeat; the mock answers that question "stored", with the video id).
    const shape = (c: { method: string; url: string }) => `${c.method} ${c.url.replace(/\?.*/, "").replace(/\d+/g, "N")}`;
    const resent = last && !/status/.test(last.url) ? s.net.apiCalls().slice(n).filter((c) => !c.stateQuery && shape(c) === shape(last)).length : 0;
    if (resent > 0) fail.push(`${t}: HTTP 500 on ${shape(last)} -> the same request was sent again ${resent}x in the same run (possible double post)`);
    const bad = !row || row.status === "retrying" || row.status === "publishing";
    out.push(`  ${bad || resent ? "✗" : "✓"} ${t.padEnd(16)} ${String(row?.status).padEnd(10)} kind=${String(row?.error_kind).padEnd(10)} 500 on call ${n}/${n}: ${last?.method} ${last?.url.replace(/\?.*/, "").slice(0, 70)}`);
    if (bad) fail.push(`${t}: HTTP 500 on its last request (${last?.method} ${last?.url.replace(/\?.*/, "").slice(0, 80)}) -> ${row?.status}/${row?.error_kind}: will be sent again automatically`);
  }
  console.log(`\n[lastcall] HTTP 500 on the last request of a publish; ${out.filter((l) => l.includes("✓")).length}/${out.length} are not re-sent\n${out.join("\n")}`);
  return fail;
}

/** 429 handling: backoff, X's reset header, nothing re-sent early, recovery on the next attempt. */
async function rateLimit(list: Target[]): Promise<string[]> {
  const fail: string[] = [];
  const pool = getPool();
  const real = list.filter((t) => !REMINDER.has(t) && !NO_HTTP.has(t));
  const userId = await seed(real, "e2e-ratelimit");
  await publishDuePosts(100, seam("429").opts);
  let rows = await targets(userId);
  const notRetrying = rows.filter((r) => r.status !== "retrying" || r.error_kind !== "rate_limit");
  if (notRetrying.length) fail.push(`429: not waiting as rate_limit: ${notRetrying.map((r) => `${r.platform}=${r.status}/${r.error_kind}`).join(", ")}`);
  const early = rows.filter((r) => r.status === "retrying" && secondsAhead(r.next_retry_at) < 110);
  if (early.length) fail.push(`429: next attempt before Retry-After (120 s): ${early.map((r) => r.platform).join(", ")}`);
  const x = rows.find((r) => r.platform === "x");
  if (x) {
    const ahead = secondsAhead(x.next_retry_at);
    console.log(`\n[ratelimit] X said its limit resets in ${X_RESET_IN_SEC}s; next_retry_at is ${Math.round(ahead)}s ahead`);
    if (ahead < X_RESET_IN_SEC - 30) fail.push(`429: X retries in ${Math.round(ahead)}s, before its limit resets (${X_RESET_IN_SEC}s, x-rate-limit-reset)`);
  }
  const waits = rows.filter((r) => r.status === "retrying").map((r) => Math.round(secondsAhead(r.next_retry_at) / 60));
  console.log(`[ratelimit] ${rows.length - notRetrying.length}/${rows.length} waiting as rate_limit; next attempt in ${Math.min(...waits)}-${Math.max(...waits)} min`);

  // A run before the retry time sends nothing.
  const s1 = seam("ok");
  await publishDuePosts(100, s1.opts);
  console.log(`[ratelimit] run before next_retry_at: requests sent ${s1.sent()}`);
  if (s1.sent() > 0) fail.push(`429: ${s1.sent()} requests before next_retry_at`);

  // Second 429 doubles the wait (1 h, then 2 h) and counts the attempt.
  await pool.query(`update socialapp.post_targets t set next_retry_at=now() from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1 and t.status='retrying'`, [userId]);
  await publishDuePosts(100, seam("429").opts);
  rows = await targets(userId);
  const bad2 = rows.filter((r) => r.status !== "retrying" || r.attempt_count !== 2 || secondsAhead(r.next_retry_at) < 7000);
  console.log(`[ratelimit] second 429: ${rows.length - bad2.length}/${rows.length} at attempt 2 with a wait of 2 h or more`);
  if (bad2.length) fail.push(`429: second attempt not backed off: ${bad2.map((r) => `${r.platform}=${r.status} att=${r.attempt_count} +${Math.round(secondsAhead(r.next_retry_at))}s`).join(", ")}`);

  // When the time comes and the network answers, the post goes out once.
  await pool.query(`update socialapp.post_targets t set next_retry_at=now() from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1 and t.status='retrying'`, [userId]);
  const s3 = seam("ok");
  const res = await publishDuePosts(100, s3.opts);
  rows = await targets(userId);
  const unpublished = rows.filter((r) => r.status !== "published" || !r.external_post_id || r.next_retry_at || r.error);
  console.log(`[ratelimit] after the wait: published ${res.published}/${rows.length}`);
  if (unpublished.length) fail.push(`429: not cleanly published after the wait: ${unpublished.map((r) => `${r.platform}=${r.status}`).join(", ")}`);

  // Retries run out: after the 5th automatic attempt the target fails for good.
  const u2 = await seed(real.slice(0, 5), "e2e-ratelimit-giveup");
  for (let i = 0; i < 7; i += 1) {
    await publishDuePosts(100, seam("429").opts);
    await pool.query(`update socialapp.post_targets t set next_retry_at=now() from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1 and t.status='retrying'`, [u2]);
  }
  const gaveUp = await targets(u2);
  const still = gaveUp.filter((r) => r.status !== "failed");
  console.log(`[ratelimit] 7 x 429: ${gaveUp.length - still.length}/${gaveUp.length} failed for good after ${gaveUp[0]?.attempt_count} automatic attempts`);
  if (still.length) fail.push(`429: still retrying after 7 rate limits: ${still.map((r) => `${r.platform} att=${r.attempt_count}`).join(", ")}`);
  return fail;
}

/** WP1 acceptance: a 3-part thread on Bluesky through the real loop, then overlapping follow-up runs. */
async function thread(): Promise<string[]> {
  const fail: string[] = [];
  const pool = getPool();
  const parts = [{ text: "e2e thread part 2" }, { text: "e2e thread part 3" }];
  const followups = (userId: string) =>
    pool.query<{ idx: number; status: string; external_id: string | null; error: string | null }>(
      `select f.idx, f.status, f.external_id, f.error from socialapp.post_target_followups f
       join socialapp.post_targets t on t.id=f.target_id join socialapp.scheduled_posts p on p.id=t.post_id
       where p.user_id=$1 order by f.idx`,
      [userId],
    );
  const replyCalls = (s: ReturnType<typeof seam>) => s.net.apiCalls().filter((c) => /e2e thread part \d/.test(c.body));

  // 1. One run publishes the root, the following run(s) the replies, each once and in order.
  {
    const userId = await seed(["bluesky"], "e2e-thread", parts);
    if (SEED_REFUSED.bluesky) return [`thread: savePostForUser refused the thread: ${SEED_REFUSED.bluesky}`];
    const all = [seam("ok"), seam("ok"), seam("ok")];
    for (const s of all) await publishDuePosts(100, s.opts);
    const root = (await targets(userId))[0];
    const f = await followups(userId);
    const sent = all.flatMap(replyCalls);
    console.log(`\n[thread] bluesky root ${root?.status}; parts ${f.rows.map((r) => `${r.idx}:${r.status}`).join(" ")}; reply requests ${sent.length}`);
    if (root?.status !== "published") fail.push(`thread: root ${root?.status}: ${root?.error ?? ""}`);
    if (f.rows.length !== 2) fail.push(`thread: ${f.rows.length} follow-up rows saved, expected 2`);
    if (f.rows.some((r) => r.status !== "published" || !r.external_id)) fail.push(`thread: parts not published with an id: ${f.rows.map((r) => `${r.idx}=${r.status} ${r.error ?? ""}`).join(", ")}`);
    if (sent.length !== 2) fail.push(`thread: ${sent.length} reply requests for 2 parts`);
    // Each reply must point at the part before it (root -> part 2 -> part 3).
    const parents = sent.map((c) => (JSON.parse(c.body) as { record?: { reply?: { parent?: { uri?: string } } } }).record?.reply?.parent?.uri ?? "");
    if (sent.length === 2 && (!parents[0] || !parents[1] || parents[0] === parents[1])) fail.push(`thread: replies do not chain (parents ${parents.join(" | ")})`);
    const extra = seam("ok");
    await publishDuePosts(100, extra.opts);
    if (extra.sent() > 0) fail.push(`thread: ${extra.sent()} requests on a run after the thread finished`);
  }

  // Parts with a delay only go out once the part before has been live that long: `age` moves the clock.
  const delayed = parts.map((p) => ({ ...p, delayMinutes: 5 }));
  const age = async (userId: string) => {
    await pool.query(`update socialapp.post_targets t set published_at = published_at - interval '1 hour' from socialapp.scheduled_posts p where p.id=t.post_id and p.user_id=$1`, [userId]);
    await pool.query(
      `update socialapp.post_target_followups f set published_at = f.published_at - interval '1 hour'
       from socialapp.post_targets t join socialapp.scheduled_posts p on p.id=t.post_id where t.id=f.target_id and p.user_id=$1`,
      [userId],
    );
  };

  // 2. Delayed parts wait; once due, three overlapping runs per round still send each part once.
  {
    const userId = await seed(["bluesky"], "e2e-thread-concurrent", delayed);
    const first = seam("ok");
    await publishDuePosts(100, first.opts);
    const early = replyCalls(first).length;
    let sent = 0;
    for (let round = 0; round < 3; round += 1) {
      await age(userId);
      const runs = [seam("ok"), seam("ok"), seam("ok")];
      await Promise.all(runs.map((r) => publishDuePosts(100, r.opts)));
      sent += runs.flatMap(replyCalls).length;
    }
    const f = await followups(userId);
    console.log(`[thread] delayed parts: sent before the delay ${early}; overlapping runs: parts ${f.rows.map((r) => `${r.idx}:${r.status}`).join(" ")}, reply requests ${sent}`);
    if (early !== 0) fail.push(`thread: ${early} parts went out before their delay had passed`);
    if (sent !== 2) fail.push(`thread: overlapping runs sent ${sent} reply requests for 2 parts`);
    if (f.rows.some((r) => r.status !== "published")) fail.push(`thread: parts after overlapping runs: ${f.rows.map((r) => `${r.idx}=${r.status}`).join(", ")}`);
  }

  // 3. A failed part warns on the target, stops the chain and never re-posts the root.
  {
    const userId = await seed(["bluesky"], "e2e-thread-fail", delayed);
    await publishDuePosts(100, seam("ok").opts);
    const rootBefore = (await targets(userId))[0];
    await age(userId);
    await publishDuePosts(100, seam("500").opts);
    await age(userId);
    const after = seam("ok");
    await publishDuePosts(100, after.opts);
    await age(userId);
    const later = seam("ok");
    await publishDuePosts(100, later.opts);
    const root = (await targets(userId))[0];
    const f = await followups(userId);
    const w = await pool.query<{ warning: string | null }>("select warning from socialapp.post_targets where id=$1", [root.id]);
    console.log(`[thread] part 2 failing: root ${root.status}, parts ${f.rows.map((r) => `${r.idx}:${r.status}`).join(" ")}, warning ${w.rows[0]?.warning ? "set" : "missing"}, requests afterwards ${after.sent() + later.sent()}`);
    if (root.status !== "published" || root.external_post_id !== rootBefore.external_post_id) fail.push("thread: the root changed after a failed part");
    if (!w.rows[0]?.warning) fail.push("thread: a failed part did not set post_targets.warning");
    if (f.rows[0]?.status !== "failed") fail.push(`thread: failed part is '${f.rows[0]?.status}'`);
    if (f.rows[1]?.status === "published") fail.push("thread: part 3 was posted although part 2 failed");
    if (after.sent() + later.sent() > 0) fail.push(`thread: ${after.sent() + later.sent()} requests after a failed part (root or parts sent again)`);
  }

  // 4. A part left in 'publishing' by a crashed run is failed after 20 minutes, never sent again.
  {
    const userId = await seed(["bluesky"], "e2e-thread-crash", delayed);
    await publishDuePosts(100, seam("ok").opts);
    await pool.query(
      `update socialapp.post_target_followups f set status='publishing', claimed_at=now() - interval '30 minutes'
       from socialapp.post_targets t join socialapp.scheduled_posts p on p.id=t.post_id where t.id=f.target_id and p.user_id=$1 and f.idx=0`,
      [userId],
    );
    await age(userId);
    const s = seam("ok");
    await publishDuePosts(100, s.opts);
    const f = await followups(userId);
    console.log(`[thread] crashed part: parts ${f.rows.map((r) => `${r.idx}:${r.status}`).join(" ")}, requests sent ${s.sent()}`);
    if (f.rows[0]?.status !== "failed") fail.push(`thread: crashed part is '${f.rows[0]?.status}', expected failed`);
    if (s.sent() > 0) fail.push(`thread: ${s.sent()} requests after a crashed part (possible double reply)`);
  }
  return fail;
}

/** Repeating posts: publishing one occurrence schedules exactly one next occurrence, also under overlapping runs. */
async function repeat(): Promise<string[]> {
  const fail: string[] = [];
  const pool = getPool();
  const userId = await seed(["bluesky", "telegram"], "e2e-repeat", undefined, { every: "week", interval: 1 });
  for (const t of ["bluesky", "telegram"] as Target[]) if (SEED_REFUSED[t]) return [`repeat: savePostForUser refused the repeat: ${SEED_REFUSED[t]}`];
  const runs = [seam("ok"), seam("ok"), seam("ok")];
  await Promise.all(runs.map((r) => publishDuePosts(100, r.opts)));
  await publishDuePosts(100, seam("ok").opts);
  const posts = await pool.query<{ status: string; repeat_parent_id: string | null; ahead: number; caption: string }>(
    `select status, repeat_parent_id, extract(epoch from scheduled_at - now())/86400 as ahead, caption from socialapp.scheduled_posts where user_id=$1 order by scheduled_at`,
    [userId],
  );
  const published = posts.rows.filter((r) => r.status === "published");
  const next = posts.rows.filter((r) => r.status === "scheduled");
  console.log(`\n[repeat] weekly posts after 4 runs: ${published.length} published, ${next.length} next occurrence(s) ${next.map((r) => `+${Number(r.ahead).toFixed(1)}d`).join(" ")}`);
  if (published.length !== 2) fail.push(`repeat: ${published.length} of 2 posts published`);
  if (next.length !== 2) fail.push(`repeat: ${next.length} next occurrences for 2 repeating posts (expected one each)`);
  if (next.some((r) => !r.repeat_parent_id || Number(r.ahead) < 6.5 || Number(r.ahead) > 7.5)) fail.push(`repeat: next occurrence not one week ahead / not linked: ${next.map((r) => Number(r.ahead).toFixed(2)).join(", ")}`);
  // The next occurrences are a week away: another run must not touch the network.
  const later = seam("ok");
  await publishDuePosts(100, later.opts);
  if (later.sent() > 0) fail.push(`repeat: ${later.sent()} requests for occurrences that are not due yet`);
  return fail;
}

function printMatrix() {
  const modes = MODES.filter((m) => Object.values(matrix).some((r) => r[m]));
  if (modes.length === 0) return;
  console.log(`\nResult per network (✓ = as expected):\n  ${"network".padEnd(16)} ${modes.map((m) => m.padEnd(24)).join("")}`);
  for (const [p, r] of Object.entries(matrix).sort()) console.log(`  ${p.padEnd(16)} ${modes.map((m) => (r[m] ?? "-").padEnd(24)).join("")}`);
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--trace" && a !== "--keep");
  const si = args.indexOf("--scenario");
  const scenario = si >= 0 ? args.splice(si, 2)[1] : "all";
  const list = (args.length ? args : ALL_TARGETS) as Target[];
  const unknown = list.filter((t) => !ALL_TARGETS.includes(t));
  if (unknown.length) throw new Error(`unknown network: ${unknown.join(", ")}`);
  const modes: Mode[] = scenario === "all" || scenario === "modes" ? MODES : MODES.includes(scenario as Mode) ? [scenario as Mode] : [];
  const failures: string[] = [];
  for (const m of modes) failures.push(...(await runMode(m, list)).map((f) => `[${m}] ${f}`));
  if (scenario === "all" || scenario === "safety") failures.push(...(await safety(list)).map((f) => `[safety] ${f}`));
  if (scenario === "all" || scenario === "lastcall") failures.push(...(await lastCall(list)).map((f) => `[lastcall] ${f}`));
  if (scenario === "all" || scenario === "ratelimit") failures.push(...(await rateLimit(list)).map((f) => `[ratelimit] ${f}`));
  if (scenario === "all" || scenario === "thread") failures.push(...(await thread()).map((f) => `[thread] ${f}`));
  if (scenario === "all" || scenario === "repeat") failures.push(...(await repeat()).map((f) => `[repeat] ${f}`));
  printMatrix();
  // Leave the DB clean: the e2e user and everything it owns goes away.
  if (!process.argv.includes("--keep")) await getPool().query("delete from socialapp.users where email=$1", [E2E_EMAIL]);
  console.log(failures.length ? `\nFAIL (${failures.length}):\n  ${failures.join("\n  ")}` : "\nALL E2E CHECKS PASSED");
  await getPool().end();
  process.exit(failures.length ? 1 : 0);
}

main().catch(async (err) => {
  console.error("e2e run failed:", err instanceof Error ? err.stack : err);
  await getPool().end().catch(() => undefined);
  process.exit(1);
});
