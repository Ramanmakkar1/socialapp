"use server";

// Composer side of Signatures and Sets. Every workspace member can USE signatures and sets and save
// the composer as a set; signatures are managed, and sets renamed / deleted, in Settings (admins).
import { revalidatePath } from "next/cache";
import { isDbConfigured } from "@/lib/db";
import { listSets, saveSet, type SaveSetResult } from "@/lib/postSetStore";
import type { PostSet } from "@/lib/postSets";
import { listSignatures } from "@/lib/signatureStore";
import type { Signature } from "@/lib/signatures";
import { requireWorkspace, roleAtLeast } from "@/lib/workspace";

export type ComposerExtras = {
  signatures: Signature[];
  sets: PostSet[];
  /** Owner / admin: may manage signatures and sets in Settings. */
  canManage: boolean;
};

export async function loadComposerExtras(): Promise<ComposerExtras> {
  const ctx = await requireWorkspace();
  const canManage = roleAtLeast(ctx.role, "admin");
  if (!isDbConfigured()) return { signatures: [], sets: [], canManage };
  const [signatures, sets] = await Promise.all([listSignatures(ctx.ownerId), listSets(ctx.ownerId)]);
  return { signatures, sets, canManage };
}

/** "Save as set" in the composer. A set with the same name is updated. Returns the fresh list. */
export async function saveComposerSet(input: { name: string; content: unknown }): Promise<(SaveSetResult & { ok: true; sets: PostSet[] }) | { ok: false; error: string }> {
  const ctx = await requireWorkspace();
  if (!isDbConfigured()) return { ok: false, error: "Sets are available once the database is set up on this server." };
  const result = await saveSet(ctx.ownerId, { name: input?.name, content: input?.content });
  if (!result.ok) return result;
  revalidatePath("/app/settings");
  return { ...result, sets: await listSets(ctx.ownerId) };
}
