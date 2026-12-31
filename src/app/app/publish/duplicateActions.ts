"use server";

import { revalidatePath } from "next/cache";

import { getPool, isDbConfigured } from "@/lib/db";
import { DUPLICATE_POST_SQL } from "@/lib/postMutations";
import { requireWorkspaceUser } from "@/lib/workspace";

/** `onlyFailed` ("Fix and repost"): leave out networks where the post is already live, so it never goes there twice. */
export async function duplicatePost(id: string, onlyFailed = false): Promise<{ ok: boolean; error?: string; id?: string }> {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return { ok: false, error: "Invalid post." };
  }
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }

  const user = await requireWorkspaceUser();
  let newId: string | undefined;
  try {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const result = await client.query<{ id: string }>(
        DUPLICATE_POST_SQL,
        [id, user.id],
      );
      if (!result.rows[0]) {
        await client.query("rollback");
        return { ok: false, error: "Post not found." };
      }
      await client.query(
        "insert into socialapp.post_targets (post_id, platform, social_account_id, youtube_channel_id, account_locked, caption_override, net_options, yt_metadata, status) select $2, platform, social_account_id, youtube_channel_id, account_locked, caption_override, net_options, yt_metadata, 'pending' from socialapp.post_targets where post_id=$1 and (not $3::boolean or status <> 'published')",
        [id, result.rows[0].id, onlyFailed === true],
      );
      await client.query("commit");
      newId = result.rows[0].id;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch {
    return { ok: false, error: "Could not duplicate post." };
  }
  revalidatePath("/app/publish");
  return { ok: true, id: newId };
}
