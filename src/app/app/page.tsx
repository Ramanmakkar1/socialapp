import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import Image from "next/image";
import { AlertTriangle, ArrowRight, CalendarCheck, CalendarDays, Heart, Inbox, Link2, MessageCircle, MessageCircleHeart, Plus, Send, Trophy, UserPlus, Users } from "lucide-react";

import { TopThumb } from "./TopThumb";
import { instrumentSans } from "@/lib/fonts";
import { EMPTY_STATS, getDashboardStats, getRecentPosts, getUpcomingPosts, type RecentPost } from "@/lib/stats";
import { isDbConfigured, query } from "@/lib/db";
import { automationSummary, getAutomationRows, getSnapshot, EMPTY_SNAPSHOT } from "@/lib/homeStats";
import { tileChange } from "@/lib/homeChange";
import { getHomeCharts } from "@/lib/homeCharts";
import { buildHomeCharts } from "@/lib/homeChartsShared";
import { loadUserPrefs } from "@/lib/userPrefs";
import { NetworkLogo } from "@/components/NetworkLogo";
import { NetworkRing, PostBars, TileLine } from "./HomeCharts";
import { commentTotals } from "@/lib/inbox";
import { homeStatusParts } from "@/lib/homeGreeting";
import { InitialAvatar, LiveFollowers, ProfileAvatar, TodaysActionsFeed, type HomeIgAccount } from "./HomeInstagram";
import Greeting from "./Greeting";
import RefreshInstagramButton from "./RefreshInstagramButton";
import { CardRowSkeleton } from "./Skeleton";
import ActiveAutomations from "./ActiveAutomations";
import FirstSessionChecklist from "./FirstSessionChecklist";
import SignupDraftBanner from "./SignupDraftBanner";
import home from "./home.module.css";
import { BtnLink } from "@/components/ui/kit";
import ui from "@/components/ui/ui.module.css";
import UpcomingPosts from "./UpcomingPosts";
import AiTools from "./AiTools";
import { isAdmin } from "@/lib/admin";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { asOwnerUser, getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Dashboard" };

async function igAccount(userId: string): Promise<HomeIgAccount | null> {
  if (!isDbConfigured()) return null;
  try {
    const rows = await query<HomeIgAccount>(
      "select id, external_id, access_token_enc, auth_type, username from socialapp.social_accounts where user_id=$1 and platform='instagram' and status='active' order by updated_at desc nulls last limit 1",
      [userId],
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

// Handle for the greeting even when the Graph profile call fails.
async function anyHandle(userId: string): Promise<string | null> {
  if (!isDbConfigured()) return null;
  try {
    const rows = await query<{ username: string | null }>(
      "select username from socialapp.social_accounts where user_id=$1 and platform='instagram' and username is not null order by updated_at desc nulls last limit 1",
      [userId],
    );
    return rows[0]?.username ?? null;
  } catch {
    return null;
  }
}

// Count of open, visible comments — same rule as the inbox "Unanswered" filter.
async function unansweredComments(userId: string): Promise<number> {
  if (!isDbConfigured()) return 0;
  try {
    return (await commentTotals(userId)).unanswered;
  } catch {
    return 0;
  }
}

// Any connected channel on any network (expired ones still count as connected: they need a reconnect, not a connect).
async function hasAnyChannel(userId: string): Promise<boolean> {
  if (!isDbConfigured()) return false;
  try {
    const rows = await query<{ n: boolean }>("select exists(select 1 from socialapp.social_accounts where user_id=$1 and status <> 'disconnected') as n", [userId]);
    return rows[0]?.n ?? false;
  } catch {
    return false;
  }
}

// Any post row for this user (drafts included) — "created a post" signal.
async function hasAnyPost(userId: string): Promise<boolean> {
  if (!isDbConfigured()) return false;
  try {
    const rows = await query<{ n: boolean }>("select exists(select 1 from socialapp.scheduled_posts where user_id=$1) as n", [userId]);
    return rows[0]?.n ?? false;
  } catch {
    return false;
  }
}

// Scheduled posts due in the next 7 days (welcome band status line).
async function scheduledNextWeek(userId: string): Promise<number> {
  if (!isDbConfigured()) return 0;
  try {
    const rows = await query<{ n: number }>(
      "select count(*)::int as n from socialapp.scheduled_posts where user_id=$1 and status='scheduled' and scheduled_at >= now() and scheduled_at < now() + interval '7 days'",
      [userId],
    );
    return rows[0]?.n ?? 0;
  } catch {
    return 0;
  }
}

// Followers now and 7 days ago from the daily account snapshots (null when not tracked).
async function followerTrend(userId: string): Promise<{ now: number | null; prev: number | null }> {
  if (!isDbConfigured()) return { now: null, prev: null };
  try {
    const rows = await query<{ now: number | null; prev: number | null }>(
      // Totals of each account's own latest / week-old snapshot; no trend until every account has a week-old one.
      `select sum(now)::int as now, case when count(prev) = count(*) then sum(prev)::int end as prev
       from (select (array_agg(followers order by taken_at desc))[1] as now,
                    (array_agg(followers order by taken_at desc) filter (where taken_at <= now() - interval '7 days'))[1] as prev
             from socialapp.account_snapshots where user_id=$1 group by account_id) a`,
      [userId],
    );
    return rows[0] ?? { now: null, prev: null };
  } catch {
    return { now: null, prev: null };
  }
}

// Active comment rules with their post scope, to tell per post whether an automation covers it.
async function commentRuleScopes(userId: string): Promise<{ media_ids: string[] }[]> {
  if (!isDbConfigured()) return [];
  try {
    return await query<{ media_ids: string[] }>(
      "select coalesce(media_ids, '{}') as media_ids from socialapp.dm_rules where user_id=$1 and status='active' and (triggers is null or cardinality(triggers)=0 or 'comment' = any(triggers))",
      [userId],
    );
  } catch {
    return [];
  }
}

async function postThumbs(ids: string[]): Promise<Map<string, string>> {
  if (!isDbConfigured() || ids.length === 0) return new Map();
  try {
    const rows = await query<{ id: string; thumb: string | null }>(
      // Uploads are removed after publishing (src/lib/mediaLifecycle.ts); `thumb` is what stays.
      "select id, case when media->0->>'purged' = 'true' then media->0->>'thumb' else coalesce(media->0->>'thumb', media->0->>'url') end as thumb from socialapp.scheduled_posts where id = any($1::uuid[])",
      [ids],
    );
    return new Map(rows.filter((r) => r.thumb && /^https:\/\//.test(r.thumb)).map((r) => [r.id, r.thumb as string]));
  } catch {
    return new Map();
  }
}

function engagementOf(post: RecentPost): number {
  return post.likes + post.comments + post.shares + post.dmsSent + post.linkClicks + post.leads;
}

function shortCaption(caption: string, max = 70): string {
  const text = caption.trim();
  if (!text) return "Untitled post";
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const n = (v: number | null | undefined) => (v == null ? "–" : v.toLocaleString("en-US"));

export default async function AppHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  await connection();
  const ctx = await getWorkspaceContext();
  const user = ctx ? asOwnerUser(ctx) : null;
  // Database only: nothing here calls Instagram, so the page shell renders at once. Graph reads stream in below.
  const [stats, upcoming, snapshot, automations, account, postCreated, unanswered, recentPosts, followers, scopes, dbHandle, nextWeek, anyChannel, charts] = user
    ? await Promise.all([
        getDashboardStats(user.id),
        getUpcomingPosts(user.id),
        getSnapshot(user.id),
        getAutomationRows(user.id),
        igAccount(user.id),
        hasAnyPost(user.id),
        unansweredComments(user.id),
        getRecentPosts(user.id),
        followerTrend(user.id),
        commentRuleScopes(user.id),
        anyHandle(user.id),
        scheduledNextWeek(user.id),
        hasAnyChannel(user.id),
        loadUserPrefs(user.id).then((prefs) => getHomeCharts(user.id, prefs.timezone)),
      ])
    : [EMPTY_STATS, [], EMPTY_SNAPSHOT, [], null, false, 0, [], { now: null, prev: null }, [], null, 0, false, buildHomeCharts(new Date().toISOString().slice(0, 10), [], [])];
  const handle = account?.username ?? dbHandle;
  const activeCount = automations.filter((a) => a.status === "active").length;
  const status = homeStatusParts({ scheduledThisWeek: nextWeek, liveAutomations: activeCount, commentsWaiting: unanswered });

  // Followers when an account is tracked; otherwise the posts that went out, which every account has.
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const trackFollowers = followers.now != null || account != null;
  const tiles: { label: string; href: string; icon: typeof Send; tone: string; value: number | null; prev: number | null; line?: number[]; note?: string; live?: boolean }[] = [
    trackFollowers
      ? { label: "Followers", href: "/app/insights", icon: Users, tone: home.toneViolet, value: followers.now, prev: followers.prev, live: true }
      : { label: "Posts published", href: "/app/publish?view=list", icon: CalendarCheck, tone: home.toneViolet, value: sum(charts.lines.posts.slice(7)), prev: sum(charts.lines.posts.slice(0, 7)), line: charts.lines.posts },
    { label: "DMs sent", href: "/app/auto-dm/activity", icon: Send, tone: home.toneCoral, value: snapshot.dmsSent, prev: snapshot.dmsSentPrev, line: charts.lines.dms, note: snapshot.dmQueue > 0 ? `${snapshot.dmQueue.toLocaleString("en-US")} waiting to send` : undefined },
    { label: "Link clicks", href: "/app/insights?range=7", icon: Link2, tone: home.toneBlue, value: snapshot.linkClicks, prev: snapshot.linkClicksPrev, line: charts.lines.clicks },
    { label: "Leads", href: "/app/contacts", icon: UserPlus, tone: home.toneGreen, value: snapshot.leads, prev: snapshot.leadsPrev, line: charts.lines.leads },
  ];
  const wentOut = charts.bars.some((b) => b.published + b.failed > 0);
  const top = recentPosts
    .map((post) => ({ post, engagement: engagementOf(post) }))
    .filter((row) => row.engagement > 0)
    .sort((a, b) => b.engagement - a.engagement)
    .slice(0, 5);
  const [thumbs, aiReady, aiRepliesReady] = await Promise.all([
    postThumbs(top.map((t) => t.post.id)),
    isFeatureReadyNow("ai"),
    isFeatureReadyNow("ai_replies"),
  ]);
  const denied = (await searchParams).denied === "1";
  const channelConnected = stats.hasAccount || anyChannel;
  const automationCreated = automations.length > 0;
  const checklistDone = channelConnected && postCreated && stats.hasPost && automationCreated;

  return (
    <div className={`${instrumentSans.variable} ${home.page}`}>
      {denied && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>Only the owner and admins of this workspace can open that page. Ask one of them if you need a change there.</p>}
      <header className={home.band}>
        <div className={home.bandMain}>
          <div className={home.bandTop}>
          <div className={home.bandWho}>
            <Suspense fallback={<InitialAvatar handle={handle} />}>
              <ProfileAvatar account={account} handle={handle} />
            </Suspense>
            <div className={home.bandText}>
              <h1 className={home.welcome}>
                <Greeting />{handle ? <>, <span>@{handle}</span></> : null} <span className={home.wave} aria-hidden="true">👋</span>
              </h1>
              <p className={home.welcomeSub}>Here&apos;s where things stand today.</p>
            </div>
          </div>
          <div className={home.actions}>
            <BtnLink href="/app/publish?compose=1" size="sm">
              <Plus width={16} height={16} aria-hidden="true" /> New post
            </BtnLink>
            <BtnLink href="/app/auto-dm" variant="lime" size="sm">
              <Plus width={16} height={16} aria-hidden="true" /> New Auto-DM
            </BtnLink>
            <BtnLink href="/app/inbox" variant="ghost" size="sm">
              <Inbox width={16} height={16} aria-hidden="true" /> Open inbox
              {unanswered > 0 && (
                <span className={home.countBadge} aria-label={`${unanswered} unanswered`}>{unanswered > 99 ? "99+" : unanswered}</span>
              )}
            </BtnLink>
          </div>
          </div>
          {/* The same three facts as before, as cards you can click instead of one long sentence. */}
          <ul className={home.bandStats} aria-label={status.join(". ")}>
            <li>
              <Link href="/app/publish" className={home.bandStat}>
                <span className={home.bandStatIcon} aria-hidden="true"><CalendarDays width={16} height={16} /></span>
                <span className={home.bandStatNum}>{nextWeek.toLocaleString("en-US")}</span>
                <span className={home.bandStatLabel}>{nextWeek === 1 ? "post" : "posts"} scheduled next 7 days</span>
              </Link>
            </li>
            <li>
              <Link href="/app/auto-dm" className={home.bandStat}>
                <span className={`${home.bandStatIcon} ${home.bandStatLime}`} aria-hidden="true"><MessageCircleHeart width={16} height={16} /></span>
                <span className={home.bandStatNum}>{activeCount.toLocaleString("en-US")}</span>
                <span className={home.bandStatLabel}>{activeCount === 1 ? "Auto-DM" : "Auto-DMs"} live right now</span>
              </Link>
            </li>
            <li>
              <Link href="/app/inbox?filter=unanswered" className={home.bandStat}>
                <span className={`${home.bandStatIcon} ${home.bandStatCoral}`} aria-hidden="true"><Inbox width={16} height={16} /></span>
                <span className={home.bandStatNum}>{unanswered.toLocaleString("en-US")}</span>
                <span className={home.bandStatLabel}>{unanswered === 1 ? "comment" : "comments"} waiting for a reply</span>
              </Link>
            </li>
          </ul>
        </div>
        <Image src="/illustrations/app/home-hero.webp" alt="" width={1496} height={1024} priority className={home.bandArt} />
      </header>

      {stats.failed > 0 && (
        <div role="alert" className={home.alert}>
          <AlertTriangle width={18} height={18} aria-hidden="true" />
          <span>{stats.failed} {stats.failed === 1 ? "post" : "posts"} failed to publish.</span>
          <Link href="/app/publish?view=list&status=failed">Review and retry</Link>
        </div>
      )}

      <SignupDraftBanner />

      {!checklistDone && (
        <FirstSessionChecklist connected={channelConnected} postCreated={postCreated} postScheduled={stats.hasPost} automationCreated={automationCreated} />
      )}

      <section className={home.section} aria-labelledby="snapshot">
        <div className={home.sectionHead}>
          <div>
            <h2 id="snapshot" className={home.sectionTitle}>Performance snapshot <span className={home.dim}>· Last 7 days</span></h2>
          </div>
          <Link href="/app/insights?range=7" className={home.textLink}>Open analytics <ArrowRight width={14} height={14} aria-hidden="true" /></Link>
        </div>
        <div className={home.snap}>
          {tiles.map((t) => {
            const change = tileChange(t.value, t.prev);
            return (
            <Link key={t.label} href={t.href} className={`${home.stat} ${t.tone}`}>
              <div className={home.statLabel}>
                <span className={home.statIcon} aria-hidden="true"><t.icon width={15} height={15} /></span>
                {t.label}
              </div>
              <div className={home.statRow}>
                <span className={home.statValue}>
                  {t.live ? (
                    <Suspense fallback={n(t.value)}>
                      <LiveFollowers account={account} snapshot={t.value} />
                    </Suspense>
                  ) : (
                    n(t.value)
                  )}
                </span>
                {change.badge && (
                  <span className={`${home.delta} ${change.tone === "up" ? home.deltaUp : change.tone === "down" ? home.deltaDown : ""}`}>{change.badge}</span>
                )}
              </div>
              <div className={home.statFoot}>
                {change.foot && <span>{change.foot}</span>}
                {t.note && <span>{t.note}</span>}
              </div>
              {t.line && <TileLine values={t.line} label={t.label} />}
            </Link>
            );
          })}
        </div>
      </section>

      {wentOut && (
        <div className={home.split}>
          <section className={home.section} aria-labelledby="posting">
            <div className={home.sectionHead}>
              <div>
                <h2 id="posting" className={home.sectionTitle}>Posting activity</h2>
                <p className={home.sectionSub}>Posts per day, last 30 days</p>
              </div>
            </div>
            <div className={`${home.card} ${home.chartCard}`}><PostBars bars={charts.bars} /></div>
          </section>
          <section className={home.section} aria-labelledby="networks">
            <div className={home.sectionHead}>
              <div>
                <h2 id="networks" className={home.sectionTitle}>Where you post</h2>
                <p className={home.sectionSub}>Published posts by network, last 30 days</p>
              </div>
            </div>
            <div className={`${home.card} ${home.chartCard}`}>
              {charts.networks.length > 0 ? <NetworkRing networks={charts.networks} /> : <p className={home.empty}>Your networks show here after the first published post.</p>}
            </div>
          </section>
        </div>
      )}

      <div className={home.split}>
        <section className={home.section} aria-labelledby="up-next">
          <div className={home.sectionHead}>
            <div>
              <h2 id="up-next" className={home.sectionTitle}>Up next</h2>
              <p className={home.sectionSub}>Your next scheduled posts</p>
            </div>
            <Link href="/app/publish" className={home.textLink}>View calendar <ArrowRight width={14} height={14} aria-hidden="true" /></Link>
          </div>
          <div className={home.card}>
            {upcoming.length === 0 ? (
              <div className={home.emptyBlock}>
                <p className={home.emptyTitle}>Nothing scheduled yet</p>
                <p className={home.emptyText}>Your next queued posts show here with their local date and time.</p>
                <BtnLink href="/app/publish?compose=1" size="sm">
                  <Plus width={16} height={16} aria-hidden="true" /> Schedule a post
                </BtnLink>
              </div>
            ) : (
              <UpcomingPosts posts={upcoming} />
            )}
          </div>
        </section>

        <section className={home.section} aria-labelledby="top-performers">
          <div className={home.sectionHead}>
            <div>
              <h2 id="top-performers" className={home.sectionTitle}>Top performers</h2>
              <p className={home.sectionSub}>Last 30 days, all networks</p>
            </div>
          </div>
          <div className={home.card}>
            {top.length === 0 ? (
              <p className={home.empty}>Posts that get likes, comments, shares or clicks will be ranked here.</p>
            ) : (
              <ol className={home.topList}>
                {top.map(({ post, engagement }, i) => {
                  const thumb = thumbs.get(post.id);
                  return (
                    <li key={post.id} className={home.topItem}>
                      <span className={home.rank} aria-hidden="true">{i === 0 ? <Trophy width={14} height={14} /> : i + 1}</span>
                      <TopThumb src={thumb} className={home.topThumb} />
                      <div className={home.topText}>
                        <p className={home.topCaption}>{shortCaption(post.caption)}</p>
                        <p className={home.topMeta}>
                          <span className={home.logos}>{post.platforms.slice(0, 4).map((p) => <NetworkLogo key={p} id={p} size={18} />)}<span className="sr-only">{post.platforms.join(", ")}</span></span>
                          <span><Heart width={12} height={12} aria-hidden="true" /> {n(post.likes)}</span>
                          <span><MessageCircle width={12} height={12} aria-hidden="true" /> {n(post.comments)}</span>
                          <span><Send width={12} height={12} aria-hidden="true" /> {post.dmsSent}</span>
                          <span><Link2 width={12} height={12} aria-hidden="true" /> {post.linkClicks}</span>
                        </p>
                      </div>
                      <span className={home.topScore} aria-label={`${engagement} interactions`}>{engagement.toLocaleString("en-US")}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      </div>

      <section className={home.section} aria-labelledby="active-automations">
        <div className={home.sectionHead}>
          <div>
            <h2 id="active-automations" className={home.sectionTitle}>Your Auto-DMs <span className={home.countBadge}>{activeCount} live</span></h2>
            <p className={home.sectionSub}>{activeCount > 0 ? "Running 24/7 to turn comments into DMs and contacts" : "None are live right now. Resume one, or create a new one."}</p>
          </div>
          <Link href="/app/auto-dm" className={home.textLink}>View all <ArrowRight width={14} height={14} aria-hidden="true" /></Link>
        </div>
        <ActiveAutomations
          rows={automations.map((a) => ({ id: a.id, name: a.name, status: a.status, summary: automationSummary(a), dmsSent: a.dmsSent, clicks: a.clicks, uniqueClicks: a.uniqueClicks, triggers: a.triggers ?? [] }))}
        />
      </section>

      <section className={home.section} aria-labelledby="todays-actions">
        <div className={home.sectionHead}>
          <div>
            <h2 id="todays-actions" className={home.sectionTitle}>Latest on Instagram</h2>
            <p className={home.sectionSub}>Your latest posts and reels, and whether an Auto-DM answers their comments.</p>
          </div>
          <div className={home.headLinks}>
            {unanswered > 0 && (
              <Link href="/app/inbox?filter=unanswered" className={home.pillLink}>
                <Inbox width={14} height={14} aria-hidden="true" />
                {unanswered.toLocaleString("en-US")} unanswered {unanswered === 1 ? "comment" : "comments"}
              </Link>
            )}
            {account && <RefreshInstagramButton className={home.textLink} />}
          </div>
        </div>
        <Suspense fallback={<CardRowSkeleton count={4} h={360} />}>
          <TodaysActionsFeed account={account} scopes={scopes} hasAnyAccount={stats.hasAccount || dbHandle !== null} fallbackHandle={handle} />
        </Suspense>
      </section>

      <AiTools ready={aiReady} repliesReady={aiRepliesReady} isAdmin={isAdmin(ctx?.user ?? null)} />
    </div>
  );
}
