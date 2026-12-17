"use server";

// Settings > Signatures and Settings > Sets. Workspace data (user_id = the owner), managed by the
// owner and admins like the rest of the Settings page. Each action returns { ok } or a plain-English
// error that the section shows inline.
import { revalidatePath } from "next/cache";
import { isDbConfigured } from "@/lib/db";
import { deleteSet, renameSet } from "@/lib/postSetStore";
import { createSignature, deleteSignature, setAutoSignature, updateSignature } from "@/lib/signatureStore";
import { requireWorkspaceUser } from "@/lib/workspace";

type Result = { ok: true } | { ok: false; error: string };

const NO_DB: Result = { ok: false, error: "This is available once the database is set up on this server." };
const SETTINGS_URL = "/app/settings";

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function done(result: Result): Result {
  if (result.ok) revalidatePath(SETTINGS_URL);
  return result;
}

export async function saveSignatureAction(input: { id?: string; name: string; content: string; autoAdd?: boolean }): Promise<Result> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return NO_DB;
  // Generous slices only stop absurd payloads; the real limits (with messages) are in cleanSignatureInput.
  const fields = { name: str(input?.name, 500), content: str(input?.content, 20_000) };
  const id = str(input?.id, 64);
  return done(id ? await updateSignature(user.id, id, fields) : await createSignature(user.id, { ...fields, autoAdd: input?.autoAdd === true }));
}

export async function deleteSignatureAction(id: string): Promise<Result> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return NO_DB;
  return done(await deleteSignature(user.id, str(id, 64)));
}

export async function setAutoSignatureAction(id: string, on: boolean): Promise<Result> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return NO_DB;
  return done(await setAutoSignature(user.id, str(id, 64), on === true));
}

export async function renameSetAction(id: string, name: string): Promise<Result> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return NO_DB;
  return done(await renameSet(user.id, str(id, 64), str(name, 500)));
}

export async function deleteSetAction(id: string): Promise<Result> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return NO_DB;
  return done(await deleteSet(user.id, str(id, 64)));
}
