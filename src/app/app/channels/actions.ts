"use server";

// Channel preferences (channel page → Preferences, sidebar → Preferences): rename, turn off / on,
// move to a customer, own posting time slots. Admins and owners only; every write is scoped to the
// workspace owner's user_id (src/lib/channelPrefs.ts).
import { revalidatePath } from "next/cache";
import { isDbConfigured } from "@/lib/db";
import { getWorkspaceUserAtLeast } from "@/lib/workspace";
import { assignCustomer, createCustomer, renameChannel, saveAccountSchedule, setChannelDisabled } from "@/lib/channelPrefs";

export type PrefsState = { ok?: string; error?: string } | null;

const NOT_ALLOWED = "Only workspace owners and admins can change channel preferences.";

async function admin() {
  if (!isDbConfigured()) return null;
  return getWorkspaceUserAtLeast("admin");
}

function done(message: string): PrefsState {
  // Sidebar (layout), calendar pickers and the channel page all show these preferences.
  revalidatePath("/app", "layout");
  return { ok: message };
}

function fail(err: unknown, what: string): PrefsState {
  console.error(`${what} failed`, err instanceof Error ? err.message : err);
  return { error: "Could not save. Please try again." };
}

export async function renameChannelAction(_prev: PrefsState, form: FormData): Promise<PrefsState> {
  const user = await admin();
  if (!user) return { error: NOT_ALLOWED };
  try {
    const res = await renameChannel(user.id, String(form.get("channelId") ?? ""), form.get("name"));
    return res.ok ? done(String(form.get("name") ?? "").trim() ? "Name saved." : "Name reset to the network's name.") : { error: res.error };
  } catch (err) {
    return fail(err, "renameChannel");
  }
}

export async function toggleChannelAction(_prev: PrefsState, form: FormData): Promise<PrefsState> {
  const user = await admin();
  if (!user) return { error: NOT_ALLOWED };
  const disable = form.get("disable") === "1";
  try {
    const res = await setChannelDisabled(user.id, String(form.get("channelId") ?? ""), disable);
    return res.ok ? done(disable ? "Channel turned off." : "Channel turned on.") : { error: res.error };
  } catch (err) {
    return fail(err, "setChannelDisabled");
  }
}

/** customer = "" (none), a customer id, or "new" with newCustomer = the name to create. */
export async function setCustomerAction(_prev: PrefsState, form: FormData): Promise<PrefsState> {
  const user = await admin();
  if (!user) return { error: NOT_ALLOWED };
  const pick = String(form.get("customer") ?? "");
  try {
    let customerId: string | null = pick || null;
    if (pick === "new") {
      const created = await createCustomer(user.id, form.get("newCustomer"));
      if (!created.ok) return { error: created.error };
      customerId = created.customer.id;
    }
    const res = await assignCustomer(user.id, String(form.get("channelId") ?? ""), customerId);
    return res.ok ? done(customerId ? "Customer saved." : "Removed from the customer.") : { error: res.error };
  } catch (err) {
    return fail(err, "assignCustomer");
  }
}

export async function saveChannelSlotsAction(_prev: PrefsState, form: FormData): Promise<PrefsState> {
  const user = await admin();
  if (!user) return { error: NOT_ALLOWED };
  const clear = form.get("clear") === "1";
  try {
    const res = await saveAccountSchedule(user.id, String(form.get("channelId") ?? ""), {
      platform: String(form.get("platform") ?? ""),
      timezone: String(form.get("timezone") ?? "UTC"),
      days: clear ? [] : form.getAll("days"),
      times: clear ? [] : form.getAll("times"),
    });
    if (!res.ok) return { error: res.error };
    revalidatePath("/app/publish");
    return done(clear ? "This channel follows the platform schedule again." : "Time slots saved.");
  } catch (err) {
    return fail(err, "saveAccountSchedule");
  }
}
