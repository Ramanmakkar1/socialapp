// Server only: thread chains and follow-up comments. A post can carry extra parts ("thread") that go
// out after the main post, on the same account: replies on thread networks (Threads, X, Bluesky,
// Mastodon, ...) or comments under the post (Instagram, Facebook). Composer -> savePost stores them in
// scheduled_posts.thread and one post_target_followups row per part per target (migration 070);
// publishDueFollowups (called by the publish job) sends them one at a time.
//
// Rules that keep a chain from ever double-posting:
// - a part is claimable only when the part before it (or the main post, for part 0) is published and
//   its delay has passed; the claim is one UPDATE ... SKIP LOCKED, so two runs never claim the same part;
// - each part's id is stored before the next part can be claimed;
// - a failed part fails only itself (later parts are skipped) and sets post_targets.warning; the main
//   post is never touched or re-posted; a part stuck in 'publishing' is failed, never re-sent.
import { decryptToken } from "@/lib/crypto";
import { getPool } from "@/lib/db";
import { FB_GRAPH, graphBaseFor } from "@/lib/graphHost";
import { THREADS_GRAPH } from "@/lib/threadsPublish";
import { capabilitiesOf, supportsFollowups } from "@/lib/networks/capabilities";
import { isNetworkId, mediaItems, obj, redact, str, type Fetch, type MediaItem, type NetAccount, type NetworkId, type PublishInput, type PublishOutcome } from "@/lib/networks/common";
import { NETWORKS } from "@/lib/networks/registry";
import { ensureFreshAccount } from "@/lib/networks/publish";
import { loadUserAccount } from "@/lib/networks/store";
import { checkCaption, type PlatformId } from "@/lib/platforms";
import { captionForTarget } from "@/lib/captionLinks";

export type ThreadPart = { text: string; media: string[]; delayMinutes: number };

export const MAX_THREAD_PARTS = 25;
export const MAX_PART_DELAY_MINUTES = 7 * 24 * 60;
export const STUCK_FOLLOWUP_MS = 20 * 60 * 1000;

/** Composer / API input -> clean parts (empty parts dropped, delay clamped to 0..7 days). */
export function parseThread(raw: unknown): ThreadPart[] {
  if (!Array.isArray(raw)) return [];
  const out: ThreadPart[] = [];
  for (const item of raw) {
    const row = typeof item === "string" ? { text: item } : obj(item);
    const text = typeof row.text === "string" ? row.text.trim() : "";
    const media = Array.isArray(row.media) ? row.media.filter((u): u is string => typeof u === "string" && u.trim() !== "").map((u) => u.trim()).slice(0, 4) : [];
    if (!text && media.length === 0) continue;
    const delay = Math.round(Number(row.delayMinutes ?? row.delay_minutes ?? 0));
    out.push({ text, media, delayMinutes: Number.isFinite(delay) ? Math.min(Math.max(delay, 0), MAX_PART_DELAY_MINUTES) : 0 });
  }
  return out;
}

/** Hand-written follow-up calls (Meta networks) plus registry networks that have a reply adapter. */
export function followupsWired(platform: string): boolean {
  if (!supportsFollowups(platform)) return false;
  if (platform === "instagram" || platform === "facebook" || platform === "threads") return true;
  return isNetworkId(platform) && typeof NETWORKS[platform].reply === "function";
}

/** The platforms of this post whose follow-ups will actually be sent. */
export function followupPlatforms(platforms: string[]): string[] {
  return platforms.filter(followupsWired);
}

/**
 * Per-network limits for the parts: number of parts and each part's length (same counter as the
 * main caption). Only platforms that take follow-ups are checked; the others ignore the thread.
 */
export function threadError(platforms: PlatformId[], parts: ThreadPart[], maxOverride: Partial<Record<string, number | null>> = {}): string | null {
  if (parts.length === 0) return null;
  if (parts.length > MAX_THREAD_PARTS) return `A thread can have up to ${MAX_THREAD_PARTS} extra parts.`;
  for (const platform of followupPlatforms(platforms) as PlatformId[]) {
    const cap = capabilitiesOf(platform);
    const label = labelOf(platform);
    if (parts.length > cap.maxFollowups) {
      return `${label} takes up to ${cap.maxFollowups} ${cap.comment ? "follow-up comments" : "thread parts"} after the post. Remove some parts or untick ${label}.`;
    }
    for (let i = 0; i < parts.length; i += 1) {
      if (!parts[i].text) return `Part ${i + 2} of the thread needs text for ${label}.`;
      const check = checkCaption(platform, parts[i].text, maxOverride[platform] ?? null);
      if (check.errors.length > 0) return `Part ${i + 2} of the thread: ${check.errors[0]}`;
    }
  }
  return null;
}

