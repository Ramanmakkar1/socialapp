"use server";

import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deleteAccountData, disconnectAccounts } from "@/lib/accountData";
import { createApiKey, revokeApiKey } from "@/lib/apiKeys";
import { cancelSubscriptionsForDeletion } from "@/lib/billing";
import { NEW_API_KEY_COOKIE, newApiKeyCookieOptions } from "@/lib/newApiKeyFlash";
import { endSession } from "@/lib/auth";
import { requireOwnWorkspaceUser, requireWorkspaceUser } from "@/lib/workspace";
import { isDbConfigured, query } from "@/lib/db";
import { defaultSchedulesToSeed, isValidTimeZone, SCHEDULABLE_PLATFORMS } from "@/lib/postingSchedule";
import { revokeNetworkAccess } from "@/lib/networks/revoke";
import { disconnectYouTubeChannel } from "@/lib/youtubeAccounts";
import { normalizeWeekStart, parseTimezoneInput, saveUserPrefs } from "@/lib/userPrefs";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  revealWebhookSecret,
  rotateWebhookSecret,
  sendTestEvent,
  setWebhookEnabled,
  updateWebhookEvents,
} from "@/lib/webhookDelivery";

const SCHEDULE_PLATFORMS = SCHEDULABLE_PLATFORMS;
const validTimeZone = isValidTimeZone;

// First channel connected and no posting schedule yet: seed Mon-Fri 9:00 / 12:00 / 18:00 in the
// browser's time zone for every connected channel, so "Add to queue" / "Next available" work at once.
// Called from the browser (it knows the zone). Never overwrites: a no-op once any schedule exists.
export async function seedDefaultScheduleAction(timezone: string): Promise<{ seeded: number }> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return { seeded: 0 };
  try {
    const [connected, existing] = await Promise.all([
      query<{ platform: string }>("select distinct platform from socialapp.social_accounts where user_id=$1 and status='active'", [user.id]),
      query<{ platform: string }>("select platform from socialapp.posting_schedules where user_id=$1 and social_account_id is null", [user.id]),
    ]);
    const seeds = defaultSchedulesToSeed(
      connected.map((r) => r.platform),
      existing.map((r) => r.platform),
      typeof timezone === "string" ? timezone.trim() : "UTC",
    );
    for (const s of seeds) {
      await query(
        `insert into socialapp.posting_schedules (user_id, platform, timezone, days, times)
         values ($1, $2, $3, $4::int[], $5::text[]) on conflict (user_id, platform) where social_account_id is null do nothing`,
        [user.id, s.platform, s.timezone, s.days, s.times],
      );
    }
    if (seeds.length > 0) {
      revalidatePath("/app/settings");
      revalidatePath("/app/publish");
    }
    return { seeded: seeds.length };
  } catch (err) {
    console.error("seedDefaultScheduleAction failed for user", user.id, err instanceof Error ? err.message : err);
    return { seeded: 0 };
  }
}

// Disconnect: wipes the stored Instagram token right away (history and rules stay).
export async function disconnectAccountAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const raw = formData.get("account_id");
  const accountId = typeof raw === "string" ? raw.trim().slice(0, 64) : "";
  if (!isDbConfigured() || !accountId) return;
  try {
    const owned = await query<{ id: string }>(
      "select id from socialapp.social_accounts where id::text=$1 and user_id=$2",
      [accountId, user.id]
    );
    if (owned.length === 0) return;
    await revokeNetworkAccess(owned[0].id);
    await disconnectAccounts([owned[0].id]);
  } catch (err) {
    console.error("disconnectAccountAction failed for account", accountId, err instanceof Error ? err.message : err);
    redirect("/app/settings?ig=disconnect_error");
  }
  revalidatePath("/app/settings");
  redirect("/app/settings?ig=disconnected");
}

