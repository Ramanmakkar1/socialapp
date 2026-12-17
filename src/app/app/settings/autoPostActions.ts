"use server";

// Settings > Auto Post. Feeds are WORKSPACE data (user_id = the owner), managed by the owner and
// admins like the rest of the Settings page. Row buttons answer with ?autopost=<code> banners; the
// add / edit form answers inline (useActionState) so nothing typed is lost on an error.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createAutoPostFeed,
  deleteAutoPostFeed,
  previewFeed,
  runFeedNow,
  setAutoPostEnabled,
  updateAutoPostFeed,
  type FeedPreview,
} from "@/lib/autoPostFeeds";
import { isDbConfigured } from "@/lib/db";
import { rateLimit } from "@/lib/rateLimit";
import { requireWorkspaceUser } from "@/lib/workspace";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function autoPostRedirect(code: string, extra: Record<string, string> = {}): never {
  const qs = new URLSearchParams({ autopost: code, ...extra });
  redirect(`/app/settings?${qs.toString()}#autopost`);
}

function feedId(formData: FormData): string {
  const raw = formData.get("feed_id");
  return typeof raw === "string" && UUID_RE.test(raw.trim()) ? raw.trim() : "";
}

/** "Check feed": fetches the address server-side (SSRF-safe) and returns its title and latest items. */
export async function checkFeedAction(url: string): Promise<FeedPreview> {
  const user = await requireWorkspaceUser("admin");
  const limit = rateLimit(`autopost-check:${user.id}`, 10, 60_000);
  if (!limit.ok) return { ok: false, error: "You're checking feeds very fast. Please wait a minute and try again." };
  return previewFeed(typeof url === "string" ? url : "");
}

export type FeedFormState = { error: string | null };

/** Adds a feed, or saves changes when the form carries a feed_id. Redirects on success. */
export async function saveFeedAction(_prev: FeedFormState, formData: FormData): Promise<FeedFormState> {
  const user = await requireWorkspaceUser("admin");
  if (!isDbConfigured()) return { error: "Auto Post is available once the database is set up on this server." };
  const text = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : "";
  };
  const platforms = formData.getAll("platforms").filter((p): p is string => typeof p === "string");
  const accounts: Record<string, string[]> = {};
  for (const platform of platforms) {
    const ids = formData.getAll(`accounts:${platform}`).filter((id): id is string => typeof id === "string");
    if (ids.length > 0) accounts[platform] = ids;
  }
  const input = {
    title: text("title"),
    url: text("url"),
    platforms,
    accounts,
    template: text("template"),
    useAi: text("content_mode") === "ai",
    attachImage: formData.get("attach_image") !== null,
    startWithLatest: formData.get("start_with_latest") !== null,
    action: text("action"),
  };
  const rawId = formData.get("feed_id");
  const editing = typeof rawId === "string" && rawId !== "";
  const id = feedId(formData);
  if (editing && !id) return { error: "That feed wasn't found. Refresh the page and try again." };
  const result = editing ? await updateAutoPostFeed(user.id, id, input) : await createAutoPostFeed(user.id, input);
  if (!result.ok) return { error: result.error };
  revalidatePath("/app/settings");
  autoPostRedirect(editing ? "saved" : "created");
}

export async function toggleFeedAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = feedId(formData);
  if (!isDbConfigured() || !id) autoPostRedirect("error");
  const enable = formData.get("enable") === "1";
  try {
    await setAutoPostEnabled(user.id, id, enable);
  } catch {
    autoPostRedirect("error");
  }
  revalidatePath("/app/settings");
  autoPostRedirect(enable ? "enabled" : "disabled");
}

export async function deleteFeedAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = feedId(formData);
  if (!isDbConfigured() || !id) autoPostRedirect("error");
  try {
    await deleteAutoPostFeed(user.id, id);
  } catch {
    autoPostRedirect("error");
  }
  revalidatePath("/app/settings");
  autoPostRedirect("deleted");
}

/** "Run now": checks the feed right away and reports what happened. */
export async function runFeedAction(formData: FormData): Promise<void> {
  const user = await requireWorkspaceUser("admin");
  const id = feedId(formData);
  if (!isDbConfigured() || !id) autoPostRedirect("error");
  const limit = rateLimit(`autopost-run:${user.id}`, 6, 60_000);
  if (!limit.ok) autoPostRedirect("run_failed", { msg: "You're running feeds very fast. Please wait a minute and try again." });
  const r = await runFeedNow(user.id, id);
  revalidatePath("/app/settings");
  revalidatePath("/app/publish");
  if (!r.ok) autoPostRedirect("run_failed", { msg: (r.error ?? "The feed could not be checked.").slice(0, 300) });
  autoPostRedirect("ran", { created: String(r.created), drafts: String(r.drafts), ...(r.error ? { msg: r.error.slice(0, 300) } : {}) });
}
