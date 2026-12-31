import { NetworkLogo } from "@/components/NetworkLogo";
import Link from "next/link";
import { postThumbUrl } from "@/lib/mediaUpload";
import { Suspense } from "react";
import { BarChart3, ChevronDown, Download, Info, Instagram, MessageCircle, TrendingDown, TrendingUp, Trophy } from "lucide-react";

import { buildGrowthSeries, formatChange, getGrowthSnapshots, getInsightsFilters, getPostPerformance, growthSpan, parsePeriod, PERIOD_OPTIONS, summarizeGrowth, sumMetric, totalLinkClicks } from "@/lib/analytics";
import { isDbConfigured, query } from "@/lib/db";
import { platformName } from "@/lib/analyticsCsv";
import { getDailyActivity, getPeriodCounts, getRecentPosts, getRuleStats } from "@/lib/stats";
import { commentTotals } from "@/lib/inbox";
import { lacksInsightsScope } from "@/lib/insights";
import { DmActivity, DmAudience, DmPerformance } from "./DmAnalytics";
import { BtnLink } from "@/components/ui/kit";
import LocalTime from "@/components/LocalTime";
import ui from "@/components/ui/ui.module.css";
import EmptyState from "../EmptyState";
import AccountInsightsPanel from "../AccountInsights";
import PostPerformanceTable from "./PostPerformanceTable";
import styles from "./analytics.module.css";
import { CommentTimes, DailyBars, GrowthChart } from "./Charts";
import { getCommentTimeCells } from "./commentTimes";
import { requireWorkspaceUser } from "@/lib/workspace";

export const metadata = { title: "Insights" };


/** "@handle", but plain names for YouTube channels and Google Business locations. */
function channelName(c: { platform: string; username: string | null }): string {
  return `${c.platform === "youtube" || c.platform === "gbp" ? "" : "@"}${c.username ?? ""}`;
}

function shortCaption(caption: string): string {
  const text = caption.trim();
  if (!text) return "(no caption)";
  return text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text;
}

function formatInsightMetric(value: number | null | undefined): string {
  if (value == null) return "—";
  return value.toLocaleString("en-US");
}

const TABS = [
  { id: "posts", label: "Posts" },
  { id: "dms", label: "DM performance" },
  { id: "activity", label: "Activity log" },
  { id: "audience", label: "Audience" },
] as const;


function formatPlatforms(platforms: string[]): string {
  return platforms.map(platformName).join(", ");
}


