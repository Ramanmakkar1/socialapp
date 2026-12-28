// Server only: disconnect / delete connected Meta accounts' data (deauthorize + data-deletion callbacks for
// Instagram, Facebook and Threads, the Disconnect button) and the retention purges run by the daily job.
import { createHash } from "node:crypto";
import { getPool, query } from "@/lib/db";
import { newConfirmationCode } from "@/lib/signedRequest";

/** Every platform whose rows can be keyed by a Meta user id (Facebook Pages publish through the Instagram row). */
export const META_PLATFORMS = ["instagram", "facebook", "threads"] as const;
export type MetaPlatform = (typeof META_PLATFORMS)[number];

/** Days a disconnected account's contacts, DM text and webhook events are kept before the purge. */
export const DISCONNECTED_RETENTION_DAYS = 30;
/** Days raw Meta webhook payloads are kept. */
export const META_EVENT_RETENTION_DAYS = 30;

export function hashExternalId(id: string): string {
  return createHash("sha256").update(`instagram:${id}`, "utf8").digest("hex");
}

// Accounts matching the Meta user id from a signed_request (professional id, Threads user id or app-scoped id).
export async function findAccountIdsByMetaUser(
  metaUserId: string,
  platforms: readonly string[] = META_PLATFORMS,
): Promise<string[]> {
  try {
    const rows = await query<{ id: string }>(
      "select id from socialapp.social_accounts where platform = any($2::text[]) and (external_id=$1 or app_user_id=$1 or starts_with(external_id, $1 || '#moved-'))",
      [metaUserId, [...platforms]]
    );
    return rows.map((r) => r.id);
  } catch {
    // app_user_id column missing (migration 012 not applied yet): match the external id only.
    const rows = await query<{ id: string }>(
      "select id from socialapp.social_accounts where platform = any($2::text[]) and external_id=$1",
      [metaUserId, [...platforms]]
    );
    return rows.map((r) => r.id);
  }
}

// Deauthorize / Disconnect: keep the row (so history and rules stay), wipe the tokens. The row's
// disconnected_at (migration 061 trigger) starts the 30-day clock of purgeDisconnectedAccountData.
export async function disconnectAccounts(accountIds: string[]): Promise<number> {
  if (accountIds.length === 0) return 0;
  const rows = await query<{ id: string }>(
    `update socialapp.social_accounts
     set status='disconnected', access_token_enc=null, refresh_token_enc=null, token_expires_at=null, updated_at=now()
     where id = any($1::uuid[]) returning id`,
    [accountIds]
  );
  // Extra secrets of the newer networks (Bluesky app password). Column from migration 040.
  await query("update socialapp.social_accounts set secret_enc=null where id = any($1::uuid[]) and secret_enc is not null", [accountIds]).catch(() => undefined);
  await query(
    "update socialapp.dm_queue set status='skipped', last_error='Account disconnected' where social_account_id = any($1::uuid[]) and status='pending'",
    [accountIds]
  );
  return rows.length;
}

type Runner = { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> };

/** Raw Meta webhook events that mention this account (entry[].id is the IG user id or the Page id). */
async function deleteAccountEvents(run: Runner, externalId: string, pageId: string | null): Promise<void> {
  const ids = [externalId, pageId].filter((x): x is string => typeof x === "string" && x !== "");
  for (const id of ids) {
    await run.query(
      "delete from socialapp.events where source='meta' and payload->'entry' @> jsonb_build_array(jsonb_build_object('id', $1::text))",
      [id]
    );
  }
}