// Delete: same ownership check as Disconnect, then remove the channel row and its stored data.
export async function deleteChannelAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const raw = formData.get("account_id");
  const accountId = typeof raw === "string" ? raw.trim().slice(0, 64) : "";
  if (!isDbConfigured() || !accountId) return;
  try {
    const owned = await query<{ id: string }>(
      "select id from socialapp.social_accounts where id::text=$1 and user_id=$2",
      [accountId, user.id]
    );
    if (owned.length === 0) return;
    await revokeNetworkAccess(owned[0].id);
    await deleteAccountData([owned[0].id]);
  } catch (err) {
    console.error("deleteChannelAction failed for account", accountId, err instanceof Error ? err.message : err);
    redirect("/app/settings?ig=disconnect_error");
  }
  revalidatePath("/app", "layout");
  revalidatePath("/app/settings");
  redirect("/app/publish");
}

// Disconnect YouTube: marks the stored channel disconnected and clears the encrypted refresh token.
export async function disconnectYouTubeAction(): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return;
  try {
    await disconnectYouTubeChannel(user.id);
  } catch (err) {
    console.error("disconnectYouTubeAction failed for user", user.id, err instanceof Error ? err.message : err);
    redirect("/app/settings?yt=disconnect_error");
  }
  revalidatePath("/app/settings");
  redirect("/app/settings?yt=disconnected");
}

export async function saveBrandVoice(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const raw = formData.get("brand_voice");
  const trimmed = typeof raw === "string" ? raw.trim().slice(0, 500) : "";
  const value = trimmed === "" ? null : trimmed;
  if (!isDbConfigured()) return;
  try {
    await query("update socialapp.users set brand_voice=$2 where id=$1", [user.id, value]);
  } catch (err) {
    console.error("saveBrandVoice failed for user", user.id, err instanceof Error ? err.message : err);
    redirect("/app/settings?voice=error");
  }
  revalidatePath("/app/settings");
  redirect("/app/settings?voice=saved");
}

export async function saveAiReplySettings(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const rawId = formData.get("account_id");
  const accountId = typeof rawId === "string" ? rawId.trim().slice(0, 64) : "";
  // AI replies on hold (src/lib/featureReadiness.ts): instructions save, the switch stays off.
  const enabled = (await isFeatureReadyNow("ai_replies")) && formData.get("ai_reply_enabled") === "on";
  const rawInstructions = formData.get("ai_reply_instructions");
  const instructions = typeof rawInstructions === "string" ? rawInstructions.trim().slice(0, 1500) : "";
  const rawLink = formData.get("ai_booking_link");
  const link = typeof rawLink === "string" ? rawLink.trim() : "";
  if (!isDbConfigured() || !accountId) return;
  if (link !== "") {
    let valid = false;
    try {
      valid = new URL(link).protocol === "https:";
    } catch {
      valid = false;
    }
    if (!valid) redirect("/app/settings?ai_reply=error");
  }
  try {
    await query(
      "update socialapp.social_accounts set ai_reply_enabled=$3, ai_reply_instructions=$4, ai_booking_link=$5 where id=$2 and user_id=$1 and platform='instagram'",
      [user.id, accountId, enabled, instructions === "" ? null : instructions, link === "" ? null : link]
    );
  } catch (err) {
    console.error("saveAiReplySettings failed for account", accountId, err instanceof Error ? err.message : err);
    redirect("/app/settings?ai_reply=error");
  }
  revalidatePath("/app/settings");
  redirect("/app/settings?ai_reply=saved");
}

// Per-channel posting schedule (Settings → Channels): days of week x times in the user's timezone.
export async function savePostingSchedule(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const rawPlatform = formData.get("platform");
  const platform = typeof rawPlatform === "string" ? rawPlatform.trim() : "";
  const rawTz = formData.get("timezone");
  const timezone = typeof rawTz === "string" && rawTz.trim() !== "" ? rawTz.trim() : "UTC";
  const days = [...new Set(
    formData.getAll("days").map((d) => Number(String(d).trim())).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7),
  )].sort((a, b) => a - b);
  const times = [...new Set(
    formData.getAll("times").map((t) => String(t).trim()).filter((t) => /^\d{2}:\d{2}$/.test(t)),
  )].sort();
  if (!isDbConfigured() || !(SCHEDULE_PLATFORMS as readonly string[]).includes(platform)) return;
  if (!validTimeZone(timezone)) redirect("/app/settings?schedule=error");
  try {
    await query(
      `insert into socialapp.posting_schedules (user_id, platform, timezone, days, times)
       values ($1, $2, $3, $4::int[], $5::text[])
       on conflict (user_id, platform) where social_account_id is null do update
         set timezone = excluded.timezone, days = excluded.days, times = excluded.times, updated_at = now()`,
      [user.id, platform, timezone, days, times],
    );
  } catch (err) {
    console.error("savePostingSchedule failed for user", user.id, err instanceof Error ? err.message : err);
    redirect("/app/settings?schedule=error");
  }
  revalidatePath("/app/settings");
  redirect("/app/settings?schedule=saved");
}