function labelOf(platform: string): string {
  return ({ instagram: "Instagram", facebook: "Facebook", threads: "Threads", x: "X", bluesky: "Bluesky", mastodon: "Mastodon" } as Record<string, string>)[platform] ?? platform;
}

// ---------------------------------------------------------------------------------------------
// Worker

export type ClaimedFollowup = {
  id: string;
  target_id: string;
  idx: number;
  text: string;
  media: unknown;
  platform: string;
  post_id: string;
  user_id: string;
  social_account_id: string | null;
  external_post_id: string | null;
  reply_ref: unknown;
  net_options: unknown;
  prev_id: string | null;
  prev_meta: unknown;
};

const CLAIM_SQL = `
with due as (
  select f.id from socialapp.post_target_followups f
  join socialapp.post_targets t on t.id = f.target_id
  left join socialapp.post_target_followups prev on prev.target_id = f.target_id and prev.idx = f.idx - 1
  where f.status = 'pending' and t.status = 'published'
    and (f.idx = 0 or prev.status = 'published')
    and coalesce(prev.published_at, t.published_at) + f.delay_minutes * interval '1 minute' <= now()
  order by f.created_at, f.idx
  limit $1
  for update of f skip locked
), claimed as (
  update socialapp.post_target_followups f set status = 'publishing', claimed_at = now()
  from due where f.id = due.id and f.status = 'pending'
  returning f.id, f.target_id, f.idx, f.text, f.media
)
select c.id, c.target_id, c.idx, c.text, c.media, t.platform, t.post_id, p.user_id, t.social_account_id,
  t.external_post_id, t.reply_ref, t.net_options, prev.external_id as prev_id, prev.meta as prev_meta
from claimed c
join socialapp.post_targets t on t.id = c.target_id
join socialapp.scheduled_posts p on p.id = t.post_id
left join socialapp.post_target_followups prev on prev.target_id = c.target_id and prev.idx = c.idx - 1`;

/** Claim up to `limit` due follow-ups (one statement, SKIP LOCKED: overlapping runs never share a part). */
export async function claimDueFollowups(limit: number): Promise<ClaimedFollowup[]> {
  const res = await getPool().query<ClaimedFollowup>(CLAIM_SQL, [limit]);
  return res.rows;
}

async function savePublished(id: string, externalId: string, meta: Record<string, unknown> | undefined): Promise<void> {
  await getPool().query(
    "update socialapp.post_target_followups set status='published', external_id=$2, meta=$3::jsonb, published_at=now(), error=null where id=$1",
    [id, externalId, meta ? JSON.stringify(meta) : null],
  );
}

/** Fail one part, skip the parts after it, and show a warning on the (already live) post. */
async function saveFailed(row: Pick<ClaimedFollowup, "id" | "target_id" | "idx">, error: string): Promise<void> {
  const pool = getPool();
  await pool.query("update socialapp.post_target_followups set status='failed', error=$2 where id=$1", [row.id, error.slice(0, 500)]);
  await pool.query("update socialapp.post_target_followups set status='skipped' where target_id=$1 and idx>$2 and status='pending'", [row.target_id, row.idx]);
  await pool.query("update socialapp.post_targets set warning=$2 where id=$1", [
    row.target_id,
    `The post is live, but part ${row.idx + 2} of the thread didn't go out: ${error}`.slice(0, 500),
  ]);
}

/** Parts left in 'publishing' by a crashed run: we can't know if they went out, so fail (never re-send). */
export async function recoverStuckFollowups(staleMs = STUCK_FOLLOWUP_MS): Promise<number> {
  const res = await getPool().query<{ id: string; target_id: string; idx: number }>(
    `update socialapp.post_target_followups set status='failed', error=$1
     where status='publishing' and claimed_at < now() - ($2::int * interval '1 millisecond') returning id, target_id, idx`,
    ["Publishing was interrupted. Check the post: if this part is missing, add it by hand.", staleMs],
  );
  for (const r of res.rows) {
    await getPool().query("update socialapp.post_target_followups set status='skipped' where target_id=$1 and idx>$2 and status='pending'", [r.target_id, r.idx]);
    await getPool().query("update socialapp.post_targets set warning=$2 where id=$1", [
      r.target_id,
      `The post is live, but part ${r.idx + 2} of the thread was interrupted. Check the post and add any missing part by hand.`,
    ]);
  }
  return res.rows.length;
}

