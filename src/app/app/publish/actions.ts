"use server";

import { revalidatePath } from "next/cache";

import { isDbConfigured, query } from "@/lib/db";
import { nextFreeSlot, schedulesForAccounts, upcomingSlots, type AccountTargets, type ChannelSchedule } from "@/lib/postingSchedule";
import { loadWorkspaceSchedules, withDefaultAccounts, takenPostTimes } from "@/lib/channelPrefs";
import { scheduledPostLimitError } from "@/lib/planLimits";
import { deletePostForUser, removeFailedPost, reorderQueueForUser, sharePostNow, UUID_RE } from "@/lib/postMutations";
import { publishSoon } from "@/lib/publishSoon";
import { ALLOWED_PLATFORMS, savePostForUser, type SavePostInput } from "@/lib/savePost";
import { hashtagGroupValidationError, parseHashtagGroup, type SavedHashtagGroup } from "@/lib/hashtagSets";
import { parseTags } from "@/lib/tagFilter";
import { TEMPLATES_LIST_SQL, templateDeleteResult, templateValidationError, type PostTemplate } from "@/lib/templates";
import { asOwnerUser, requireWorkspace, requireWorkspaceUser } from "@/lib/workspace";
import { approvalBlock, notifyApprovalRequested } from "@/lib/team";

export async function deletePost(id: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    return { ok: false, error: "Invalid post." };
  }
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }

  const user = await requireWorkspaceUser();
  try {
    const result = await deletePostForUser(id, user.id);
    if (!result.ok) return result;
    revalidatePath("/app/publish");
    revalidatePath("/app");
    return { ok: true };
  } catch (err) {
    console.error("deletePost failed", id, err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not delete post." };
  }
}

/** Takes failed posts off the list (src/lib/postMutations.ts removeFailedPost). Stops at the first problem. */
export async function removeFailedPosts(ids: string[]): Promise<{ ok: boolean; error?: string }> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || ids.some((id) => typeof id !== "string" || !UUID_RE.test(id))) {
    return { ok: false, error: "Invalid post." };
  }
  if (!isDbConfigured()) return { ok: false, error: "Database not configured" };
  const user = await requireWorkspaceUser();
  try {
    for (const id of ids) {
      const result = await removeFailedPost(id, user.id);
      if (!result.ok) return result;
    }
    return { ok: true };
  } catch (err) {
    console.error("removeFailedPosts failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not remove the failed posts." };
  } finally {
    revalidatePath("/app/publish");
    revalidatePath("/app");
  }
}

export async function savePost(
  input: SavePostInput,
): Promise<{ ok: true; id: string; pending?: true } | { ok: false; error: string }> {
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }

  const ctx = await requireWorkspace();
  const user = asOwnerUser(ctx);
  const result = await savePostForUser(user.id, input, { needsApproval: ctx.needsApproval, requestedBy: ctx.user.id });
  if (result.ok) {
    revalidatePath("/app/publish");
    revalidatePath("/app");
    if (ctx.needsApproval && input.mode !== "draft") {
      notifyApprovalRequested(ctx, result.id);
      return { ...result, pending: true as const };
    }
  }
  return result;
}

// Drag reorder of the publishing queue: reassigns queue_order and the publish times.
export async function reorderQueue(orderedIds: string[]): Promise<{ ok: boolean; error?: string }> {
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }
  const ctx = await requireWorkspace();
  const blocked = approvalBlock(ctx);
  if (blocked) return { ok: false, error: blocked };
  const user = asOwnerUser(ctx);
  try {
    const result = await reorderQueueForUser(orderedIds, user.id);
    if (!result.ok) return result;
    revalidatePath("/app/publish");
    revalidatePath("/app");
    return { ok: true };
  } catch (err) {
    console.error("reorderQueue failed", err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not reorder the queue." };
  }
}

// The schedules that decide the next slot: each picked account's own time slots (Channel
// preferences, migration 080), else its platform's schedule. `accounts` = network → picked account ids.
async function loadSchedules(userId: string, platforms: string[], accounts: AccountTargets = {}): Promise<ChannelSchedule[]> {
  try {
    const all = await loadWorkspaceSchedules(userId);
    const targets: AccountTargets = Object.fromEntries(
      platforms.map((p) => [p, Array.isArray(accounts?.[p]) ? (accounts[p] as unknown[]).filter((id): id is string => typeof id === "string").slice(0, 20) : []]),
    );
    return schedulesForAccounts(await withDefaultAccounts(userId, targets), all.platform, all.accounts);
  } catch {
    return [];
  }
}

const NO_SCHEDULE_ERROR = "Set a posting schedule in Settings → Channels first, then use “Next available”.";

// "Next available": the next free slot across the user's channel schedules for the given
// platforms. The composer fills its time picker with the result.
export async function nextAvailableSlot(
  platforms: string[],
  accounts?: AccountTargets,
): Promise<{ ok: true; iso: string; timeZone: string } | { ok: false; error: string }> {
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }
  const user = await requireWorkspaceUser();
  const valid = platforms.filter((p) => (ALLOWED_PLATFORMS as string[]).includes(p));
  if (valid.length === 0) {
    return { ok: false, error: "Select at least one platform." };
  }
  const schedules = await loadSchedules(user.id, valid, accounts);
  const slot = nextFreeSlot(schedules, Date.now(), await takenPostTimes(user.id));
  if (!slot) {
    return { ok: false, error: NO_SCHEDULE_ERROR };
  }
  return { ok: true, iso: new Date(slot.ms).toISOString(), timeZone: slot.timezone };
}

