// Server only: stores raw Meta webhook payloads in socialapp.events with the owning Poskoo user when the
// account is known (so account deletion removes them; the daily job purges them after 30 days).
import { query } from "@/lib/db";

/** entry[].id values of a Meta webhook body (Instagram user ids or Page ids). */
export function webhookEntryIds(body: unknown): string[] {
  if (typeof body !== "object" || body === null) return [];
  const entry = (body as { entry?: unknown }).entry;
  if (!Array.isArray(entry)) return [];
  const ids = new Set<string>();
  for (const e of entry) {
    const id = typeof e === "object" && e !== null ? (e as { id?: unknown }).id : undefined;
    if (typeof id === "string" && id !== "") ids.add(id);
    else if (typeof id === "number") ids.add(String(id));
  }
  return [...ids];
}

/** The Poskoo user owning the Instagram account (or its Page) the payload is for, or null. */
export async function resolveMetaEventOwner(body: unknown): Promise<string | null> {
  const ids = webhookEntryIds(body);
  if (ids.length === 0) return null;
  const rows = await query<{ user_id: string }>(
    `select user_id from socialapp.social_accounts
     where platform='instagram' and (external_id = any($1::text[]) or page_id = any($1::text[]))
     order by (status='active') desc limit 1`,
    [ids],
  );
  return rows[0]?.user_id ?? null;
}

/** Inserts the payload with its owner (null when no connected account matches). */
export async function storeMetaEvent(body: unknown): Promise<void> {
  const object =
    typeof body === "object" && body !== null && typeof (body as { object?: unknown }).object === "string"
      ? (body as { object: string }).object
      : null;
  let owner: string | null = null;
  try {
    owner = await resolveMetaEventOwner(body);
  } catch {
    owner = null;
  }
  await query("insert into socialapp.events (user_id, source, type, payload) values ($1, $2, $3, $4::jsonb)", [
    owner,
    "meta",
    object,
    JSON.stringify(body),
  ]);
}