export type ReplyRef = { parentId: string; rootId: string; parentMeta?: Record<string, unknown> };

/** Where part `idx` hangs: part 0 under the main post, later parts under the part before. */
export function replyRefFor(row: Pick<ClaimedFollowup, "idx" | "external_post_id" | "reply_ref" | "prev_id" | "prev_meta">): ReplyRef | null {
  const rootRef = obj(row.reply_ref);
  const rootId = str(rootRef.id) || str(row.external_post_id);
  if (!rootId) return null;
  const rootMeta = obj(rootRef.meta);
  if (row.idx === 0) return { parentId: rootId, rootId, parentMeta: rootMeta };
  if (!row.prev_id) return null;
  // Bluesky needs the root's cid on every reply: pass it along with the parent's meta.
  const prevMeta = obj(row.prev_meta);
  const rootCid = str(rootMeta.cid);
  return { parentId: row.prev_id, rootId, parentMeta: rootCid ? { ...prevMeta, rootCid } : prevMeta };
}

export type FollowupDeps = {
  fetchImpl?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Replaces the registry adapter call (test seam, same shape as publishDuePosts' publish). */
  publish?: (platform: NetworkId, input: PublishInput) => Promise<PublishOutcome>;
  claim?: (limit: number) => Promise<ClaimedFollowup[]>;
  markPublished?: (id: string, externalId: string, meta?: Record<string, unknown>) => Promise<void>;
  markFailed?: (row: ClaimedFollowup, error: string) => Promise<void>;
  loadAccount?: (userId: string, platform: NetworkId, accountId: string) => Promise<NetAccount | null>;
  ensureFresh?: (account: NetAccount) => Promise<NetAccount>;
  /** Meta accounts (Instagram / Facebook Page / Threads): token + external id by social_accounts id. */
  loadMetaAccount?: (accountId: string) => Promise<MetaAccount | null>;
  /** Caption link shortening (default captionForTarget, src/lib/captionLinks.ts). */
  shorten?: typeof captionForTarget;
};

export type MetaAccount = { externalId: string; pageId: string | null; token: string; authType: string | null };

async function defaultLoadMetaAccount(accountId: string): Promise<MetaAccount | null> {
  const res = await getPool().query<{ external_id: string; page_id: string | null; access_token_enc: string | null; auth_type: string | null }>(
    "select external_id, page_id, access_token_enc, auth_type from socialapp.social_accounts where id=$1 and status='active'",
    [accountId],
  );
  const row = res.rows[0];
  if (!row?.access_token_enc) return null;
  try {
    return { externalId: row.external_id, pageId: row.page_id, token: decryptToken(row.access_token_enc), authType: row.auth_type };
  } catch {
    return null;
  }
}

async function graphPost(fetchImpl: Fetch, url: string, token: string, fields: Record<string, string>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...fields, access_token: token }),
    });
    const text = await res.text().catch(() => "");
    let json: Record<string, unknown> = {};
    try {
      json = obj(JSON.parse(text));
    } catch {
      // not JSON
    }
    if (!res.ok) {
      const message = str(obj(json.error).message) || text.slice(0, 200) || `HTTP ${res.status}`;
      return { ok: false, error: redact(`HTTP ${res.status}: ${message}`, token) };
    }
    const id = str(json.id);
    return id ? { ok: true, id } : { ok: false, error: "the network returned no id" };
  } catch (err) {
    return { ok: false, error: redact(`network: ${err instanceof Error ? err.message : String(err)}`, token) };
  }
}

