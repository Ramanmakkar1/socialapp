import Link from "next/link";
import { redirect } from "next/navigation";
import { SCHEDULABLE_PLATFORMS } from "@/lib/postingSchedule";
import ScheduleSeeder from "../settings/ScheduleSeeder";
import { CalendarDays, CheckCircle2, LayoutGrid, LayoutTemplate, Lightbulb, List, Plus } from "lucide-react";
import CalendarToolbar, { type NoDatePost } from "./CalendarToolbar";
import { monthGridDays, PLATFORM_LABEL, weekMonthLabel, type AccountNames, type CalendarPost } from "./calendarUtils";
import CalendarEmptyState from "./CalendarEmptyState";
import Composer from "./Composer";
import type { NetworkPanelData } from "./NetworkOptionsPanel";
import { NETWORK_IDS } from "@/lib/networks/common";
import { linkedinConfig } from "@/lib/networks/linkedin";
import ComposerDialog from "./ComposerDialog";
import CampaignDialog from "./CampaignDialog";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { isAdmin } from "@/lib/admin";
import { ALLOWED_PLATFORMS } from "@/lib/savePost";
import type { ComposerDraftInitial } from "@/lib/composerDraft";
import type { AccountChoices } from "@/lib/accountChoices";
import { loadAccountChoices } from "@/lib/accountChoicesServer";
import IdeasBoard from "./IdeasBoard";
import type { Idea } from "./IdeaCard";
import LoadFailed from "./LoadFailed";
import MonthView from "./MonthView";
import PostList, { type Post, type PostFilter } from "./PostList";
import WeekView from "./WeekView";
import GridView from "./GridView";

import { planForUser, scheduledPostsUsage } from "@/lib/planLimits";
import { topHours } from "@/lib/bestTime";
import { isDbConfigured, query } from "@/lib/db";
import { canPublishToFacebook } from "@/lib/facebookPublish";
import { IDEA_BY_ID_SQL, IDEAS_LIST_SQL, ideaComposerPrefill, normalizeIdeaStatus, type IdeaRow } from "@/lib/ideas";
import { allPostTags, hasColumn } from "@/lib/tagFilter";
import { filterPosts, parseChannels, parseStatus, postKind, weekStartOnOrBefore } from "./weekGrid";
import { listCustomers, loadWorkspaceSchedules, postIdsForCustomer, type Customer } from "@/lib/channelPrefs";
import { DEFAULT_PREFS, loadUserPrefs } from "@/lib/userPrefs";
import styles from "./calendar.module.css";
import { isExtraNetwork } from "@/lib/networks/tokenNetworks";
import { requireWorkspaceUser, getWorkspaceContext, roleAtLeast } from "@/lib/workspace";
import { countPendingApprovals, listPendingApprovals } from "@/lib/team";
import ApprovalsPanel from "./ApprovalsPanel";
import StatusRefresh from "./StatusRefresh";
import LocalToday from "./LocalToday";
import { shownStatus } from "@/lib/statusRefresh";
import { coversOf } from "@/lib/videoCover";
import { isReminderNetwork } from "@/lib/networks/reminder";
import { todayInZone } from "@/lib/todayInZone";
import { followupPlatforms } from "@/lib/postChain";
import { PLATFORM_IDS } from "@/lib/platforms";
import approvalStyles from "./approvals.module.css";

export const metadata = { title: "Publish" };

type WeekPost = {
  id: string;
  caption: string;
  scheduled_at: Date | string | null;
  status: string;
  platforms: string[];
  tags?: string[];
  media: unknown;
  ig_format?: string | null;
  insights: CalendarPost["insights"];
  fb_post_id: string | null;
  error: string | null;
  error_kind?: string | null;
  error_raw?: string | null;
  error_platform?: string | null;
  retry_at?: Date | string | null;
  account_names?: Record<string, string>;
  warning?: string | null;
};

const MONTH_FMT = { month: "long", year: "numeric", timeZone: "UTC" } as const;

// First media item as the card thumbnail (videos use their poster when one was kept).
function thumbOf(media: unknown): { thumb: string | null; thumbIsVideo: boolean } {
  const first = Array.isArray(media) ? (media[0] as { url?: unknown; type?: unknown; thumb?: unknown } | undefined) : undefined;
  const url = typeof first?.url === "string" ? first.url : null;
  // After publish the upload is deleted and `thumb` (poster / placeholder) is kept instead.
  const poster = typeof first?.thumb === "string" ? first.thumb : null;
  const isVideo = first?.type === "video" || (url ? /\.(mp4|mov|webm)(\?|$)/i.test(url) : false);
  return { thumb: poster ?? (url && !isVideo ? url : null), thumbIsVideo: isVideo };
}

// Calendar card data: first media item as the thumbnail, a public link when one can be derived.
function toCalendarPost(row: WeekPost): CalendarPost {
  const { thumb, thumbIsVideo } = thumbOf(row.media);
  const mediaCount = Array.isArray(row.media) ? row.media.length : 0;
  return {
    id: row.id,
    caption: row.caption ?? "",
    scheduled_at: row.scheduled_at,
    // Reminder channels are not published by Poskoo: they keep their own status.
    status: row.platforms.some(isReminderNetwork) ? row.status : shownStatus(row.status, row.scheduled_at, Boolean(row.retry_at), Date.now()),
    platforms: row.platforms,
    thumb,
    thumbIsVideo,
    insights: row.insights ?? null,
    permalink: row.fb_post_id && /^[0-9_]+$/.test(row.fb_post_id) ? `https://www.facebook.com/${row.fb_post_id}` : null,
    error: row.error,
    error_kind: row.error_kind ?? null,
    error_raw: row.error_raw ?? null,
    error_platform: row.error_platform ?? null,
    retry_at: row.retry_at ?? null,
    account_names: row.account_names,
    warning: row.warning ?? null,
    kind: postKind({ igFormat: row.ig_format, mediaCount, isVideo: thumbIsVideo, platforms: row.platforms }),
  };
}

