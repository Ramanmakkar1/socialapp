"use server";

import { revalidatePath } from "next/cache";
import { isDbConfigured, query } from "@/lib/db";
import { requireWorkspaceUser } from "@/lib/workspace";

export type LinkShorteningState = { ok: boolean; message: string } | null;

/** Settings > Link shortening: the workspace default for shortening caption links (users.shorten_links, 085). */
export async function saveLinkShortening(_prev: LinkShorteningState, formData: FormData): Promise<LinkShorteningState> {
  const user = await requireWorkspaceUser("admin");
  const enabled = formData.get("shorten_links") === "on";
  if (!isDbConfigured()) return { ok: false, message: "Link shortening needs the database on this server." };
  try {
    await query("update socialapp.users set shorten_links=$2 where id=$1", [user.id, enabled]);
  } catch (err) {
    console.error("saveLinkShortening failed for user", user.id, err instanceof Error ? err.message : err);
    return { ok: false, message: "We couldn't save this setting. Please try again." };
  }
  revalidatePath("/app/settings");
  return { ok: true, message: enabled ? "Links in new posts will be shortened." : "Links will be posted as written." };
}