// Settings → Preferences: the calendar's time zone ("" = the browser's) and first day of the week.
export async function saveCalendarPrefsAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const tz = parseTimezoneInput(formData.get("timezone"));
  if (!isDbConfigured()) return;
  if (!tz.ok) redirect("/app/settings?prefs=error#preferences");
  try {
    await saveUserPrefs(user.id, { timezone: tz.timezone, weekStart: normalizeWeekStart(formData.get("weekStart")) });
  } catch (err) {
    console.error("saveCalendarPrefs failed for user", user.id, err instanceof Error ? err.message : err);
    redirect("/app/settings?prefs=error#preferences");
  }
  revalidatePath("/app", "layout");
  redirect("/app/settings?prefs=saved#preferences");
}

// Create an API key for the MCP server (Settings → API keys). The full key is
// shown once, in the redirect query string; only its hash is stored.
export async function createApiKeyAction(formData: FormData): Promise<void> {
  const user = await requireOwnWorkspaceUser();
  const raw = formData.get("key_name");
  const name = typeof raw === "string" ? raw.trim().slice(0, 60) : "";
  // Unticked (the default): the assistant can only create drafts and paused Auto-DMs to approve.
  const canPublish = formData.get("can_publish") === "on";
  if (!isDbConfigured()) redirect("/app/settings?api_key=error");
  const result = await createApiKey(user.id, name, canPublish);
  if ("error" in result) redirect("/app/settings?api_key=error");
  (await cookies()).set(NEW_API_KEY_COOKIE, result.key, newApiKeyCookieOptions());
  revalidatePath("/app/settings");
  redirect("/app/settings?api_key=created#api-keys");
}

// Revoke one of the user's API keys (Settings → API keys).
export async function revokeApiKeyAction(formData: FormData): Promise<void> {
  const user = await requireOwnWorkspaceUser();
  const raw = formData.get("key_id");
  const keyId = typeof raw === "string" ? raw.trim().slice(0, 64) : "";
  if (!isDbConfigured() || !keyId) return;
  const result = await revokeApiKey(user.id, keyId);
  if (!result.ok) redirect("/app/settings?api_key=error");
  revalidatePath("/app/settings");
  redirect("/app/settings?api_key=revoked");
}

// ---------- Settings > Webhooks ----------
// Webhooks are WORKSPACE data (user_id = the owner), managed by the owner and admins, like the rest
// of this page (requireWorkspace("admin")). Results come back as ?webhook=<code> banners.

const WEBHOOKS_URL = "/app/settings";

function webhookRedirect(code: string, extra: Record<string, string> = {}): never {
  const qs = new URLSearchParams({ webhook: code, ...extra });
  redirect(`${WEBHOOKS_URL}?${qs.toString()}#webhooks`);
}

function formId(formData: FormData): string {
  const raw = formData.get("endpoint_id");
  return typeof raw === "string" ? raw.trim().slice(0, 64) : "";
}

export async function createWebhookAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) webhookRedirect("error");
  const url = formData.get("webhook_url");
  const result = await createWebhookEndpoint(user.id, typeof url === "string" ? url : "", formData.getAll("events"));
  revalidatePath(WEBHOOKS_URL);
  if (!result.ok) webhookRedirect("invalid", { msg: result.error.slice(0, 300) });
  webhookRedirect("created");
}

export async function updateWebhookEventsAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = formId(formData);
  if (!isDbConfigured() || !id) webhookRedirect("error");
  const result = await updateWebhookEvents(user.id, id, formData.getAll("events")).catch(() => ({ ok: false as const, error: "Could not save. Please try again." }));
  revalidatePath(WEBHOOKS_URL);
  if (!result.ok) webhookRedirect("invalid", { msg: result.error });
  webhookRedirect("saved");
}