type PublishedPost = {
  id: string;
  caption: string;
  published_at: Date | string | null;
  platforms: string[];
  media?: unknown;
};

type RuleOption = { id: string; name: string; status: string };
type DraftRow = Omit<ComposerDraftInitial, "scheduledAt" | "firstComment" | "mediaUrls" | "dmRuleId" | "igFormat"> & {
  status: "draft" | "scheduled";
  scheduled_at: Date | string | null;
  first_comment: string | null;
  media: { url: string; alt?: string }[];
  dm_rule_id: string | null;
  ig_format: "feed" | "story";
  thread: unknown;
  repeat_rule: unknown;
  shorten_links: boolean | null;
  youtube: unknown;
};

// The week grid starts on the workspace's week start (Settings → Preferences): 0 = Sunday, 1 = Monday.
function weekUtcStart(d: Date, weekStart: number): Date {
  return new Date(`${weekStartOnOrBefore(d.toISOString().slice(0, 10), weekStart)}T00:00:00.000Z`);
}

function parseWeekParam(week: string | undefined, weekStart: number, today: string): Date {
  if (week && /^\d{4}-\d{2}-\d{2}$/.test(week)) {
    const parsed = new Date(`${week}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return weekUtcStart(parsed, weekStart);
    }
  }
  return weekUtcStart(new Date(`${today}T00:00:00.000Z`), weekStart);
}

function weekQueryParam(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseMonthParam(month: string | undefined, today: string): Date {
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    if (m >= 1 && m <= 12) {
      return new Date(Date.UTC(y, m - 1, 1));
    }
  }
  return new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
}

function monthQueryParam(d: Date): string {
  return d.toISOString().slice(0, 7);
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; view?: string; month?: string; date?: string; status?: string; draft?: string; idea?: string; tag?: string; channel?: string; campaign?: string; tz?: string; customer?: string }>;
}) {
  const { week, view: viewParam, month, date, status, draft, idea, tag = "", channel = "", campaign, tz = "", customer = "" } = await searchParams;
  const initialFilter: PostFilter = status === "scheduled" || status === "draft" || status === "failed" ? status : "all";
  const view: "day" | "week" | "month" | "list" | "grid" | "ideas" | "approvals" =
    viewParam === "approvals" ? "approvals" : viewParam === "month" ? "month" : viewParam === "day" ? "day" : viewParam === "list" ? "list" : viewParam === "grid" ? "grid" : viewParam === "ideas" ? "ideas" : "week";
  // Calendar preferences of the workspace (migration 081): time zone and first day of the week.
  const calendarUser = isDbConfigured() ? await requireWorkspaceUser() : null;
  const prefs = calendarUser ? await loadUserPrefs(calendarUser.id) : DEFAULT_PREFS;
  // "Today" in the zone picked in the toolbar, else the saved one. Neither known: UTC, and LocalToday adds the browser's.
  const todayKey = todayInZone(tz || prefs.timezone);
  // Day view: ?date=YYYY-MM-DD (not "day", which the composer uses for "new post on this day").
  const dayStart = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(`${date}T00:00:00.000Z`).getTime())
    ? new Date(`${date}T00:00:00.000Z`)
    : new Date(`${todayKey}T00:00:00.000Z`);
  const dayKey = dayStart.toISOString().slice(0, 10);
  const prevDayKey = new Date(dayStart.getTime() - 86_400_000).toISOString().slice(0, 10);
  const nextDayKey = new Date(dayStart.getTime() + 86_400_000).toISOString().slice(0, 10);
  const weekStart = parseWeekParam(week, prefs.weekStart, todayKey);
  const monthStart = parseMonthParam(month, todayKey);
  const prevMonth = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - 1, 1));
  const nextMonth = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1));

  const prevStart = new Date(weekStart);
  prevStart.setUTCDate(prevStart.getUTCDate() - 7);
  const nextStart = new Date(weekStart);
  nextStart.setUTCDate(nextStart.getUTCDate() + 7);

  const weekEndExclusive = new Date(weekStart);
  weekEndExclusive.setUTCDate(weekEndExclusive.getUTCDate() + 7);

  // Whole weeks around the month, as MonthView draws them (same week start).
  const monthDays = monthGridDays(monthQueryParam(monthStart), prefs.weekStart);
  const monthGridStart = new Date(`${monthDays[0]}T00:00:00.000Z`);
  const monthRangeEnd = new Date(new Date(`${monthDays[monthDays.length - 1]}T00:00:00.000Z`).getTime() + 86_400_000);

  // One extra day on each side: the calendar groups posts by the viewer's local day, which can
  // differ from the UTC day near midnight.
  const rangeStart = new Date((view === "month" ? monthGridStart : view === "day" ? dayStart : weekStart).getTime() - 86_400_000);
  const rangeEnd = new Date((view === "month" ? monthRangeEnd : view === "day" ? new Date(dayStart.getTime() + 86_400_000) : weekEndExclusive).getTime() + 86_400_000);

  let rows: (Post & { media?: unknown })[] = [];
  let weekRows: WeekPost[] = [];
  let noDateRows: WeekPost[] = [];
  let scheduleTz: string | undefined;
  let customers: Customer[] = [];
  // Posts of the range that go to the picked customer's channels (?customer=<id>); null = no filter.
  let customerPostIds: Set<string> | null = null;
  let rules: RuleOption[] = [];
  let publishedRows: PublishedPost[] = [];
  let commentHourRows: { hour: number; count: number }[] = [];
  let rulesFailed = false;
  let rowsFailed = false;
  let weekRowsFailed = false;
  let publishedFailed = false;
  let initialDraft: ComposerDraftInitial | undefined;
  let initialIdea: { id: string; caption: string; mediaUrls: string[] } | undefined;
  let ideas: Idea[] = [];
  let ideasFailed = false;
  let draftFailed = Boolean(draft);
  let ideaFailed = Boolean(idea) && !draft;
  let draftPublishingSoon = false;
  let draftWentOut = false;
  let facebookReady = false;
  let threadsReady = false;
  let schedulePlatforms: string[] = [];
  let scheduleRowCount = -1; // -1 = unknown (table missing / not read)
  let youtubeReady = false;
  // Networks with 2+ connected accounts: the composer lets the user pick which ones get the post.
  let accountChoices: AccountChoices = {};
  // TikTok, Bluesky, Mastodon, LinkedIn, Pinterest, X: connected + per-account composer data.
  const networkReady: Partial<Record<string, boolean>> = {};
  const captionMaxOverrides: Partial<Record<string, number>> = {};
  const mastodonMaxByAccount: Record<string, number> = {};
  const networkData: NetworkPanelData = {};
  let hasTags = false;
  let accountNames: AccountNames = {};
  const previewAccountNames: AccountNames = {};
  // Composer: networks whose thread parts are really sent, and the workspace's link-shortening default.
  const threadNetworks = followupPlatforms([...PLATFORM_IDS]);
  let shortenLinksDefault = false;

  const reloadHref =
    view === "month"
      ? `/app/publish?view=month&month=${monthQueryParam(monthStart)}`
      : view === "day"
        ? `/app/publish?view=day&date=${dayKey}`
        : view === "ideas"
          ? "/app/create?tab=ideas"
          : view === "list" || view === "grid"
          ? `/app/publish?view=${view}`
          : `/app/publish?view=week&week=${weekQueryParam(weekStart)}`;

  const queueReloadHref = initialFilter === "all" ? reloadHref : `${reloadHref}&status=${initialFilter}`;

  let scheduledUsage: { used: number; limit: number | null } | null = null;
  let mediaPlan: Awaited<ReturnType<typeof planForUser>> = "Free";
  if (isDbConfigured()) {
    const user = await requireWorkspaceUser();
    [scheduledUsage, mediaPlan] = await Promise.all([scheduledPostsUsage(user.id).catch(() => null), planForUser(user.id)]);
    shortenLinksDefault = await query<{ on: boolean | null }>("select (to_jsonb(u)->>'shorten_links')::boolean as on from users u where id=$1", [user.id])
      .then((rows) => rows[0]?.on === true)
      .catch(() => false);
    try {
      const columnRows = await query<{ exists: boolean }>(
        "select exists (select 1 from information_schema.columns where table_schema='socialapp' and table_name='scheduled_posts' and column_name='tags') as exists",
      );
      hasTags = hasColumn(columnRows);
    } catch {
      hasTags = false;
    }
    if (draft && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft)) {
      try {
        const [row] = await query<DraftRow>(
          `select p.id, p.caption, p.first_comment, ${hasTags ? "p.tags" : "'{}'::text[] as tags"}, p.scheduled_at, p.status, p.media, p.dm_rule_id, p.ig_format,
           to_jsonb(p)->'thread' as thread, to_jsonb(p)->'repeat_rule' as repeat_rule, (to_jsonb(p)->>'shorten_links')::boolean as shorten_links,
           coalesce(array_agg(distinct t.platform) filter (where t.platform is not null), '{}') as platforms,
           coalesce(jsonb_object_agg(t.platform, t.caption_override) filter (where t.caption_override is not null), '{}'::jsonb) as overrides,
           (select yt_metadata from post_targets where post_id = p.id and platform = 'youtube' limit 1) as youtube,
           (select coalesce(jsonb_object_agg(x.platform, x.ids), '{}'::jsonb) from (
              select platform, jsonb_agg(coalesce(social_account_id, youtube_channel_id)) as ids from post_targets
              where post_id = p.id and account_locked and coalesce(social_account_id, youtube_channel_id) is not null group by platform
            ) x) as accounts
           from scheduled_posts p left join post_targets t on t.post_id = p.id
           where p.id = $1 and p.user_id = $2 and p.status in ('draft','scheduled') group by p.id`,
          [draft, user.id],
        );
        if (row) {
          const dueSoon =
            row.status === "scheduled" &&
            row.scheduled_at !== null &&
            new Date(row.scheduled_at).getTime() <= Date.now() + 2 * 60_000;
          if (dueSoon) {
            // A post about to publish is claimed by the publisher; keep it out of the composer.
            draftPublishingSoon = true;
          } else {
            initialDraft = {
              id: row.id, caption: row.caption, platforms: row.platforms, overrides: row.overrides,
              firstComment: row.first_comment ?? "", tags: Array.isArray(row.tags) ? row.tags : [], mediaUrls: Array.isArray(row.media) ? row.media.map((item) => item?.url).filter((url): url is string => typeof url === "string") : [],
              mediaAlts: Object.fromEntries((Array.isArray(row.media) ? row.media : []).flatMap((item) => (typeof item?.url === "string" && typeof item.alt === "string" && item.alt ? [[item.url, item.alt]] : []))),
              mediaCovers: coversOf(row.media),
              scheduledAt: row.scheduled_at ? new Date(row.scheduled_at).toISOString() : null,
              dmRuleId: row.dm_rule_id, igFormat: row.ig_format,
              status: row.status,
              accounts: row.accounts ?? {},
              thread: row.thread, repeat: row.repeat_rule, shortenLinks: row.shorten_links, youtube: row.youtube,
            };
            draftFailed = false;
          }
        } else {
          const [gone] = await query<{ id: string }>("select id from scheduled_posts where id=$1 and user_id=$2", [draft, user.id]);
          draftWentOut = Boolean(gone);
        }
      } catch { /* Keep the composer hidden rather than overwrite an unloaded draft. */ }
    }
    if (idea && !draft && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idea)) {
      try {
        const [row] = await query<IdeaRow>(IDEA_BY_ID_SQL, [idea, user.id]);
        if (row) {
          initialIdea = ideaComposerPrefill(row);
          ideaFailed = false;
        }
      } catch { /* Keep the composer hidden rather than overwrite an unloaded idea. */ }
    }
    if (view === "ideas") {
      try {
        const ideaRows = await query<IdeaRow>(IDEAS_LIST_SQL, [user.id]);
        ideas = ideaRows.map((row) => ({
          id: row.id,
          text: row.text,
          media: Array.isArray(row.media)
            ? row.media
                .map((item) => (item && typeof item === "object" && "url" in item ? (item as { url?: unknown }).url : undefined))
                .filter((url): url is string => typeof url === "string" && url !== "")
                .map((url) => ({ url }))
            : [],
          tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string") : [],
          status: normalizeIdeaStatus(row.status),
        }));
      } catch {
        ideasFailed = true;
      }
    }
    try {
      const rows = await query<{ 1: unknown }>(
        "select 1 from socialapp.social_accounts where user_id=$1 and platform='threads' and status='active' and access_token_enc is not null and (to_jsonb(social_accounts)->>'disabled_at') is null limit 1",
        [user.id],
      );
      threadsReady = rows.length > 0;
    } catch {
      threadsReady = false;
    }
    try {
      accountChoices = await loadAccountChoices(user.id);
    } catch {
      accountChoices = {};
    }
    // Facebook uses the linked Instagram row, even when there is just one Page.
    // Keep its id so a later connection cannot silently change the scheduled destination.
    const pages = await query<{ id: string; page_id: string; page_name: string | null; scopes: string[] | null; auth_type: string }>(
      `select id, page_id, page_name, scopes, auth_type from socialapp.social_accounts
        where user_id=$1 and platform='instagram' and auth_type='facebook_login'
          and status='active' and access_token_enc is not null and page_id is not null
          and (to_jsonb(social_accounts)->>'disabled_at') is null order by created_at`,
      [user.id],
    ).catch(() => []);
    const choices = accountChoices.facebook;
    accountChoices.facebook = pages.filter((p) => canPublishToFacebook(p.scopes, p.auth_type)).map((p) => ({
      id: p.id, name: p.page_name?.trim() || `Facebook Page ${p.page_id}`,
      customer: choices?.find((c) => c.id === p.id)?.customer,
    }));
    facebookReady = accountChoices.facebook.length > 0;
    if (facebookReady) {
      previewAccountNames.facebook = accountChoices.facebook[0].name;
      accountNames.facebook = accountChoices.facebook[0].name;
    }
    try {
      const ytRows = await query<{ 1: unknown }>(
        "select 1 from socialapp.youtube_channels where user_id=$1 and status='active' and (to_jsonb(youtube_channels)->>'disabled_at') is null limit 1",
        [user.id],
      );
      youtubeReady = ytRows.length > 0;
    } catch {
      youtubeReady = false;
    }
    try {
      const netRows = await query<{ id: string; platform: string; meta: Record<string, unknown> | null }>(
        "select id, platform, meta from socialapp.social_accounts where user_id=$1 and status='active' and access_token_enc is not null and (to_jsonb(social_accounts)->>'disabled_at') is null and platform = any($2::text[]) order by created_at",
        [user.id, NETWORK_IDS],
      );
      for (const r of netRows) {
        if (r.platform === "mastodon" && Number(r.meta?.maxChars) > 0) mastodonMaxByAccount[r.id] = Number(r.meta?.maxChars);
        if (networkReady[r.platform]) continue;
        networkReady[r.platform] = true;
        const meta = r.meta ?? {};
        if (r.platform === "mastodon" && Number(meta.maxChars) > 0) captionMaxOverrides.mastodon = Number(meta.maxChars);
        if (r.platform === "linkedin" && Array.isArray(meta.orgs) && linkedinConfig().companyPages) {
          networkData.linkedinOrgs = (meta.orgs as { urn?: unknown; name?: unknown }[])
            .filter((o) => typeof o.urn === "string")
            .map((o) => ({ urn: String(o.urn), name: typeof o.name === "string" ? o.name : String(o.urn) }));
        }
      }
    } catch {
      // migration 040 not applied yet: the new networks stay unavailable in the composer
    }
    if (initialDraft) {
      try {
        const optRows = await query<{ platform: string; net_options: unknown }>(
          "select platform, net_options from post_targets where post_id=$1 and net_options is not null",
          [initialDraft.id],
        );
        initialDraft.netOptions = Object.fromEntries(optRows.map((r) => [r.platform, r.net_options]));
      } catch {
        // no saved network options (or column missing)
      }
    }
    try {
      commentHourRows = await query<{ hour: number; count: number }>(
        `select extract(hour from created_at at time zone 'UTC')::int as hour, count(*)::int as count from socialapp.dm_queue where user_id=$1 and created_at > now() - interval '30 days' group by 1`,
        [user.id],
      );
    } catch {
      commentHourRows = [];
    }
    // Channels that have a usable posting schedule (at least one time) drive the
    // composer's "Add to queue" / "Next available". Missing table = none set.
    try {
      // Platform-wide schedules; per-account time slots (migration 080) live on each channel's page.
      const schedRows = (await loadWorkspaceSchedules(user.id)).platform;
      scheduleTz = schedRows.find((r) => r.timezone)?.timezone ?? undefined;
      schedulePlatforms = [...new Set(schedRows.filter((r) => (r.times ?? []).length > 0).map((r) => r.platform))];
      scheduleRowCount = schedRows.length;
    } catch {
      schedulePlatforms = [];
    }
    const [rulesRes, upcomingRes, rangeRes, publishedRes, noDateRes] = await Promise.allSettled([
      query<RuleOption>(
        "select id, name, status from socialapp.dm_rules where user_id = $1 order by created_at desc",
        [user.id],
      ),
      query<Post & { media?: unknown }>(
        `select p.id, p.caption, p.first_comment, ${hasTags ? "p.tags," : ""} p.scheduled_at, p.media, p.status, coalesce(array_agg(t.platform order by t.platform) filter (where t.platform is not null), '{}') as platforms, (array_agg(t.error) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error, (array_agg(t.error_kind) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error_kind, (array_agg(t.error_raw) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error_raw, (array_agg(t.platform) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error_platform, min(t.next_retry_at) filter (where t.status = 'retrying') as retry_at, (array_agg(t.warning) filter (where t.warning is not null))[1] as warning from scheduled_posts p left join post_targets t on t.post_id = p.id where p.user_id = $1 and p.status <> 'published' group by p.id order by p.scheduled_at nulls last, p.created_at desc limit 50`,
        [user.id],
      ),
      query<WeekPost>(
        `select p.id, p.caption, ${hasTags ? "p.tags," : ""} p.scheduled_at, p.status, p.media, p.ig_format,
           coalesce(array_agg(t.platform order by t.platform) filter (where t.platform is not null), '{}') as platforms,
           (array_agg(t.insights) filter (where t.platform = 'instagram' and t.insights is not null))[1] as insights,
           (array_agg(t.external_post_id) filter (where t.platform = 'facebook' and t.status = 'published'))[1] as fb_post_id,
          (array_agg(t.error) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error,
           (array_agg(t.error_kind) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error_kind,
           (array_agg(t.error_raw) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error_raw,
           (array_agg(t.platform) filter (where t.status in ('failed','retrying') and t.error is not null))[1] as error_platform,
           min(t.next_retry_at) filter (where t.status = 'retrying') as retry_at,
           (array_agg(t.warning) filter (where t.warning is not null))[1] as warning
         from scheduled_posts p left join post_targets t on t.post_id = p.id where p.user_id = $1 and p.scheduled_at >= $2 and p.scheduled_at < $3 group by p.id order by p.scheduled_at limit 300`,
        [user.id, rangeStart, rangeEnd],
      ),
      query<PublishedPost>(
        "select p.id, p.caption, p.media, max(t.published_at) as published_at, coalesce(array_agg(t.platform order by t.platform) filter (where t.platform is not null), '{}') as platforms from scheduled_posts p left join post_targets t on t.post_id = p.id where p.user_id = $1 and p.status = 'published' group by p.id order by max(t.published_at) desc nulls last limit 10",
        [user.id],
      ),
      // "No date": drafts saved without a time (they have no slot on the grid).
      view === "week"
        ? query<WeekPost>(
            `select p.id, p.caption, ${hasTags ? "p.tags," : ""} p.scheduled_at, p.status, p.media, p.ig_format,
               coalesce(array_agg(t.platform order by t.platform) filter (where t.platform is not null), '{}') as platforms,
               null as insights, null as fb_post_id, null as error
             from scheduled_posts p left join post_targets t on t.post_id = p.id
             where p.user_id = $1 and p.status = 'draft' and p.scheduled_at is null group by p.id order by p.created_at desc limit 50`,
            [user.id],
          )
        : Promise.resolve([] as WeekPost[]),
    ]);
    if (rulesRes.status === "fulfilled") rules = rulesRes.value;
    else rulesFailed = true;
    if (upcomingRes.status === "fulfilled") rows = upcomingRes.value;
    else rowsFailed = true;
    try {
      const accRows = await query<{ platform: string; username: string | null; page_name: string | null; status: string }>(
        "select platform, username, page_name, status from socialapp.social_accounts where user_id=$1 and status in ('active','expired') order by (status = 'active') desc, created_at",
        [user.id],
      );
      for (const a of accRows) {
        const name = a.username ? (a.platform === "linkedin" || a.platform === "gbp" || a.platform === "fb_group" || isExtraNetwork(a.platform) ? a.username : `@${a.username.replace(/^@/, "")}`) : (a.page_name ?? a.platform);
        // Composer preview: the account the post would go out as, even if it needs reconnecting.
        if (!previewAccountNames[a.platform]) previewAccountNames[a.platform] = name;
        if (a.status !== "active" || accountNames[a.platform]) continue;
        accountNames[a.platform] = name;
      }
    } catch {
      accountNames = {};
    }
    if (rangeRes.status === "fulfilled") weekRows = rangeRes.value;
    else weekRowsFailed = true;
    if (publishedRes.status === "fulfilled") publishedRows = publishedRes.value;
    if (noDateRes.status === "fulfilled") noDateRows = noDateRes.value;
    // Networks with several accounts: name the one each post goes to, not the first connected.
    const multi = Object.keys(accountChoices);
    const postRows: { id: string; account_names?: Record<string, string> }[] = [...rows, ...weekRows, ...noDateRows];
    if (multi.length > 0 && postRows.length > 0) {
      const targets = await query<{ post_id: string; platform: string; account: string }>(
        "select post_id, platform, coalesce(social_account_id, youtube_channel_id) as account from socialapp.post_targets where post_id = any($1::uuid[]) and platform = any($2::text[]) and coalesce(social_account_id, youtube_channel_id) is not null",
        [[...new Set(postRows.map((r) => r.id))], multi],
      ).catch(() => []);
      for (const row of postRows) {
        const names: Record<string, string> = {};
        for (const t of targets) {
          const name = t.post_id === row.id ? accountChoices[t.platform]?.find((c) => c.id === t.account)?.name : undefined;
          if (name) names[t.platform] = names[t.platform] ? `${names[t.platform]}, ${name}` : name;
        }
        row.account_names = names;
      }
    }
    else publishedFailed = true;
    customers = await listCustomers(user.id);
    if (customer && customers.some((c) => c.id === customer)) {
      customerPostIds = await postIdsForCustomer(user.id, customer, [...weekRows, ...noDateRows].map((p) => p.id)).catch(() => null);
    }
  }

  // An edit link to a post that has gone out since: nothing to edit any more, so show the calendar.
  if (draftWentOut) redirect(reloadHref);

  const bestHoursUtc = topHours(commentHourRows, 3).map((r) => r.hour);
  const allTags = allPostTags(weekRows);
  const statusFilter = parseStatus(status);
  const channels = parseChannels(channel);
  const ofCustomer = <T extends { id: string }>(list: T[]) => (customerPostIds ? list.filter((p) => customerPostIds.has(p.id)) : list);
  const filteredWeekRows = ofCustomer(filterPosts(weekRows, { channels, status: statusFilter, tag }));
  const noDatePosts: NoDatePost[] = ofCustomer(filterPosts(noDateRows, { channels, status: statusFilter === "draft" ? "" : statusFilter, tag }))
    .map((p) => ({ id: p.id, caption: p.caption ?? "", platforms: p.platforms }));
  const calendarPosts = filteredWeekRows.map(toCalendarPost);
  // AI on (env or stored key, src/lib/featureReadinessNow.ts)? Admins get a link to switch it on.
  const [aiReady, wctx] = await Promise.all([isFeatureReadyNow("ai"), getWorkspaceContext()]);
  // Platform super-admin checks use the real signed-in person, not the workspace owner.
  const viewer = wctx?.user ?? null;
  // Team workspaces: the Approvals tab shows for anyone in a team (count = posts waiting).
  const canReview = wctx ? roleAtLeast(wctx.role, "admin") : false;
  const pendingCount = wctx && isDbConfigured() ? await countPendingApprovals(wctx.ownerId) : 0;
  let hasTeam = Boolean(wctx && !wctx.isOwnWorkspace);
  if (wctx && !hasTeam && isDbConfigured()) {
    hasTeam = (await query<{ n: number }>("select count(*)::int as n from socialapp.workspace_members where owner_user_id=$1", [wctx.ownerId]).catch(() => [{ n: 0 }]))[0]?.n > 0;
  }
  const pendingItems =
    view === "approvals" && wctx && isDbConfigured()
      ? (await listPendingApprovals(wctx.ownerId))
          .filter((p) => canReview || p.requestedBy === wctx.user.id)
          .map((p) => ({ ...p, scheduledAt: p.scheduledAt ? new Date(p.scheduledAt).toISOString() : null, updatedAt: new Date(p.updatedAt).toISOString() }))
      : [];
  // Channels the user can filter by: every connected channel (YouTube lives in its own table) plus any on loaded posts.
  const connectedChannels = [...new Set([...Object.keys(previewAccountNames), ...(youtubeReady ? ["youtube"] : [])])];
  const channelOptions = [...new Set([...connectedChannels, ...weekRows.flatMap((p) => p.platforms)])].sort();
  const pubSub = "Plan, schedule and publish posts to your social channels.";
  const listPosts: Post[] = rows.map(({ media, ...row }) => ({ ...row, ...thumbOf(media) }));
  const publishedPosts: CalendarPost[] = publishedRows.map((row) => ({
    id: row.id,
    caption: row.caption ?? "",
    scheduled_at: row.published_at,
    status: "published",
    platforms: row.platforms,
    ...thumbOf(row.media),
  }));
  const filterQuery = [
    channels.length > 0 && `channel=${encodeURIComponent(channels.join(","))}`,
    statusFilter && `status=${statusFilter}`,
    tag && `tag=${encodeURIComponent(tag)}`,
    tz && /^[A-Za-z0-9_+\-/]{1,64}$/.test(tz) && `tz=${encodeURIComponent(tz)}`,
    customerPostIds && `customer=${encodeURIComponent(customer)}`,
  ].filter(Boolean).map((q) => `&${q}`).join("");
  const weekEndDay = new Date(weekStart.getTime() + 6 * 86_400_000);
  const shortDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const thisWeek = weekQueryParam(weekUtcStart(new Date(`${todayKey}T00:00:00.000Z`), prefs.weekStart));
  const thisMonth = todayKey.slice(0, 7);
  const isCreate = view === "ideas";
  const calendarActive = view === "week" || view === "month" || view === "day";
  const emptyRange = !rowsFailed && !weekRowsFailed && rows.length === 0 && weekRows.length === 0;

  // "Campaign from brief": connected channels first; with none connected, every channel (drafts need no connection).
  const campaignConnected = ALLOWED_PLATFORMS.filter(
    (p) => Boolean(accountNames[p]) || (p === "facebook" && facebookReady) || (p === "threads" && threadsReady) || (p === "youtube" && youtubeReady),
  );
  const campaignChannels = campaignConnected.length > 0 ? campaignConnected : ALLOWED_PLATFORMS.filter((p) => p !== "ig_personal" && p !== "fb_group");

  // First channel connected, no posting schedule yet: seed the default one in the browser's zone.
  const seedSchedule = scheduleRowCount === 0 && Object.keys(accountNames).some((p) => (SCHEDULABLE_PLATFORMS as readonly string[]).includes(p));

  return (
    <div className={styles.calendarPage}>
      {!tz && !prefs.timezone && !week && !month && !date && (view === "day" || view === "week" || view === "month") && <LocalToday serverToday={todayKey} />}
      <StatusRefresh
        waiting={rows.filter((r) => r.scheduled_at && ["scheduled", "publishing"].includes(r.status)).map((r) => ({ id: r.id, dueAt: new Date(r.scheduled_at!).getTime() }))}
        finished={[...rows.filter((r) => r.status === "failed"), ...publishedPosts].map((p) => ({ id: p.id, status: p.status, where: p.platforms.map((x) => PLATFORM_LABEL[x] ?? x).join(", ") }))}
      />
      <ScheduleSeeder needed={seedSchedule} />
      <header className={styles.pubHeader}>
        <div className={styles.pubTitleWrap}>
          <span className={styles.pubIcon} aria-hidden="true">{isCreate ? <Lightbulb width={20} height={20} /> : <CalendarDays width={20} height={20} />}</span>
          <div>
            <h1 className={styles.pubTitle}>{isCreate ? "Create" : "Publish"}</h1>
            <p className={styles.pubSub}>{isCreate ? "Collect ideas, turn them into posts, and reuse your templates." : pubSub}</p>
          </div>
        </div>
        <div className={styles.pubActions}>
          {!isCreate && (
            <nav className={styles.viewSwitch} aria-label="Publish view">
              <Link href="/app/publish?view=list" aria-current={view === "list" ? "page" : undefined} className={`${styles.viewLink} ${view === "list" ? styles.viewLinkActive : ""}`}>
                <List width={16} height={16} aria-hidden="true" /> List
              </Link>
              <Link href="/app/publish?view=month" aria-current={calendarActive ? "page" : undefined} className={`${styles.viewLink} ${calendarActive ? styles.viewLinkActive : ""}`}>
                <CalendarDays width={16} height={16} aria-hidden="true" /> Calendar
              </Link>
              <Link href="/app/publish?view=grid" aria-current={view === "grid" ? "page" : undefined} className={`${styles.viewLink} ${view === "grid" ? styles.viewLinkActive : ""}`}>
                <LayoutGrid width={16} height={16} aria-hidden="true" /> Grid
              </Link>
              {(hasTeam || pendingCount > 0) && (
                <Link href="/app/publish?view=approvals" aria-current={view === "approvals" ? "page" : undefined} className={`${styles.viewLink} ${view === "approvals" ? styles.viewLinkActive : ""}`}>
                  <CheckCircle2 width={16} height={16} aria-hidden="true" /> Approvals
                  {pendingCount > 0 && <span className={approvalStyles.count} aria-label={`${pendingCount} waiting`}>{pendingCount > 99 ? "99+" : pendingCount}</span>}
                </Link>
              )}
            </nav>
          )}
          <CampaignDialog aiReady={aiReady} aiAdmin={isAdmin(viewer)} autoOpen={campaign === "1"} channels={campaignChannels} mediaPlan={mediaPlan} />
          <Link href={`${reloadHref}&compose=1`} scroll={false} className={styles.newPostBtn}>
            <Plus width={18} height={18} aria-hidden="true" /> <span className={styles.newPostText}>New post</span>
          </Link>
        </div>
        {isCreate && (
          <nav className={styles.pageTabs} aria-label="Create">
            <Link href="/app/create" aria-current="page" className={`${styles.pageTab} ${styles.pageTabActive}`}>
              <Lightbulb width={15} height={15} aria-hidden="true" /> Ideas
            </Link>
            <Link href="/app/templates" className={styles.pageTab}>
              <LayoutTemplate width={15} height={15} aria-hidden="true" /> Templates
            </Link>
          </nav>
        )}
      </header>
      {draftFailed ? (
        <LoadFailed
          message={draftPublishingSoon ? "This post is about to publish and can no longer be edited." : "We couldn’t load this draft. Your saved post is unchanged."}
          reloadHref={draftPublishingSoon ? reloadHref : `/app/publish?draft=${encodeURIComponent(draft ?? "")}#new`}
        />
      ) : ideaFailed ? (
        <LoadFailed
          message="We couldn’t load this idea. Your saved idea is unchanged."
          reloadHref={reloadHref}
        />
      ) : rulesFailed ? (
        <section className={styles.viewSection} aria-labelledby="composer-unavailable">
          <h2 id="composer-unavailable" className="sr-only">Composer unavailable</h2>
          <LoadFailed
            message="We couldn’t load your Auto-DM rules, so the composer is hidden. Scheduling now could post without the Auto-DM you meant to attach."
            reloadHref={reloadHref}
          />
        </section>
      ) : (
        <ComposerDialog title={initialIdea ? "Create post from idea" : initialDraft ? (initialDraft.status === "scheduled" ? "Edit scheduled post" : "Edit draft") : "Create post"}>
          <Composer key={initialIdea ? `idea-${initialIdea.id}` : (initialDraft?.id ?? "new")} rules={rules} bestHoursUtc={bestHoursUtc} initialDraft={initialDraft} initialIdea={initialIdea} facebookReady={facebookReady} threadsReady={threadsReady} schedulePlatforms={schedulePlatforms} youtubeReady={youtubeReady} scheduledUsage={scheduledUsage} accountNames={previewAccountNames} networkReady={networkReady} captionMaxOverrides={captionMaxOverrides} mastodonMaxByAccount={mastodonMaxByAccount} networkData={networkData} mediaPlan={mediaPlan} accountChoices={accountChoices} needsApproval={wctx?.needsApproval ?? false} threadNetworks={threadNetworks} shortenLinksDefault={shortenLinksDefault} />
        </ComposerDialog>
      )}
      {view === "month" ? (
        <section className={styles.viewSection} aria-label="Month calendar">
          <CalendarToolbar
            view="month"
            label={monthStart.toLocaleDateString("en-US", MONTH_FMT)}
            prevHref={`/app/publish?view=month&month=${monthQueryParam(prevMonth)}${filterQuery}`}
            nextHref={`/app/publish?view=month&month=${monthQueryParam(nextMonth)}${filterQuery}`}
            todayHref={`/app/publish?view=month${filterQuery}`}
            isCurrent={monthQueryParam(monthStart) === thisMonth}
            channels={channelOptions}
            tags={allTags}
            scheduleTz={scheduleTz}
            userTz={prefs.timezone}
            customers={customers}
          />
          <MonthView
            posts={calendarPosts}
            monthStart={monthStart}
            weekStart={prefs.weekStart}
            userTz={prefs.timezone}
            composeBase={`/app/publish?view=month&month=${monthQueryParam(monthStart)}&compose=1`}
            accounts={accountNames}
            loadError={
              weekRowsFailed
                ? { message: "We couldn’t load the posts scheduled for this month. They may still exist.", reloadHref }
                : undefined
            }
          />
          {emptyRange && <CalendarEmptyState composeHref={`${reloadHref}&compose=1`} />}
        </section>
      ) : view === "day" ? (
        <section className={styles.viewSection} aria-label="Day calendar">
          <CalendarToolbar
            view="day"
            label={dayStart.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
            prevHref={`/app/publish?view=day&date=${prevDayKey}${filterQuery}`}
            nextHref={`/app/publish?view=day&date=${nextDayKey}${filterQuery}`}
            todayHref={`/app/publish?view=day${filterQuery}`}
            isCurrent={dayKey === todayKey}
            channels={channelOptions}
            tags={allTags}
            scheduleTz={scheduleTz}
            userTz={prefs.timezone}
            customers={customers}
          />
          <WeekView
            posts={calendarPosts}
            weekStart={dayStart}
            userTz={prefs.timezone}
            singleDay={dayKey}
            composeBase={`/app/publish?view=day&date=${dayKey}${filterQuery}&compose=1`}
            accounts={accountNames}
            loadError={
              weekRowsFailed
                ? { message: "We couldn’t load the posts scheduled for this day. They may still exist.", reloadHref }
                : undefined
            }
          />
          {emptyRange && <CalendarEmptyState composeHref={`${reloadHref}&compose=1`} />}
        </section>
      ) : view === "week" ? (
        <section className={styles.viewSection} aria-label="Week calendar">
          <CalendarToolbar
            view="week"
            label={weekMonthLabel(weekStart, weekEndDay)}
            subLabel={`${shortDay(weekStart)} – ${shortDay(weekEndDay)}`}
            prevHref={`/app/publish?view=week&week=${weekQueryParam(prevStart)}${filterQuery}`}
            nextHref={`/app/publish?view=week&week=${weekQueryParam(nextStart)}${filterQuery}`}
            todayHref={`/app/publish?view=week${filterQuery}`}
            isCurrent={weekQueryParam(weekStart) === thisWeek}
            channels={channelOptions}
            tags={allTags}
            noDate={noDatePosts}
            scheduleTz={scheduleTz}
            userTz={prefs.timezone}
            customers={customers}
          />
          <WeekView
            posts={calendarPosts}
            weekStart={weekStart}
            userTz={prefs.timezone}
            composeBase={`/app/publish?view=week&week=${weekQueryParam(weekStart)}${filterQuery}&compose=1`}
            accounts={accountNames}
            loadError={
              weekRowsFailed
                ? { message: "We couldn’t load the posts scheduled for this week. They may still exist.", reloadHref }
                : undefined
            }
          />
          {emptyRange && <CalendarEmptyState composeHref={`${reloadHref}&compose=1`} />}
        </section>
      ) : null}
      {view === "ideas" && (
        <>
          <IdeasBoard ideas={ideas} loadFailed={ideasFailed} />
          <PostList
            posts={listPosts.filter((post) => post.status === "draft")}
            initialFilter="draft"
            title="Drafts"
            showStatusFilters={false}
            composeHref="/app/create?tab=ideas&compose=1"
            accounts={accountNames}
            loadError={
              rowsFailed
                ? { message: "We couldn’t load your drafts. They may still exist.", reloadHref: queueReloadHref }
                : undefined
            }
          />
        </>
      )}
      {view === "approvals" && wctx && (
        <ApprovalsPanel items={pendingItems} canReview={canReview} userId={wctx.user.id} platformLabel={PLATFORM_LABEL as Record<string, string>} />
      )}
      {view === "grid" && (
        <GridView
          posts={[...listPosts, ...publishedPosts].filter((p) => channels.length === 0 || p.platforms.some((pl) => channels.includes(pl)))}
          composeHref={`${reloadHref}&compose=1`}
          accounts={accountNames}
          loadError={rowsFailed ? { message: "We couldn’t load your posts. They may still exist.", reloadHref } : undefined}
        />
      )}
      {view === "list" && (
        <>
          <PostList
            posts={listPosts}
            initialFilter={initialFilter}
            title="Upcoming and drafts"
            showQueueTab
            published={publishedPosts}
            accounts={accountNames}
            loadError={
              rowsFailed
                ? { message: "We couldn’t load your scheduled posts and drafts. They may still exist.", reloadHref: queueReloadHref }
                : undefined
            }
          />
          {publishedFailed && (
            <section className={styles.published} aria-label="Recently published">
              <h2 className={styles.sectionTitle}>Recently published</h2>
              <LoadFailed
                message="We couldn’t load your publishing history. Your published posts are still there."
                reloadHref={reloadHref}
                className={styles.mt}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
