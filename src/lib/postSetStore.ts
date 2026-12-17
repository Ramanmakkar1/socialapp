// Sets, the database part (socialapp.post_sets, migration 058). Every function takes the WORKSPACE
// OWNER's user id. Reads degrade to "no sets" before the migration has run; writes return a
// friendly error instead of throwing.
import { isDbConfigured, query } from "@/lib/db";
import { UUID_RE } from "@/lib/postMutations";
import { cleanSetContent, cleanSetName, SET_LIMIT, setContentError, type PostSet } from "@/lib/postSets";

export type SetStoreResult = { ok: true } | { ok: false; error: string };
export type SaveSetResult = { ok: true; id: string; updated: boolean } | { ok: false; error: string };

const NOT_READY = "Sets are not available on this server yet. Please try again later.";
const NOT_FOUND = "That set no longer exists. Reload the page.";

type Row = { id: string; name: string; content: unknown };

function errorCode(err: unknown): unknown {
  return (err as { code?: unknown })?.code;
}

function isMissingSchema(err: unknown): boolean {
  const code = errorCode(err);
  return code === "42P01" || code === "42703";
}

function failure(err: unknown, fallback: string): { ok: false; error: string } {
  if (isMissingSchema(err)) return { ok: false, error: NOT_READY };
  if (errorCode(err) === "23505") return { ok: false, error: "Another set already uses that name. Pick a different name." };
  console.error("sets: write failed", err instanceof Error ? err.message : err);
  return { ok: false, error: fallback };
}

function toSet(row: Row): PostSet {
  return { id: row.id, name: row.name, content: cleanSetContent(row.content) };
}

export async function listSets(userId: string): Promise<PostSet[]> {
  if (!isDbConfigured()) return [];
  try {
    const rows = await query<Row>("select id, name, content from socialapp.post_sets where user_id = $1 order by lower(name), id", [userId]);
    return rows.map(toSet);
  } catch (err) {
    if (!isMissingSchema(err)) console.error("sets: list failed", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * "Save as set": a set of this workspace with the same name (ignoring case) is updated, otherwise a
 * new one is made. `content` is validated first and stored cleaned.
 */
export async function saveSet(userId: string, input: { name: unknown; content: unknown }): Promise<SaveSetResult> {
  const name = cleanSetName(input.name);
  if (!name.ok) return name;
  const problem = setContentError(input.content);
  if (problem) return { ok: false, error: problem };
  const json = JSON.stringify(cleanSetContent(input.content));
  try {
    const updated = await query<{ id: string }>(
      "update socialapp.post_sets set name = $2, content = $3::jsonb, updated_at = now() where user_id = $1 and lower(name) = lower($2) returning id",
      [userId, name.name, json],
    );
    if (updated[0]) return { ok: true, id: updated[0].id, updated: true };
    const count = await query<{ n: number | string }>("select count(*)::int as n from socialapp.post_sets where user_id = $1", [userId]);
    if (Number(count[0]?.n ?? 0) >= SET_LIMIT) return { ok: false, error: `You can keep up to ${SET_LIMIT} sets. Delete one in Settings to add another.` };
    const inserted = await query<{ id: string }>(
      "insert into socialapp.post_sets (user_id, name, content) values ($1, $2, $3::jsonb) returning id",
      [userId, name.name, json],
    );
    return { ok: true, id: inserted[0]?.id ?? "", updated: false };
  } catch (err) {
    return failure(err, "Could not save the set. Please try again.");
  }
}

export async function renameSet(userId: string, id: string, rawName: unknown): Promise<SetStoreResult> {
  if (!UUID_RE.test(id)) return { ok: false, error: NOT_FOUND };
  const name = cleanSetName(rawName);
  if (!name.ok) return name;
  try {
    const rows = await query<{ id: string }>(
      "update socialapp.post_sets set name = $3, updated_at = now() where id = $1 and user_id = $2 returning id",
      [id, userId, name.name],
    );
    return rows.length ? { ok: true } : { ok: false, error: NOT_FOUND };
  } catch (err) {
    return failure(err, "Could not rename the set. Please try again.");
  }
}

export async function deleteSet(userId: string, id: string): Promise<SetStoreResult> {
  if (!UUID_RE.test(id)) return { ok: false, error: NOT_FOUND };
  try {
    const rows = await query<{ id: string }>("delete from socialapp.post_sets where id = $1 and user_id = $2 returning id", [id, userId]);
    return rows.length ? { ok: true } : { ok: false, error: NOT_FOUND };
  } catch (err) {
    return failure(err, "Could not delete the set. Please try again.");
  }
}