/** Instagram / Facebook: a comment under the main post. Threads: a reply container, then publish. */
export async function sendMetaFollowup(
  platform: "instagram" | "facebook" | "threads",
  account: MetaAccount,
  ref: ReplyRef,
  text: string,
  fetchImpl: Fetch = fetch,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (platform === "instagram") {
    return graphPost(fetchImpl, `${graphBaseFor(account.authType)}/${encodeURIComponent(ref.rootId)}/comments`, account.token, { message: text });
  }
  if (platform === "facebook") {
    return graphPost(fetchImpl, `${FB_GRAPH}/${encodeURIComponent(ref.rootId)}/comments`, account.token, { message: text });
  }
  const container = await graphPost(fetchImpl, `${THREADS_GRAPH}/${encodeURIComponent(account.externalId)}/threads`, account.token, {
    media_type: "TEXT",
    text,
    reply_to_id: ref.parentId,
  });
  if (!container.ok) return container;
  return graphPost(fetchImpl, `${THREADS_GRAPH}/${encodeURIComponent(account.externalId)}/threads_publish`, account.token, { creation_id: container.id });
}

export type FollowupResult = { published: number; failed: number; recovered: number };

export async function publishDueFollowups(limit = 20, deps: FollowupDeps = {}): Promise<FollowupResult> {
  const result: FollowupResult = { published: 0, failed: 0, recovered: 0 };
  const fetchImpl = deps.fetchImpl ?? fetch;
  const claim = deps.claim ?? claimDueFollowups;
  const markPublished = deps.markPublished ?? savePublished;
  const markFailed = deps.markFailed ?? saveFailed;
  const loadAccount = deps.loadAccount ?? loadUserAccount;
  const ensureFresh = deps.ensureFresh ?? ensureFreshAccount;
  const loadMetaAccount = deps.loadMetaAccount ?? defaultLoadMetaAccount;
  if (!deps.claim) {
    try {
      result.recovered = await recoverStuckFollowups();
    } catch (err) {
      console.error("followups: stuck recovery failed", err instanceof Error ? err.message : err);
    }
  }
  // One part per claim, so a chain's next part (claimable once this one is stored) can go in the same run.
  for (let n = 0; n < limit; n += 1) {
    let rows: ClaimedFollowup[];
    try {
      rows = await claim(1);
    } catch (err) {
      console.error("followups: claim failed", err instanceof Error ? err.message : err);
      break;
    }
    if (rows.length === 0) break;
    for (const row of rows) {
      let secret = "";
      try {
        const ref = replyRefFor(row);
        if (!ref) throw new Error("the post it replies to has no id");
        if (!row.social_account_id) throw new Error("the account that published the post is gone");
        // Links shortened like the main post (WP5); never throws, Instagram skipped inside.
        const text = await (deps.shorten ?? captionForTarget)(row.user_id, row.post_id, row.platform, row.text);
        let outcome: { ok: true; id: string; meta?: Record<string, unknown> } | { ok: false; error: string };
        if (row.platform === "instagram" || row.platform === "facebook" || row.platform === "threads") {
          const account = await loadMetaAccount(row.social_account_id);
          if (!account) throw new Error("the account needs reconnecting");
          secret = account.token;
          outcome = await sendMetaFollowup(row.platform, account, ref, text, fetchImpl);
        } else if (isNetworkId(row.platform)) {
          const platform = row.platform;
          const adapter = NETWORKS[platform];
          if (!adapter.reply && !deps.publish) throw new Error("this network does not support threads");
          let account = await loadAccount(row.user_id, platform, row.social_account_id);
          if (!account) throw new Error("the account needs reconnecting");
          account = await ensureFresh(account);
          secret = account.accessToken;
          const input: PublishInput = {
            account,
            text,
            media: mediaItems(row.media) as MediaItem[],
            options: obj(row.net_options),
            idempotencyKey: `${row.target_id}:${row.idx}`,
            fetchImpl,
            ...(deps.sleep ? { sleep: deps.sleep } : {}),
            reply: ref,
          };
          outcome = deps.publish ? await deps.publish(platform, input) : await adapter.reply!(input);
        } else {
          throw new Error("this network does not support threads");
        }
        if (outcome.ok) {
          await markPublished(row.id, outcome.id, outcome.meta);
          result.published += 1;
        } else {
          await markFailed(row, redact(outcome.error, secret));
          result.failed += 1;
        }
      } catch (err) {
        const message = redact(err instanceof Error ? err.message : String(err), secret);
        await markFailed(row, message).catch(() => undefined);
        result.failed += 1;
      }
    }
  }
  return result;
}