export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string; tab?: string; sort?: string; account?: string; platform?: string }> }) {
  const user = await requireWorkspaceUser();
  const { range: rangeParam, tab: tabParam, sort: sortParam, account: accountParam, platform: platformParam } = await searchParams;
  const tab = TABS.some((t) => t.id === tabParam) ? (tabParam as (typeof TABS)[number]["id"]) : "posts";
  const period = parsePeriod(rangeParam);
  const rangeKey = period.key;
  // Channel switcher: posts and follower growth can be split per connected account
  // (post_targets.social_account_id, account_snapshots.account_id).
  // Platform filter: every network the workspace has published to (post_targets.platform).
  const { channels, platforms } = await getInsightsFilters(user.id);
  const platform = tab === "posts" && platformParam && platforms.includes(platformParam) ? platformParam : null;
  // With a platform picked, only that platform's channels are offered.
  const visibleChannels = platform ? channels.filter((c) => c.platform === platform) : channels;
  const channel = visibleChannels.find((c) => c.id === accountParam) ?? null;
  const accountId = tab === "posts" ? channel?.id ?? null : null;
  const qs = (extra: Record<string, string | null | undefined>) => {
    const q = new URLSearchParams();
    const merged: Record<string, string | null | undefined> = { tab, range: rangeKey, platform, account: channel?.id, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    return q.toString();
  };
  // The same-length window right before the period, for "vs previous period" changes on the KPI cards.
  const spanMs = period.range.to.getTime() - period.range.from.getTime();
  const prevRange = { from: new Date(period.range.from.getTime() - spanMs), to: period.range.from };
  const [rules, recentPosts, commentCells, dailyActivity, postPerformance, growthSnapshots, prevPerformance, counts, prevCounts] = await Promise.all([
    getRuleStats(user.id),
    getRecentPosts(user.id),
    getCommentTimeCells(user.id),
    getDailyActivity(user.id),
    getPostPerformance(user.id, period.range, accountId, platform),
    getGrowthSnapshots(user.id, period.range, accountId),
    tab === "posts" ? getPostPerformance(user.id, prevRange, accountId, platform).catch(() => []) : Promise.resolve([]),
    getPeriodCounts(user.id, period.range).catch(() => null),
    getPeriodCounts(user.id, prevRange).catch(() => null),
  ]);
  let igHandle: string | null = null;
  let unanswered: number | null = null;
  const thumbs: Record<string, string> = {};
  if (isDbConfigured()) {
    try {
      const [acc] = await query<{ username: string | null }>(
        "select username from socialapp.social_accounts where user_id=$1 and platform='instagram' order by created_at limit 1",
        [user.id],
      );
      igHandle = acc?.username ?? null;
    } catch {
      igHandle = null;
    }
    if (tab === "posts") {
      try {
        unanswered = (await commentTotals(user.id)).unanswered;
      } catch {
        unanswered = null;
      }
    }
    if (postPerformance.length > 0) {
      try {
        const mediaRows = await query<{ id: string; media: unknown }>(
          "select id, media from socialapp.scheduled_posts where user_id=$1 and id = any($2::uuid[])",
          [user.id, postPerformance.map((p) => p.id)],
        );
        for (const row of mediaRows) {
          const thumb = postThumbUrl(row.media);
          if (thumb) thumbs[row.id] = thumb;
        }
      } catch {
        // Thumbnails are optional.
      }
    }
  }
  const growthSeries = buildGrowthSeries(period.lastDay, period.days, growthSnapshots);
  const growth = summarizeGrowth(growthSeries, growthSnapshots);

  let missingInsightsScope = false;
  if (isDbConfigured()) {
    try {
      const igAccounts = await query<{ scopes: string[] | null; auth_type: string | null }>(
        `select scopes, auth_type from socialapp.social_accounts where user_id=$1 and platform='instagram' and status='active'`,
        [user.id]
      );
      missingInsightsScope = igAccounts.some(lacksInsightsScope);
    } catch {
      missingInsightsScope = false;
    }
  }


  const hasLikes = postPerformance.some((p) => p.likes != null);
  const totalReach = sumMetric(postPerformance, "reach");
  const totalViews = sumMetric(postPerformance, "impressions");
  const totalLikes = sumMetric(postPerformance, "likes");
  const totalComments = sumMetric(postPerformance, "comments");
  const totalClicks = totalLinkClicks(postPerformance);
  // Engagement rate only over networks that report reach (Instagram), so other networks' likes don't inflate it.
  const engagedOnReach = (rows: typeof postPerformance) => rows.reduce((acc, p) => acc + (p.reachEngagements ?? 0), 0);
  const curEng = totalReach ? (engagedOnReach(postPerformance) / totalReach) * 100 : null;
  const engRate = curEng == null ? null : `${curEng.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  const topPost = hasLikes
    ? [...postPerformance].sort((a, b) => (b.likes ?? 0) + (b.comments ?? 0) - ((a.likes ?? 0) + (a.comments ?? 0)))[0]
    : undefined;
  const growthChange = growth?.change ?? null;
  const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("en-US"));
  // Previous period totals (same metrics, same channel filter).
  const prevReach = sumMetric(prevPerformance, "reach");
  const prevViews = sumMetric(prevPerformance, "impressions");
  const prevLikes = sumMetric(prevPerformance, "likes");
  const prevComments = sumMetric(prevPerformance, "comments");
  const prevEng = prevReach ? (engagedOnReach(prevPerformance) / prevReach) * 100 : null;
  const pct = (cur: number | null, prev: number | null): string | undefined => {
    if (cur == null || prev == null || prev === 0) return undefined;
    const d = ((cur - prev) / prev) * 100;
    return `${d >= 0 ? "+" : ""}${d.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  };
  const prevClicks = totalLinkClicks(prevPerformance);
  const shortDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const compareLine = `${shortDate(period.range.from)} – ${shortDate(period.range.to)} · Compared to ${shortDate(prevRange.from)} – ${shortDate(prevRange.to)}`;
  const summary: { label: string; value: string; tip: string; change?: string }[] = [
    { label: "Followers", value: fmt(growth?.end), change: growth == null || growthChange == null ? undefined : `${formatChange(growthChange)}${growth.partial ? ` ${growthSpan(growth, period.phrase)}` : ""}`, tip: "Followers on your connected Instagram accounts from daily snapshots; change over the selected period." },
    { label: "Posts", value: fmt(postPerformance.length), change: pct(postPerformance.length, prevPerformance.length), tip: "Posts published through Poskoo in the selected period." },
    { label: "Likes", value: fmt(totalLikes), change: pct(totalLikes, prevLikes), tip: "Likes, reactions and favourites on those posts, from every network that reports them." },
    { label: "Comments", value: fmt(totalComments), change: pct(totalComments, prevComments), tip: "Comments and replies on those posts, from every network that reports them." },
    { label: "Eng. rate", value: engRate ?? "—", change: pct(curEng, prevEng), tip: "(Likes + comments + saves) divided by reach, on the networks that report reach (Instagram)." },
    { label: "Reach", value: fmt(totalReach), change: pct(totalReach, prevReach), tip: "Accounts that saw those posts (Instagram reports reach; other networks report views)." },
    { label: "Views", value: fmt(totalViews), change: pct(totalViews, prevViews), tip: "Views and impressions of those posts, from every network that reports them." },
    { label: "DMs sent", value: fmt(counts?.dmsSent), change: pct(counts?.dmsSent ?? null, prevCounts?.dmsSent ?? null), tip: "Automated DMs sent in the selected period." },
    { label: "Leads", value: fmt(counts?.leads), change: pct(counts?.leads ?? null, prevCounts?.leads ?? null), tip: "Contacts collected by your Auto-DMs in the selected period." },
    { label: "Link clicks", value: fmt(totalClicks), change: pct(totalClicks, prevClicks), tip: "Clicks on Poskoo short links: caption links (when link shortening is on) and DM links from rules attached to those posts." },
  ];

  // Many channels (e.g. a dozen business locations) stay folded behind the current choice.
  const channelChips = (
    <div className={styles.rangePicker} role="group" aria-label="Channel">
      <Link
        href={`/app/insights?${qs({ account: null })}`}
        className={`${styles.rangeOption} ${!channel ? styles.rangeActive : ""}`}
        aria-current={!channel ? "true" : undefined}
      >
        All channels
      </Link>
      {visibleChannels.map((c) => (
        <Link
          key={c.id}
          href={`/app/insights?${qs({ account: c.id })}`}
          className={`${styles.rangeOption} ${channel?.id === c.id ? styles.rangeActive : ""}`}
          aria-current={channel?.id === c.id ? "true" : undefined}
        >
          <NetworkLogo id={c.platform} size={20} />
          {c.username ? channelName(c) : platformName(c.platform)}
          {c.username && <span className="sr-only"> on {platformName(c.platform)}</span>}
        </Link>
      ))}
    </div>
  );

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.headWho}>
          <span className={styles.headAvatar} aria-hidden="true">
            {igHandle ? igHandle.slice(0, 1).toUpperCase() : <BarChart3 width={20} height={20} />}
            {igHandle && <span className={styles.headBadge}><Instagram width={10} height={10} /></span>}
          </span>
          <div className="min-w-0">
            <h1 className={styles.headTitle}>{igHandle ? `@${igHandle}` : "Insights"}</h1>
            <p className={styles.headSub}>Insights for your posts and auto-DMs</p>
          </div>
        </div>
        <Link href={`/app/insights/report?${qs({ tab: null })}`} className={styles.ghostBtn}>
          <Download width={15} height={15} aria-hidden="true" /> Export
        </Link>
      </header>

      <nav className={styles.tabs} aria-label="Analytics sections">
        {TABS.map((t) => (
          <Link key={t.id} href={`/app/insights?${qs({ tab: t.id })}`} aria-current={tab === t.id ? "page" : undefined} className={`${styles.tab} ${tab === t.id ? styles.tabActive : ""}`}>
            {t.label}
          </Link>
        ))}
      </nav>

      {(tab === "posts" || tab === "dms") && (
      <div className={styles.periodRow}>
        <span className={styles.periodLabel}>Period</span>
        <div className={styles.rangePicker} role="group" aria-label="Date range">
          {PERIOD_OPTIONS.map((option) => (
            <Link
              key={option.key}
              href={`/app/insights?${qs({ range: option.key })}`}
              className={`${styles.rangeOption} ${option.key === rangeKey ? styles.rangeActive : ""}`}
              aria-current={option.key === rangeKey ? "true" : undefined}
            >
              {option.label}
            </Link>
          ))}
        </div>
        {tab === "posts" && platforms.length > 1 && (
          <>
            <span className={styles.periodLabel}>Platform</span>
            <div className={styles.rangePicker} role="group" aria-label="Platform">
              <Link
                href={`/app/insights?${qs({ platform: null, account: null })}`}
                className={`${styles.rangeOption} ${!platform ? styles.rangeActive : ""}`}
                aria-current={!platform ? "true" : undefined}
              >
                All platforms
              </Link>
              {platforms.map((p) => (
                <Link
                  key={p}
                  href={`/app/insights?${qs({ platform: p, account: null })}`}
                  className={`${styles.rangeOption} ${platform === p ? styles.rangeActive : ""}`}
                  aria-current={platform === p ? "true" : undefined}
                >
                  <NetworkLogo id={p} size={20} /> {platformName(p)}
                </Link>
              ))}
            </div>
          </>
        )}
        {tab === "posts" && visibleChannels.length > 1 && (
          <>
            <span className={styles.periodLabel}>Channel</span>
            {visibleChannels.length > 8 ? (
              <details className={styles.channelMenu}>
                <summary className={styles.channelSummary}>
                  {channel ? <><NetworkLogo id={channel.platform} size={20} /> {channel.username ? channelName(channel) : platformName(channel.platform)}</> : `All ${visibleChannels.length} channels`}
                  <ChevronDown width={15} height={15} aria-hidden="true" />
                </summary>
                {channelChips}
              </details>
            ) : (
              channelChips
            )}
          </>
        )}
      </div>
      )}

      {tab === "dms" ? (
        rules.length > 0 ? (
          <DmPerformance userId={user.id} period={period} rules={rules} sort={sortParam ?? "dms"} />
        ) : (
          <EmptyState icon={BarChart3} title="No Auto-DMs yet" text="Create your first Auto-DM to see results here." art="/landing/card-dm.webp">
            <BtnLink href="/app/auto-dm" size="sm">Create Auto-DM</BtnLink>
          </EmptyState>
        )
      ) : tab === "activity" ? (
        <DmActivity userId={user.id} />
      ) : tab === "audience" ? (
        <DmAudience userId={user.id} />
      ) : (
        <>
          <section className={styles.takeaways} aria-labelledby="takeaways-heading">
            <h2 id="takeaways-heading" className={styles.blockTitle}>Takeaways</h2>
            <div className={styles.takeGrid}>
              <article className={styles.takeCard}>
                <MessageCircle width={18} height={18} aria-hidden="true" className={styles.takeIcon} />
                <h3>Reply to your comments</h3>
                <p>{unanswered == null ? "We couldn't count your comments right now." : unanswered > 0 ? `You have ${unanswered} unanswered ${unanswered === 1 ? "comment" : "comments"} from the last 30 days.` : !igHandle ? "Connect Instagram to see comments that need a reply." : "Every comment from the last 30 days is answered."}</p>
                {unanswered ? <Link href="/app/inbox?filter=unanswered" className={styles.inlineLink}>Open Inbox</Link> : null}
              </article>
              <article className={styles.takeCard}>
                <Trophy width={18} height={18} aria-hidden="true" className={styles.takeIcon} />
                <h3>Top post this period</h3>
                {topPost ? (
                  <p>“{shortCaption(topPost.caption)}” got {fmt(topPost.likes)} likes and {fmt(topPost.comments)} comments.</p>
                ) : (
                  <p>No post results in this period yet.</p>
                )}
              </article>
              {growth && growthChange != null && (
                <article className={styles.takeCard}>
                  <TrendingUp width={18} height={18} aria-hidden="true" className={styles.takeIcon} />
                  <h3>Audience growth</h3>
                  <p>{formatChange(growthChange)} followers, {growthSpan(growth, period.phrase)} ({fmt(growth.end)} now).</p>
                </article>
              )}
            </div>
          </section>

          <section className={`${styles.block} ${styles.summaryBox}`} aria-labelledby="summary-heading">
            <h2 id="summary-heading" className={styles.blockTitle}>Summary{channel ? <span className={styles.blockSub}> · @{channel.username ?? channel.platform}</span> : platform ? <span className={styles.blockSub}> · {platformName(platform)}</span> : null}</h2>
            <p className={styles.compareLine}>{compareLine}</p>
            <div className={styles.summaryGrid}>
              {summary.map((t) => (
                <div key={t.label} className={styles.kpi}>
                  <p className={styles.kpiLabel}>
                    {t.label}
                    <span className={styles.tip} tabIndex={0} role="img" aria-label={`About ${t.label}: ${t.tip}`} data-tip={t.tip}>
                      <Info width={12} height={12} aria-hidden="true" />
                    </span>
                  </p>
                  <p className={styles.kpiValue}>{t.value}</p>
                  {t.change && (
                    <span className={`${styles.changePill} ${t.change.startsWith("-") ? styles.changeDown : ""}`}>
                      {t.change.startsWith("-") ? <TrendingDown width={12} height={12} aria-hidden="true" /> : <TrendingUp width={12} height={12} aria-hidden="true" />}
                      {t.change}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className={styles.block} aria-labelledby="perpost-heading">
            <h2 id="perpost-heading" className={styles.blockTitle}>Performance per post</h2>
            {missingInsightsScope && (
              <p className={styles.subtle}>Reconnect Instagram in <Link href="/app/settings" className={ui.link}>Settings</Link> with “Continue with Instagram” to see reach and likes.</p>
            )}
            {postPerformance.length > 0 ? (
              <PostPerformanceTable rows={postPerformance} thumbs={thumbs} />
            ) : (
              <p className={styles.emptyCopy}>
                No published posts in this period. Post something and its results will show up here.
              </p>
            )}
          </section>

      <div className={styles.panel}>
        <h2>Account growth</h2>
        <p className={styles.subtle}>
          Followers {channel ? `on @${channel.username ?? channel.platform}` : "across your connected accounts"}, {period.phrase}
          {growth ? ` · ${fmt(growth.end)} now${growthChange == null ? "" : `, ${formatChange(growthChange)} ${growthSpan(growth, "in period")}`}` : ""}
        </p>
        {growth ? (
          <GrowthChart series={growthSeries} />
        ) : (
          <p className={styles.emptyCopy}>
            No follower data yet. Snapshots are recorded each day from your connected Instagram accounts.
          </p>
        )}
      </div>
      <Suspense fallback={<div role="status" className={styles.insightsLoading} aria-label="Loading Instagram insights" />}>
        <AccountInsightsPanel userId={user.id} />
      </Suspense>
      <div className={styles.panel}>
        <h2>When your audience comments</h2>
        <p className={styles.subtle}>Last 30 days, with the best times to post</p>
        <CommentTimes cells={commentCells} />
      </div>
      <div className={styles.panel}>
        <h2>Last 14 days</h2>
        <p className={styles.subtle}>DMs sent and new contacts per day</p>
        <DailyBars rows={dailyActivity} emptyHref="/app/auto-dm" />
      </div>
      {recentPosts.length > 0 ? (
        <div className={styles.section}>
          <h2>Recent posts</h2>
          {missingInsightsScope ? (
            <p className={styles.subtle}>
              Reconnect Instagram in{" "}
              <Link href="/app/settings" className={ui.link}>
                Settings
              </Link>{" "}
              with “Continue with Instagram” to see reach and likes.
            </p>
          ) : null}
          <div className={styles.tableWrap}>
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead>
                <tr className={styles.tableHead}>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Post
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Published
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Platforms
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Reach
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Likes
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Comments
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Saves
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Auto-DM
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">DMs</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Clicks</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Leads</th>
                </tr>
              </thead>
              <tbody>
                {recentPosts.map((post) => (
                  <tr key={post.id} className={styles.tableRow}>
                    <td className="px-4 py-3">{shortCaption(post.caption)}</td>
                    <td className="px-4 py-3 tabular-nums"><LocalTime value={post.publishedAt} style="medium" fallback="—" /></td>
                    <td className="px-4 py-3">{formatPlatforms(post.platforms)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatInsightMetric(post.insights?.reach)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatInsightMetric(post.insights?.likes)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatInsightMetric(post.insights?.comments)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatInsightMetric(post.insights?.saved)}</td>
                    <td className="px-4 py-3">{post.ruleName ?? "—"}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{post.ruleName === null ? "—" : post.dmsSent.toLocaleString("en-US")}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{post.ruleName === null ? "—" : post.linkClicks.toLocaleString("en-US")}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{post.ruleName === null ? "—" : post.leads.toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
        </>
      )}
    </div>
  );
}