// "Next available ▾" menu: the next few schedule slots that no scheduled post already uses.
export async function nextAvailableSlots(
  platforms: string[],
  count = 3,
  accounts?: AccountTargets,
): Promise<{ ok: true; slots: { iso: string; timeZone: string }[] } | { ok: false; error: string }> {
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }
  const user = await requireWorkspaceUser();
  const valid = platforms.filter((p) => (ALLOWED_PLATFORMS as string[]).includes(p));
  if (valid.length === 0) {
    return { ok: false, error: "Select at least one platform." };
  }
  const schedules = await loadSchedules(user.id, valid, accounts);
  // Without the taken list the menu still offers the schedule's next slots.
  const taken = await takenPostTimes(user.id);
  const slots = upcomingSlots(schedules, Date.now(), Math.min(Math.max(1, Math.floor(count)), 5), taken);
  if (slots.length === 0) return { ok: false, error: NO_SCHEDULE_ERROR };
  return { ok: true, slots: slots.map((slot) => ({ iso: new Date(slot.ms).toISOString(), timeZone: slot.timezone })) };
}

// "Share now": publish a queued post immediately: make it due and start the publisher.
export async function shareNow(id: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    return { ok: false, error: "Invalid post." };
  }
  if (!isDbConfigured()) {
    return { ok: false, error: "Database not configured" };
  }
  const ctx = await requireWorkspace();
  const blocked = approvalBlock(ctx);
  if (blocked) return { ok: false, error: blocked };
  const user = asOwnerUser(ctx);
  try {
    // Same monthly plan limit as scheduling: the post moves into the current UTC month.
    const result = await sharePostNow(id, user.id, (now) => scheduledPostLimitError(user.id, now, id));
    if (!result.ok) return result;
    publishSoon();
    revalidatePath("/app/publish");
    revalidatePath("/app");
    return { ok: true };
  } catch (err) {
    console.error("shareNow failed", id, err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not share this post now." };
  }
}

export async function listTemplates(): Promise<PostTemplate[]> {
  if (!isDbConfigured()) return [];
  try {
    const user = await requireWorkspaceUser();
    return await query<PostTemplate>(TEMPLATES_LIST_SQL, [user.id]);
  } catch {
    // A pending migration must not hide the post composer.
    return [];
  }
}

export async function saveTemplate(input: {
  name: string;
  caption: string;
  firstComment?: string;
  tags?: string[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isDbConfigured()) return { ok: false, error: "Database not configured" };
  const validationError = templateValidationError(input);
  if (validationError) return { ok: false, error: validationError };
  const user = await requireWorkspaceUser();
  try {
    await query(
      "insert into socialapp.post_templates (user_id, name, caption, first_comment, tags) values ($1, $2, $3, $4, $5)",
      [user.id, input.name.trim(), input.caption, input.firstComment?.trim() || null, parseTags(input.tags)],
    );
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not save the template. Please try again." };
  }
}

export async function deleteTemplate(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID_RE.test(id)) return { ok: false, error: "Invalid template." };
  if (!isDbConfigured()) return { ok: false, error: "Database not configured" };
  const user = await requireWorkspaceUser();
  try {
    const res = await query<{ id: string }>(
      "delete from socialapp.post_templates where id=$1 and user_id=$2 returning id",
      [id, user.id],
    );
    return templateDeleteResult(res);
  } catch {
    return { ok: false, error: "Could not delete the template." };
  }
}

export async function listHashtagGroups(): Promise<SavedHashtagGroup[]> {
  if (!isDbConfigured()) return [];
  try {
    const user = await requireWorkspaceUser();
    return await query<SavedHashtagGroup>(
      "select id, name, hashtags, created_at from socialapp.hashtag_groups where user_id = $1 order by created_at desc",
      [user.id],
    );
  } catch {
    return [];
  }
}

export async function saveHashtagGroup(input: {
  name: string;
  hashtags: string[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isDbConfigured()) return { ok: false, error: "Database not configured" };
  const hashtags = parseHashtagGroup(input.hashtags);
  const validationError = hashtagGroupValidationError(input.name, hashtags);
  if (validationError) return { ok: false, error: validationError };
  const user = await requireWorkspaceUser();
  try {
    await query(
      "insert into socialapp.hashtag_groups (user_id, name, hashtags) values ($1, $2, $3)",
      [user.id, input.name.trim(), hashtags],
    );
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not save the hashtag group. Please try again." };
  }
}

export async function deleteHashtagGroup(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID_RE.test(id)) return { ok: false, error: "Invalid hashtag group." };
  if (!isDbConfigured()) return { ok: false, error: "Database not configured" };
  const user = await requireWorkspaceUser();
  try {
    const res = await query<{ id: string }>(
      "delete from socialapp.hashtag_groups where id=$1 and user_id=$2 returning id",
      [id, user.id],
    );
    return res.length > 0 ? { ok: true } : { ok: false, error: "Hashtag group not found." };
  } catch {
    return { ok: false, error: "Could not delete the hashtag group." };
  }
}
