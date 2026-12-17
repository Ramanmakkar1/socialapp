// Signatures, the database part (socialapp.signatures, migration 058). Every function takes the
// WORKSPACE OWNER's user id. Reads degrade to "no signatures" before the migration has run; writes
// return a friendly error instead of throwing.
import { isDbConfigured, query } from "@/lib/db";
import { UUID_RE } from "@/lib/postMutations";
import { cleanSignatureInput, SIGNATURE_LIMIT, type Signature, type SignatureInput } from "@/lib/signatures";

export type StoreResult = { ok: true } | { ok: false; error: string };

const NOT_READY = "Signatures are not available on this server yet. Please try again later.";
const NOT_FOUND = "That signature no longer exists. Reload the page.";

function isMissingSchema(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code;
  return code === "42P01" || code === "42703";
}

function failure(err: unknown, fallback: string): StoreResult {
  if (isMissingSchema(err)) return { ok: false, error: NOT_READY };
  console.error("signatures: write failed", err instanceof Error ? err.message : err);
  return { ok: false, error: fallback };
}

export async function listSignatures(userId: string): Promise<Signature[]> {
  if (!isDbConfigured()) return [];
  try {
    return await query<Signature>(
      "select id, name, content, auto_add from socialapp.signatures where user_id = $1 order by created_at, id",
      [userId],
    );
  } catch (err) {
    if (!isMissingSchema(err)) console.error("signatures: list failed", err instanceof Error ? err.message : err);
    return [];
  }
}

/** Switch auto-add off for every signature of the workspace (before switching one on). */
async function clearAuto(userId: string): Promise<void> {
  await query("update socialapp.signatures set auto_add = false, updated_at = now() where user_id = $1 and auto_add", [userId]);
}

export async function createSignature(userId: string, input: SignatureInput & { autoAdd?: boolean }): Promise<StoreResult> {
  const clean = cleanSignatureInput(input);
  if (!clean.ok) return clean;
  try {
    const count = await query<{ n: number | string }>("select count(*)::int as n from socialapp.signatures where user_id = $1", [userId]);
    if (Number(count[0]?.n ?? 0) >= SIGNATURE_LIMIT) {
      return { ok: false, error: `You can keep up to ${SIGNATURE_LIMIT} signatures. Delete one to add another.` };
    }
    const auto = input.autoAdd === true;
    if (auto) await clearAuto(userId);
    await query("insert into socialapp.signatures (user_id, name, content, auto_add) values ($1, $2, $3, $4)", [userId, clean.name, clean.content, auto]);
    return { ok: true };
  } catch (err) {
    return failure(err, "Could not save the signature. Please try again.");
  }
}

export async function updateSignature(userId: string, id: string, input: SignatureInput): Promise<StoreResult> {
  if (!UUID_RE.test(id)) return { ok: false, error: NOT_FOUND };
  const clean = cleanSignatureInput(input);
  if (!clean.ok) return clean;
  try {
    const rows = await query<{ id: string }>(
      "update socialapp.signatures set name = $3, content = $4, updated_at = now() where id = $1 and user_id = $2 returning id",
      [id, userId, clean.name, clean.content],
    );
    return rows.length ? { ok: true } : { ok: false, error: NOT_FOUND };
  } catch (err) {
    return failure(err, "Could not save the signature. Please try again.");
  }
}

export async function deleteSignature(userId: string, id: string): Promise<StoreResult> {
  if (!UUID_RE.test(id)) return { ok: false, error: NOT_FOUND };
  try {
    const rows = await query<{ id: string }>("delete from socialapp.signatures where id = $1 and user_id = $2 returning id", [id, userId]);
    return rows.length ? { ok: true } : { ok: false, error: NOT_FOUND };
  } catch (err) {
    return failure(err, "Could not delete the signature. Please try again.");
  }
}

/** Mark one signature as the auto-add one (`on`), or switch auto-add off for it. Only one can be on. */
export async function setAutoSignature(userId: string, id: string, on: boolean): Promise<StoreResult> {
  if (!UUID_RE.test(id)) return { ok: false, error: NOT_FOUND };
  try {
    const found = await query<{ id: string }>("select id from socialapp.signatures where id = $1 and user_id = $2", [id, userId]);
    if (!found.length) return { ok: false, error: NOT_FOUND };
    // Others off first, in its own statement: the "only one auto-add" unique index is checked row by row.
    if (on) await clearAuto(userId);
    await query("update socialapp.signatures set auto_add = $3, updated_at = now() where id = $1 and user_id = $2", [id, userId, on]);
    return { ok: true };
  } catch (err) {
    return failure(err, "Could not save that. Please try again.");
  }
}