export async function toggleWebhookAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = formId(formData);
  if (!isDbConfigured() || !id) webhookRedirect("error");
  const enable = formData.get("enable") === "1";
  try {
    await setWebhookEnabled(user.id, id, enable);
  } catch {
    webhookRedirect("error");
  }
  revalidatePath(WEBHOOKS_URL);
  webhookRedirect(enable ? "enabled" : "disabled");
}

export async function deleteWebhookAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = formId(formData);
  if (!isDbConfigured() || !id) webhookRedirect("error");
  try {
    await deleteWebhookEndpoint(user.id, id);
  } catch {
    webhookRedirect("error");
  }
  revalidatePath(WEBHOOKS_URL);
  webhookRedirect("deleted");
}

export async function rotateWebhookSecretAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = formId(formData);
  if (!isDbConfigured() || !id) webhookRedirect("error");
  const ok = await rotateWebhookSecret(user.id, id).catch(() => false);
  revalidatePath(WEBHOOKS_URL);
  webhookRedirect(ok ? "rotated" : "error");
}

export async function testWebhookAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = formId(formData);
  if (!isDbConfigured() || !id) webhookRedirect("error");
  const r = await sendTestEvent(user.id, id).catch(() => ({ ok: false, status: null, error: "Could not send the test. Please try again." }));
  revalidatePath(WEBHOOKS_URL);
  if (r.ok) webhookRedirect("test_ok", { status: String(r.status ?? "") });
  webhookRedirect("test_failed", { msg: (r.error ?? "Failed").slice(0, 300) });
}

/** Called by the "Show secret" button; returns the decrypted secret to owners / admins only. */
export async function revealWebhookSecretAction(endpointId: string): Promise<string | null> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured() || typeof endpointId !== "string" || endpointId.length > 64) return null;
  return revealWebhookSecret(user.id, endpointId).catch(() => null);
}

// Self-serve account deletion: wipes every table row that belongs to the user, then the user row itself
// (sessions, dm_rules, contacts, scheduled_posts, dm_queue and short_links cascade off it).
export async function deleteMyAccountAction(formData: FormData): Promise<void> {
  const user = await requireOwnWorkspaceUser();
  if (formData.get("confirm") !== "DELETE") redirect("/app/settings?account=confirm_needed#danger-heading");
  if (!isDbConfigured()) redirect("/app/settings?account=delete_error#danger-heading");
  const reviewer = process.env.REVIEWER_EMAIL;
  if (reviewer && reviewer.trim().toLowerCase() === user.email.trim().toLowerCase()) {
    redirect("/app/settings?account=reviewer_locked#danger-heading");
  }
  // First of all: a deleted account must never be charged again. When this fails, nothing is deleted.
  try {
    await cancelSubscriptionsForDeletion(user.id);
  } catch (err) {
    console.error("deleteMyAccountAction: subscription not cancelled", err instanceof Error ? err.message : err);
    redirect("/app/settings?account=subscription_error#danger-heading");
  }
  try {
    // Client workspaces go with the owner, so Poskoo's access is withdrawn at the networks for those too.
    const linked = await query<{ id: string }>(
      "select a.id from socialapp.social_accounts a join socialapp.users u on u.id=a.user_id where (u.id=$1 or u.created_by_user_id=$1) and a.platform in ('tiktok','x')",
      [user.id],
    ).catch(() => []);
    await Promise.all(linked.map((a) => revokeNetworkAccess(a.id)));
    const accs = await query<{ id: string }>("select id from socialapp.social_accounts where user_id=$1", [user.id]);
    await deleteAccountData(accs.map((a) => a.id));
    await query("delete from socialapp.events where user_id=$1", [user.id]);
    await query("delete from socialapp.users where id=$1", [user.id]);
  } catch (err) {
    console.error("deleteMyAccountAction failed", err instanceof Error ? err.message : err);
    redirect("/app/settings?account=delete_error#danger-heading");
  }
  try {
    await endSession();
  } catch {
    // The session row is already gone via cascade; we only need the cookie removed.
  }
  // The home page is public marketing; the confirmation is shown on the login page instead.
  redirect("/login?account=deleted");
}