// Data deletion: remove tokens, posts, messages, contacts and raw webhook events for these accounts.
export async function deleteAccountData(accountIds: string[]): Promise<number> {
  if (accountIds.length === 0) return 0;
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const accounts = await client.query<{ id: string; user_id: string; external_id: string; page_id: string | null }>(
      "select id, user_id, external_id, page_id from socialapp.social_accounts where id = any($1::uuid[]) for update",
      [accountIds]
    );
    for (const a of accounts.rows) {
      await client.query("delete from socialapp.dm_queue where social_account_id=$1", [a.id]);
      await client.query("delete from socialapp.contacts where social_account_id=$1", [a.id]);
      // Posts that only targeted this account go away entirely; multi-platform posts lose this target.
      const posts = await client.query<{ post_id: string }>(
        "delete from socialapp.post_targets where social_account_id=$1 returning post_id",
        [a.id]
      );
      const postIds = posts.rows.map((r) => r.post_id);
      if (postIds.length > 0) {
        await client.query(
          `delete from socialapp.scheduled_posts p where p.id = any($1::uuid[]) and p.user_id=$2
           and not exists (select 1 from socialapp.post_targets t where t.post_id = p.id)`,
          [postIds, a.user_id]
        );
      }
      await deleteAccountEvents(client as unknown as Runner, a.external_id, a.page_id);
      await client.query("delete from socialapp.social_accounts where id=$1", [a.id]);
    }
    await client.query("commit");
    return accounts.rows.length;
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Ends a deletion request: deletes the matching accounts and marks the request completed / not_found. */
async function finishDeletion(code: string, metaUserId: string, platforms: readonly string[]): Promise<"completed" | "not_found"> {
  const ids = await findAccountIdsByMetaUser(metaUserId, platforms);
  const deleted = await deleteAccountData(ids);
  const status = deleted > 0 ? "completed" : "not_found";
  await query(
    `update socialapp.data_deletion_requests set status=$2, accounts_deleted=$3, completed_at=now(), meta_user_id=null, last_error=null,
     attempts=attempts+1 where code=$1`,
    [code, status, deleted]
  );
  return status;
}

/**
 * Meta data-deletion callback: records the request, deletes every matching account (Instagram, Facebook and
 * Threads by default) and returns the confirmation code. A failure leaves the request 'received' with the
 * Meta user id kept so retryPendingDeletions (daily job) finishes it.
 */
export async function handleDataDeletionRequest(
  metaUserId: string,
  platform: MetaPlatform,
  platforms: readonly string[] = META_PLATFORMS,
): Promise<{ code: string; status: "completed" | "not_found" | "received" }> {
  const code = newConfirmationCode();
  await query(
    "insert into socialapp.data_deletion_requests (code, platform, external_id_hash, status, meta_user_id) values ($1, $2, $3, 'received', $4)",
    [code, platform, hashExternalId(metaUserId), metaUserId]
  );
  try {
    return { code, status: await finishDeletion(code, metaUserId, platforms) };
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error(`${platform} data deletion failed`, message);
    await query(
      "update socialapp.data_deletion_requests set attempts=attempts+1, last_error=$2 where code=$1",
      [code, message.slice(0, 500)]
    ).catch(() => undefined);
    return { code, status: "received" };
  }
}

/** Platforms a request recorded under `platform` covers (Threads callbacks are signed by the Threads app). */
function platformsFor(platform: string): readonly string[] {
  return platform === "threads" ? ["threads"] : META_PLATFORMS;
}

/** Daily: retry deletion requests still 'received' after an hour. Returns how many finished. */
export async function retryPendingDeletions(limit = 50): Promise<{ retried: number; finished: number; failed: number }> {
  const rows = await query<{ code: string; platform: string; meta_user_id: string | null; attempts: number }>(
    `select code, platform, meta_user_id, attempts from socialapp.data_deletion_requests
     where status='received' and requested_at < now() - interval '1 hour' order by requested_at limit $1`,
    [limit]
  );
  let finished = 0;
  let failed = 0;
  for (const r of rows) {
    if (!r.meta_user_id) {
      // Recorded before migration 061: the id is only stored as a hash, so it needs a person.
      console.error("data deletion request needs manual completion (no stored id)", r.code);
      failed += 1;
      continue;
    }
    try {
      await finishDeletion(r.code, r.meta_user_id, platformsFor(r.platform));
      finished += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : "unknown error";
      await query(
        "update socialapp.data_deletion_requests set attempts=attempts+1, last_error=$2 where code=$1",
        [r.code, message.slice(0, 500)]
      ).catch(() => undefined);
      if (r.attempts + 1 >= 3) console.error("data deletion still failing after retries", r.code, message);
    }
  }
  return { retried: rows.length, finished, failed };
}

/** Daily: delete raw Meta webhook payloads older than META_EVENT_RETENTION_DAYS. */
export async function purgeOldMetaEvents(days = META_EVENT_RETENTION_DAYS): Promise<number> {
  const rows = await query<{ id: string }>(
    "delete from socialapp.events where source='meta' and received_at < now() - make_interval(days => $1) returning id",
    [days]
  );
  return rows.length;
}

/**
 * Daily: accounts disconnected (or deauthorized) for DISCONNECTED_RETENTION_DAYS and not reconnected lose their
 * contacts, DM queue (message text) and raw webhook events. The account row and published-post history stay.
 */
export async function purgeDisconnectedAccountData(days = DISCONNECTED_RETENTION_DAYS, limit = 200): Promise<number> {
  const accounts = await query<{ id: string; external_id: string; page_id: string | null }>(
    `select a.id, a.external_id, a.page_id from socialapp.social_accounts a
     where a.status='disconnected' and a.disconnected_at < now() - make_interval(days => $1)
       and (exists (select 1 from socialapp.contacts c where c.social_account_id = a.id)
         or exists (select 1 from socialapp.dm_queue q where q.social_account_id = a.id)
         or (a.platform = 'instagram' and exists (select 1 from socialapp.events e where e.source='meta'
              and (e.payload->'entry' @> jsonb_build_array(jsonb_build_object('id', a.external_id))
                or (a.page_id is not null and e.payload->'entry' @> jsonb_build_array(jsonb_build_object('id', a.page_id)))))))
     order by a.disconnected_at limit $2`,
    [days, limit]
  );
  const pool = getPool() as unknown as Runner;
  for (const a of accounts) {
    await query("delete from socialapp.dm_queue where social_account_id=$1", [a.id]);
    await query("delete from socialapp.contacts where social_account_id=$1", [a.id]);
    await deleteAccountEvents(pool, a.external_id, a.page_id);
  }
  return accounts.length;
}
