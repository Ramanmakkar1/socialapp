// Pure: the change badge and the line under each number on the dashboard's "Performance snapshot".

export type TileChange = { badge: string | null; tone: "up" | "down" | "flat"; foot: string | null };

/** Below this many in the previous week a percentage is noise ("1 click last week" is not a -100% crash). */
const SMALL_BASE = 5;

export function tileChange(cur: number | null, prev: number | null): TileChange {
  if (cur === null || prev === null) return { badge: null, tone: "flat", foot: null };
  const before = `${prev.toLocaleString("en-US")} in the 7 days before`;
  if (prev < SMALL_BASE) {
    return cur > prev ? { badge: "↑ new", tone: "up", foot: before } : { badge: null, tone: "flat", foot: before };
  }
  const raw = Math.round(((cur - prev) / prev) * 100);
  const shown = Math.max(-100, Math.min(999, raw));
  return {
    badge: `${shown > 0 ? "+" : ""}${shown}${raw > 999 ? "+" : ""}%`,
    tone: shown > 0 ? "up" : shown < 0 ? "down" : "flat",
    foot: before,
  };
}
