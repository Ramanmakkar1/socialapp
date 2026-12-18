// Calendar preferences of a workspace (migration 081): the time zone the calendar shows and the
// first day of the week. Server only (DB); the pure parsers are unit tested.
import { query } from "@/lib/db";
import { isValidTimeZone } from "@/lib/postingSchedule";

/** 0 = Sunday (default, the calendar's behaviour before preferences), 1 = Monday. */
export type WeekStart = 0 | 1;

export type UserPrefs = {
  /** IANA zone, or null = follow the browser. */
  timezone: string | null;
  weekStart: WeekStart;
};

export const DEFAULT_PREFS: UserPrefs = { timezone: null, weekStart: 0 };

export function normalizeWeekStart(v: unknown): WeekStart {
  return Number(v) === 1 ? 1 : 0;
}

/** "" / "browser" = follow the browser (null); a valid IANA zone; anything else is an error. */
export function parseTimezoneInput(raw: unknown): { ok: true; timezone: string | null } | { ok: false; error: string } {
  const tz = typeof raw === "string" ? raw.trim() : "";
  if (tz === "" || tz === "browser") return { ok: true, timezone: null };
  if (!isValidTimeZone(tz)) return { ok: false, error: "Unknown time zone." };
  return { ok: true, timezone: tz };
}

/** The saved preferences of the workspace owner; defaults when unset or the columns are missing. */
export async function loadUserPrefs(userId: string): Promise<UserPrefs> {
  try {
    const rows = await query<{ timezone: string | null; week_start: number | null }>(
      "select timezone, week_start from socialapp.users where id=$1",
      [userId],
    );
    const row = rows[0];
    if (!row) return DEFAULT_PREFS;
    return { timezone: row.timezone && isValidTimeZone(row.timezone) ? row.timezone : null, weekStart: normalizeWeekStart(row.week_start) };
  } catch {
    return DEFAULT_PREFS; // migration 081 not applied yet
  }
}

export async function saveUserPrefs(userId: string, prefs: UserPrefs): Promise<void> {
  await query("update socialapp.users set timezone=$2, week_start=$3 where id=$1", [userId, prefs.timezone, normalizeWeekStart(prefs.weekStart)]);
}
