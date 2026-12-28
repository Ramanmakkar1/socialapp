// Pure (client-safe): shapes the counts behind the dashboard charts: what went out in the last 30 days
// (per day and per network) and the 14-day lines in the number tiles.

export const CHART_DAYS = 30;
export const LINE_DAYS = 14;

export type TargetCount = { day: string; platform: string; status: string; count: number };
export type EventCount = { day: string; kind: string; count: number };
export type DayBar = { day: string; published: number; failed: number };
export type NetworkShare = { platform: string; count: number };

export type HomeCharts = {
  bars: DayBar[];
  networks: NetworkShare[];
  /** One value per day, oldest first (LINE_DAYS long). */
  lines: { posts: number[]; dms: number[]; clicks: number[]; leads: number[] };
};

/** The last `n` days up to `today` (YYYY-MM-DD), oldest first. */
export function lastDays(today: string, n: number): string[] {
  const end = Date.parse(`${today}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

export function buildHomeCharts(today: string, targets: TargetCount[], events: EventCount[]): HomeCharts {
  const bars = lastDays(today, CHART_DAYS).map((day) => ({ day, published: 0, failed: 0 }));
  const byDay = new Map(bars.map((b) => [b.day, b]));
  const networks = new Map<string, number>();
  for (const t of targets) {
    const bar = byDay.get(t.day);
    if (!bar) continue;
    if (t.status === "failed") bar.failed += t.count;
    if (t.status === "published") {
      bar.published += t.count;
      networks.set(t.platform, (networks.get(t.platform) ?? 0) + t.count);
    }
  }
  const lineDays = lastDays(today, LINE_DAYS);
  const line = (kind: string) => lineDays.map((day) => events.reduce((sum, e) => (e.kind === kind && e.day === day ? sum + e.count : sum), 0));
  return {
    bars,
    networks: [...networks].map(([platform, count]) => ({ platform, count })).sort((a, b) => b.count - a.count || a.platform.localeCompare(b.platform)),
    lines: { posts: bars.slice(-LINE_DAYS).map((b) => b.published), dms: line("dm"), clicks: line("click"), leads: line("lead") },
  };
}

export type RingPart = { platform: string | null; count: number; share: number; start: number };

/** Parts of the circle: the five biggest networks, the rest as one "Other" part (platform null). Shares add up to 1. */
export function ringParts(networks: NetworkShare[], max = 5): RingPart[] {
  const total = networks.reduce((s, n) => s + n.count, 0);
  if (total === 0) return [];
  const named = networks.slice(0, max);
  const rest = networks.slice(named.length).reduce((s, n) => s + n.count, 0);
  let start = 0;
  return [...named, ...(rest > 0 ? [{ platform: null, count: rest }] : [])].map((p) => {
    const part = { platform: p.platform, count: p.count, share: p.count / total, start };
    start += part.share;
    return part;
  });
}
