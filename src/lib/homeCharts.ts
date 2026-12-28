// Server only: the counts behind the dashboard charts (shaping: src/lib/homeChartsShared.ts).
import { isDbConfigured, query } from "@/lib/db";
import { buildHomeCharts, CHART_DAYS, LINE_DAYS, type EventCount, type HomeCharts, type TargetCount } from "@/lib/homeChartsShared";

const EMPTY = (today: string) => buildHomeCharts(today, [], []);

export async function getHomeCharts(userId: string, timeZone: string | null): Promise<HomeCharts> {
  const tz = timeZone || "UTC";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  if (!isDbConfigured()) return EMPTY(today);
  try {
    const [targets, events] = await Promise.all([
      query<TargetCount>(
        `select to_char((x.at at time zone $2)::date, 'YYYY-MM-DD') as day, x.platform, x.status, count(*)::int as count
         from (
           select t.platform, t.status, case when t.status = 'published' then t.published_at else p.scheduled_at end as at
           from socialapp.scheduled_posts p join socialapp.post_targets t on t.post_id = p.id
           where p.user_id = $1 and t.status in ('published', 'failed')
         ) x
         where x.at > now() - interval '${CHART_DAYS + 1} days' and x.at <= now()
         group by 1, 2, 3`,
        [userId, tz],
      ),
      query<EventCount>(
        `select to_char((e.at at time zone $2)::date, 'YYYY-MM-DD') as day, e.kind, count(*)::int as count
         from (
           select 'dm' as kind, sent_at as at from socialapp.dm_queue where user_id = $1 and status = 'sent'
           union all
           select 'click', c.clicked_at from socialapp.link_clicks c join socialapp.short_links s on s.code = c.code where s.user_id = $1
           union all
           select 'lead', created_at from socialapp.contacts where user_id = $1
         ) e
         where e.at > now() - interval '${LINE_DAYS + 1} days'
         group by 1, 2`,
        [userId, tz],
      ),
    ]);
    return buildHomeCharts(today, targets, events);
  } catch (err) {
    console.error("home charts failed", err instanceof Error ? err.message : err);
    return EMPTY(today);
  }
}
