import Link from "next/link";
import { Suspense } from "react";
import { Mail, Plus, Settings, Youtube } from "lucide-react";
import EmptyState from "../EmptyState";
import { BtnA, PageHero } from "@/components/ui/kit";
import SubmitButton from "@/components/ui/SubmitButton";
import ui from "@/components/ui/ui.module.css";
import { asOwnerUser, requireWorkspace } from "@/lib/workspace";
import { BRAND } from "@/lib/brand";
import { listApiKeys } from "@/lib/apiKeys";
import { isDbConfigured, query } from "@/lib/db";
import { FEATURE_COPY, isFeatureReady } from "@/lib/featureReadiness";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { isAdmin } from "@/lib/admin";
import AiOffNote, { AI_SETTINGS_HREF } from "@/components/AiOffNote";
import { isIgConfigured } from "@/lib/instagram";
import { isMetaLoginConfigured, webhookErrorText } from "@/lib/metaLogin";
import { isThreadsConfigured } from "@/lib/threadsAuth";
import { facebookPageStatus } from "@/lib/facebookPublish";
import { accountLimitMessage, PLAN_LIMITS, planForUser } from "@/lib/planLimits";
import { libraryUsage } from "@/lib/mediaLibrary";
import { PLAN_MEDIA_LIMITS, formatBytes, libraryStorageLabel } from "@/lib/mediaLimits";
import { isYouTubeConfigured } from "@/lib/youtubeAuth";
import { connectHref, networkAvailability } from "@/lib/networks/registry";
import { isNetworkId } from "@/lib/networks/common";
import ConfirmAction from "./ConfirmAction";
import { createApiKeyAction, deleteMyAccountAction, disconnectAccountAction, disconnectYouTubeAction, revokeApiKeyAction, saveAiReplySettings, saveBrandVoice } from "./actions";
import AccountProfile from "./AccountProfile";
import AiReplyPreview from "./AiReplyPreview";
import ChannelSchedules, { type ChannelScheduleInput } from "./ChannelSchedules";
import DeleteAccountForm from "./DeleteAccountForm";
import { NEW_API_KEY_COOKIE, readNewApiKey } from "@/lib/newApiKeyFlash";
import { cookies } from "next/headers";
import PaymentsSettings from "./PaymentsSettings";
import ScheduleSeeder from "./ScheduleSeeder";
import { SCHEDULABLE_PLATFORMS } from "@/lib/postingSchedule";
import styles from "../app-page.module.css";
import local from "./settings.module.css";
import SettingsNav from "./SettingsNav";
import AutoPostSection from "./AutoPostSection";
import WebhooksSection from "./WebhooksSection";
import SignaturesSection from "./SignaturesSection";
import SetsSection from "./SetsSection";
import LinkShorteningSection from "@/app/app/insights/LinkShorteningSection";
import { saveCalendarPrefsAction } from "./actions";
import { loadUserPrefs } from "@/lib/userPrefs";
import { EXTRA_NETWORK_LABEL } from "@/lib/networks/tokenNetworks";

const SECTIONS = [
  { id: "account", label: "Account" },
  { id: "team", label: "Team" },
  { id: "channels", label: "Channels" },
  { id: "schedule", label: "Posting schedule" },
  { id: "preferences", label: "Preferences" },
  { id: "signatures", label: "Signatures" },
  { id: "sets", label: "Sets" },
  { id: "links", label: "Link shortening" },
  { id: "payments", label: "Payments" },
  { id: "plan", label: "Plan & billing" },
  { id: "api-keys", label: "API keys" },
  { id: "autopost", label: "Auto Post" },
  { id: "webhooks", label: "Webhooks" },
  { id: "danger", label: "Danger zone" },
];

export const metadata = { title: "Settings" };

type Account = {
  id: string;
  external_id: string;
  access_token_enc: string | null;
  platform: string;
  username: string | null;
  status: string;
  token_expires_at: Date | null;
  /** Has a live refresh token: Poskoo renews the short access token itself (TikTok, X, Bluesky, Tumblr...). */
  renews: boolean;
  auth_type: string | null;
  page_name: string | null;
  page_id: string | null;
  scopes: string[] | null;
  meta: unknown;
};

function tokenState(a: Account): "ok" | "expiring" | "expired" {
  if (a.status === "expired" || a.status === "disconnected") return "expired";
  if (a.token_expires_at && !a.renews) {
    const exp = new Date(a.token_expires_at).getTime();
    const now = Date.now();
    if (exp < now) return "expired";
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (exp - now <= sevenDaysMs) return "expiring";
  }
  return "ok";
}

const TOKEN_PILL: Record<ReturnType<typeof tokenState>, { label: string; className: string }> = {
  ok: { label: "Connected", className: `${ui.pill} ${ui.pillMint}` },
  expiring: { label: "Expires soon", className: `${ui.pill} ${ui.pillPeach}` },
  expired: { label: "Reconnect needed", className: `${ui.pill} ${ui.pillPeach}` },
};

const NEW_NETWORK_LABEL: Record<string, string> = { tiktok: "TikTok", bluesky: "Bluesky", mastodon: "Mastodon", linkedin: "LinkedIn", pinterest: "Pinterest", x: "X", gbp: "Google Business Profile", ig_personal: "Instagram (personal, reminders)", fb_group: "Facebook Group (reminders)", ...EXTRA_NETWORK_LABEL };

function platformLabel(p: string): string {
  if (NEW_NETWORK_LABEL[p]) return NEW_NETWORK_LABEL[p];
  if (p === "threads") return "Threads";
  if (p === "facebook") return "Facebook";
  if (p === "instagram") return "Instagram";
  return p;
}

const BANNERS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  connected: { tone: "ok", text: "Instagram account connected." },
  error: { tone: "warn", text: "We couldn't connect your Instagram account. Please try again." },
  not_configured: { tone: "warn", text: "Instagram connection isn't set up on this server yet." },
  disconnected: { tone: "ok", text: "Account disconnected. Its access token was deleted." },
  disconnect_error: { tone: "warn", text: "We couldn't disconnect that account. Please try again." },
  connected_no_webhooks: { tone: "warn", text: "Instagram account connected and ready for posting. Auto-DM and the inbox are not available for it yet; the note on the account below says why." },
  declined: { tone: "warn", text: "You declined the permissions Poskoo needs. Try again and keep all boxes ticked." },
  missing_permissions: { tone: "warn", text: "Some permissions were turned off in the Facebook window (Pages or publishing). Connect again and keep every option switched on." },
  no_pages: { tone: "warn", text: "You didn't share any Facebook Page with Poskoo. Connect again and select the Page your Instagram professional account is linked to." },
  no_ig_business: { tone: "warn", text: "We couldn't find an Instagram professional account linked to your Facebook Page. Link one in Instagram settings, then reconnect." },
  expired_code: { tone: "warn", text: "Your Facebook login expired before we could finish. Please connect again." },
  state_error: { tone: "warn", text: "The Facebook login link expired or was opened in another browser. Please connect again from this page." },
  pick_expired: { tone: "warn", text: "Choosing an account took too long. Please connect again." },
};

const THREADS_BANNERS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  connected: { tone: "ok", text: "Threads connected. You can now pick Threads when you schedule a post." },
  declined: { tone: "warn", text: "You declined the permissions Poskoo needs for Threads. Try again and keep all boxes ticked." },
  state_error: { tone: "warn", text: "The Threads login link expired or was opened in another browser. Please connect again from this page." },
  error: { tone: "warn", text: "We couldn't connect your Threads account. Please try again." },
  not_configured: { tone: "warn", text: "Threads connection isn't set up on this server yet." },
};

const YOUTUBE_BANNERS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  connected: { tone: "ok", text: "YouTube channel connected. You can now pick YouTube when you schedule a video." },
  declined: { tone: "warn", text: "You declined the permissions Poskoo needs for YouTube. Try again and choose “Allow”." },
  state_error: { tone: "warn", text: "The YouTube link expired or was opened in another browser. Please connect again from this page." },
  no_refresh_token: { tone: "warn", text: "YouTube didn't grant upload access. Connect again and choose “Allow” so Poskoo can upload your videos." },
  channel_not_found: { tone: "warn", text: "We couldn't find your YouTube channel. Please connect again." },
  disconnected: { tone: "ok", text: "YouTube channel disconnected. New videos will no longer upload to it." },
  disconnect_error: { tone: "warn", text: "We couldn't disconnect your YouTube channel. Please try again." },
  not_configured: { tone: "warn", text: "YouTube connection isn't set up on this server yet." },
  needs_reconnect: { tone: "warn", text: "YouTube needs you to reconnect so videos keep uploading. Connect again and choose “Allow”." },
  error: { tone: "warn", text: "We couldn't connect your YouTube channel. Please try again." },
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ig?: string | string[]; voice?: string | string[]; account?: string | string[]; threads?: string | string[]; ai_reply?: string | string[]; schedule?: string | string[]; prefs?: string | string[]; yt?: string | string[]; api_key?: string | string[]; key?: string | string[]; payments?: string | string[]; webhook?: string | string[]; msg?: string | string[]; status?: string | string[] }> }) {
  // Workspace settings: owners and admins only (members are sent back to /app). Personal sections
  // (sign-in email, API keys, delete account) only show in the person's own workspace.
  const ctx = await requireWorkspace("admin");
  const user = asOwnerUser(ctx);
  const own = ctx.isOwnWorkspace;
  const sections = SECTIONS.filter((s) => (own || !["api-keys", "danger", "plan"].includes(s.id)) && (ctx.role === "owner" || s.id !== "payments"));
  const mediaPending = isDbConfigured() ? await libraryUsage(user.id).catch(() => 0) : 0;
  const plan = await planForUser(user.id);
  const { ig, voice: voiceParam, account: accountParam, threads: threadsParam, ai_reply: aiReplyParam, schedule: scheduleParam, prefs: prefsParam, yt: ytParam, api_key: apiKeyParam, payments: paymentsParam, webhook: webhookParam, msg: msgParam, status: statusParam } = await searchParams;
  const apiKey = typeof apiKeyParam === "string" ? apiKeyParam : null;
  const newKey = apiKey === "created" ? readNewApiKey((await cookies()).get(NEW_API_KEY_COOKIE)?.value) : null;
  const voiceSaved = voiceParam === "saved";
  const voiceFailed = voiceParam === "error";
  const aiReplySaved = aiReplyParam === "saved";
  const aiReplyFailed = aiReplyParam === "error";
  const scheduleSaved = scheduleParam === "saved";
  const prefsSaved = prefsParam === "saved";
  const prefsFailed = prefsParam === "error";
  const prefs = await loadUserPrefs(user.id);
  const prefZones = [...new Set(["UTC", ...(prefs.timezone ? [prefs.timezone] : []), ...Intl.supportedValuesOf("timeZone")])];
  const scheduleFailed = scheduleParam === "error";
  const account = typeof accountParam === "string" ? accountParam : null;
  const banner = typeof ig === "string" && Object.hasOwn(BANNERS, ig) ? BANNERS[ig] : null;
  const threadsBanner = typeof threadsParam === "string" && Object.hasOwn(THREADS_BANNERS, threadsParam) ? THREADS_BANNERS[threadsParam] : null;
  const youtubeBanner = typeof ytParam === "string" && Object.hasOwn(YOUTUBE_BANNERS, ytParam) ? YOUTUBE_BANNERS[ytParam] : null;
  const accounts = isDbConfigured()
    ? await query<Account>(
        "select id, external_id, access_token_enc, platform, username, status, token_expires_at, (refresh_token_enc is not null and (refresh_expires_at is null or refresh_expires_at > now())) as renews, auth_type, page_name, page_id, scopes, meta from socialapp.social_accounts where user_id=$1 order by created_at",
        [user.id]
      )
    : [];
  // Facebook Page posting rides on an Instagram account connected with Facebook Login: the same rule
  // as the composer decides what the Facebook row shows (facebookPageStatus).
  const facebook = facebookPageStatus(accounts.map((a) => ({ ...a, has_token: a.access_token_enc !== null })));
  const limitBanner = [ig, threadsParam, ytParam].includes("limit")
    ? accountLimitMessage(PLAN_LIMITS[plan].socialAccounts, plan)
    : null;
  let emailVerifiedAt: Date | null = null;
  if (isDbConfigured() && user.emailVerified) {
    try {
      emailVerifiedAt = (await query<{ email_verified_at: Date | null }>("select email_verified_at from socialapp.users where id=$1", [user.id]))[0]?.email_verified_at ?? null;
    } catch {
      emailVerifiedAt = null;
    }
  }
  const voiceRows = isDbConfigured()
    ? await query<{ brand_voice: string | null }>("select brand_voice from socialapp.users where id=$1", [user.id])
    : [];
  const voice = voiceRows[0]?.brand_voice ?? null;
  const aiAccounts = isDbConfigured()
    ? await query<{ id: string; username: string | null; ai_reply_enabled: boolean; ai_reply_instructions: string | null; ai_booking_link: string | null }>(
        "select id, username, ai_reply_enabled, ai_reply_instructions, ai_booking_link from socialapp.social_accounts where user_id=$1 and platform='instagram' and status='active' order by created_at",
        [user.id]
      )
    : [];
  // AI DM replies need the AI key (env or saved in Admin → Settings) AND the owner's separate
  // AI_REPLIES_ENABLED=1 switch, because they send messages without a human (featureReadiness "ai_replies").
  const [aiConfigured, aiKeyReady] = await Promise.all([isFeatureReadyNow("ai_replies"), isFeatureReadyNow("ai")]);
  const viewerIsAdmin = isAdmin(ctx.user);
  const emailReady = isFeatureReady("email");
  // Instagram login needs the Meta app keys on the server; until then show a clear "not yet" state.
  const connectReady = isMetaLoginConfigured() || isIgConfigured();
  // Per-channel posting schedules, only for channels the user has connected.
  const connectedPlatforms = [...new Set(accounts.filter((a) => a.status === "active").map((a) => a.platform))];
  const channelSchedules: ChannelScheduleInput[] = [];
  let scheduleRowCount = 0;
  let schedulesReadable = false;
  if (isDbConfigured()) {
    try {
      // Platform-wide schedules only; per-account time slots live on each channel's page (migration 080).
      const schedRows = await query<{ platform: string; timezone: string; days: number[]; times: string[] }>(
        "select platform, timezone, days, times from socialapp.posting_schedules where user_id=$1 and social_account_id is null",
        [user.id],
      ).catch(() =>
        query<{ platform: string; timezone: string; days: number[]; times: string[] }>(
          "select platform, timezone, days, times from socialapp.posting_schedules where user_id=$1",
          [user.id],
        ),
      );
      schedulesReadable = true;
      scheduleRowCount = schedRows.length;
      for (const row of schedRows) {
        if (connectedPlatforms.includes(row.platform)) {
          channelSchedules.push({ platform: row.platform, timezone: row.timezone, days: row.days ?? [], times: row.times ?? [], saved: true });
        }
      }
    } catch {
      // posting_schedules not present yet (migration pending): treat as no schedules set.
    }
  }
  // Every connected channel gets a schedule form, also before its first save (suggested default).
  for (const platform of connectedPlatforms) {
    if ((SCHEDULABLE_PLATFORMS as readonly string[]).includes(platform) && !channelSchedules.some((c) => c.platform === platform)) {
      channelSchedules.push({ platform, timezone: "UTC", days: [], times: [], saved: false });
    }
  }
  const seedSchedule = schedulesReadable && scheduleRowCount === 0 && channelSchedules.length > 0;
  channelSchedules.sort((a, b) => a.platform.localeCompare(b.platform));
  const youtubeChannel = isDbConfigured()
    ? (
        await query<{ id: string; channel_id: string; title: string; avatar_url: string | null; status: string }>(
          "select id, channel_id, title, avatar_url, status from socialapp.youtube_channels where user_id=$1 order by updated_at desc limit 1",
          [user.id],
        )
      )[0] ?? null
    : null;
  const apiKeys = isDbConfigured() && own ? await listApiKeys(ctx.user.id) : [];
  // Reconnect only works when the server has that network's keys; otherwise show one "not switched on" note instead.
  const netsReady = networkAvailability();
  const canConnect = (platform: string) =>
    platform === "instagram" || platform === "facebook"
      ? connectReady
      : platform === "threads"
        ? isThreadsConfigured()
        : platform === "youtube"
          ? isYouTubeConfigured()
          : isNetworkId(platform)
            ? netsReady[platform]
            : true;
  const youtubeReady = isYouTubeConfigured();
  const code = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" } as const;
  return (
    <div className={styles.page}>
      <PageHero
        title="Settings"
        lede="Your account, connected channels, posting schedule, payments and plan."
        icon={<Settings width={20} height={20} />}
      />
      <SettingsNav sections={sections} />
      {banner && (
        <p role="status" className={`${ui.notice} ${banner.tone === "warn" ? ui.noticeWarn : ""}`}>{banner.text}</p>
      )}
      {threadsBanner && (
        <p role="status" className={`${ui.notice} ${threadsBanner.tone === "warn" ? ui.noticeWarn : ""}`}>{threadsBanner.text}</p>
      )}
      {youtubeBanner && (
        <p role="status" className={`${ui.notice} ${youtubeBanner.tone === "warn" ? ui.noticeWarn : ""}`}>{youtubeBanner.text}</p>
      )}
      {limitBanner && (
        <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>
          {limitBanner}
          {plan !== "Agency" ? <>{" "}<Link href="/app/settings/billing" className={ui.link}>See plans</Link></> : null}
        </p>
      )}

      <div id="account" className={local.group}>
        {own ? (
        <section className={styles.section} aria-labelledby="signin-heading">
          <h2 id="signin-heading" className={styles.sectionTitle}>Account</h2>
          <ul className={styles.accountList}>
            <li className={styles.accountCard}>
              <div className={styles.accountIdentity}>
                <span className={local.connectIcon} aria-hidden="true"><Mail width={18} height={18} /></span>
                <span className={styles.username}>{user.email}</span>
              </div>
              <div className={styles.accountActions}>
                <span className={user.emailVerified ? `${ui.pill} ${ui.pillMint}` : emailReady ? `${ui.pill} ${ui.pillPeach}` : `${ui.pill} ${ui.pillSoon}`}>
                  {user.emailVerified ? "Email verified" : emailReady ? "Email not verified" : "Verification not available yet"}
                </span>
              </div>
              <p className={`${ui.hint} ${styles.accountNote}`}>
                {user.emailVerified
                  ? `Verified${emailVerifiedAt ? ` on ${new Date(emailVerifiedAt).toLocaleDateString()}` : ""}. Used for sign-in, password resets and alerts.`
                  : emailReady
                    ? <>We emailed you a 6-digit code. <Link href="/verify-email" className={ui.link}>Verify your email</Link> to get password resets and alerts.</>
                    : "We can't send verification emails yet. Nothing is blocked: you can use every feature now. Sign in with Google if you want an address Google has already verified."}
              </p>
            </li>
          </ul>
        </section>
        ) : (
          <section className={styles.section} aria-labelledby="signin-heading">
            <h2 id="signin-heading" className={styles.sectionTitle}>Workspace</h2>
            <p className={ui.hint}>You are managing <b>{ctx.owner.workspaceName || ctx.owner.name || ctx.owner.email}</b> as {ctx.role === "owner" ? "its owner" : "an admin"}. Your own sign-in, API keys and billing are in your own workspace.</p>
          </section>
        )}
        <section id="team" className={styles.section} aria-labelledby="team-heading">
          <div className={styles.sectionHeader}>
            <h2 id="team-heading" className={styles.sectionTitle}>Team</h2>
            <BtnA href="/app/settings/team" size="sm" variant="line">Manage team</BtnA>
          </div>
          <p className={ui.hint}>Invite teammates or clients, choose who publishes directly and who needs approval.</p>
        </section>
        <section className={styles.section} aria-labelledby="voice-heading">
          <h2 id="voice-heading" className={styles.sectionTitle}>Brand voice</h2>
          <p className={ui.hint}>
            Tell the AI how your posts should sound, e.g. &apos;Friendly and short, a bit funny, no slang, we are a yoga studio in Toronto&apos;. Used by Write with AI.
          </p>
          {isDbConfigured() ? (
            <form action={saveBrandVoice} className={styles.voiceForm}>
              <label htmlFor="brand-voice" className={ui.label}>Your brand voice</label>
              <textarea
                id="brand-voice"
                name="brand_voice"
                maxLength={500}
                rows={4}
                defaultValue={voice ?? ""}
                className={`${ui.input} ${styles.textarea}`}
                placeholder="Friendly, short sentences, 1-2 emojis…"
              />
              <div>
                <SubmitButton label="Save brand voice" size="sm" />
              </div>
            </form>
          ) : (
            <p className={ui.hint}>Brand voice can be saved once the database is set up on this server.</p>
          )}
          {voiceSaved && <p role="status" className={ui.notice}>Brand voice saved.</p>}
          {voiceFailed && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>We couldn&apos;t save your brand voice. Please try again.</p>}
        </section>
      </div>

      <div id="channels" className={local.group}>
        <section className={styles.section} aria-labelledby="accounts-heading">
          <div className={styles.sectionHeader}>
            <h2 id="accounts-heading" className={styles.sectionTitle}>Channels</h2>
            <BtnA href="#connect" size="sm" variant="line"><Plus width={16} height={16} aria-hidden="true" /> Connect a channel</BtnA>
          </div>
          <p className={ui.hint}>
            Instagram needs a professional account linked to a Facebook Page.{" "}
            <Link href="/help/getting-started" className={ui.link}>See the setup steps</Link>
          </p>
          {!connectReady && (
            <p role="status" className={`${ui.notice} ${ui.noticeWarn}`}>
              Connecting Instagram and Facebook isn’t switched on for this server yet. You can already write posts, save drafts and set up auto-DM rules; they start working once an account is connected.
            </p>
          )}
          {accounts.length === 0 && !connectReady ? null : accounts.length === 0 ? (
            <EmptyState
              icon={Settings}
              title="No connected accounts"
              text="Connect your Instagram professional account to schedule posts and auto-DM commenters."
              art="/illustrations/connect-account.webp"
              artWidth={1536}
              artHeight={1024}
            >
              <BtnA href="/api/instagram/connect">Connect Instagram</BtnA>
            </EmptyState>
          ) : (
            <ul className={styles.accountList}>
              {accounts.map((a, i) => {
                if (a.platform === "facebook") {
                  const fbOk = a.status !== "disconnected" && facebook.ready;
                  const fbCan = canConnect("facebook");
                  return (
                    <li key={`facebook-${a.id}`} className={styles.accountCard}>
                      <div className={styles.accountIdentity}>
                        <span className={styles.username}>{a.page_name ?? facebook.pageName ?? "Facebook Page"}</span>
                        <span className={`${ui.pill} ${styles.platform}`}>Facebook</span>
                      </div>
                      <div className={styles.accountActions}>
                        <span className={fbOk ? `${ui.pill} ${ui.pillMint}` : `${ui.pill} ${ui.pillPeach}`}>{fbOk ? "Connected" : fbCan ? "Reconnect needed" : "Not posting"}</span>
                        {!fbOk && fbCan && <BtnA href="/api/instagram/connect" size="sm" variant="line">Reconnect</BtnA>}
                        {a.status !== "disconnected" && (
                          <ConfirmAction action={disconnectAccountAction} accountId={a.id} label="Disconnect" pendingLabel="Disconnecting…" title={`Disconnect ${a.page_name ?? "your Facebook Page"}?`} text="Scheduled posts for this channel won't publish until you connect it again. Your post history stays." />
                        )}
                      </div>
                      {!fbOk && (
                        <p className={`${ui.hint} ${styles.accountNote}`}>
                          Facebook posting uses your Instagram connection through Facebook.{fbCan ? " Reconnect Instagram and allow posting to your Page so Facebook posts publish." : ""}
                        </p>
                      )}
                    </li>
                  );
                }
                const state = tokenState(a);
                const can = canConnect(a.platform);
                const pill = state === "expired" && !can ? { label: "Expired", className: `${ui.pill} ${ui.pillPeach}` } : TOKEN_PILL[state];
                return (
                  <li key={`${a.platform}-${a.username ?? i}`} className={styles.accountCard}>
                    <div className={styles.accountIdentity}>
                      {a.platform === "instagram" && a.status === "active" && a.access_token_enc ? (
                        <Suspense fallback={<span className={styles.username}>@{a.username ?? "unknown"}</span>}>
                          <AccountProfile account={a} fallbackUsername={a.username} />
                        </Suspense>
                      ) : (
                        <span className={styles.username}>{a.username ? `@${a.username}` : (a.page_name ?? `${platformLabel(a.platform)} account`)}</span>
                      )}
                      <span className={`${ui.pill} ${styles.platform}`}>{platformLabel(a.platform)}</span>
                    </div>
                    <div className={styles.accountActions}>
                      <span className={pill.className}>{pill.label}</span>
                      {(state === "expiring" || state === "expired") && can && (
                        <BtnA href={connectHref(a.platform)} size="sm" variant="line">Reconnect</BtnA>
                      )}
                      {a.status !== "disconnected" && (
                        <ConfirmAction action={disconnectAccountAction} accountId={a.id} label="Disconnect" pendingLabel="Disconnecting…" title={`Disconnect ${a.username ? `@${a.username}` : (a.page_name ?? `your ${platformLabel(a.platform)} account`)}?`} text="Scheduled posts for this channel won't publish until you connect it again. Your post history stays." />
                      )}
                    </div>
                    {state === "ok" && (a.page_name || (a.token_expires_at && !a.renews)) ? (
                      <p className={`${ui.hint} ${styles.accountNote}`}>
                        {[a.page_name ? `Via Facebook Page ${a.page_name}` : null, a.token_expires_at && !a.renews ? `Token valid until ${new Date(a.token_expires_at).toLocaleDateString()}` : null].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                    {state === "ok" && a.platform === "instagram" && webhookErrorText(a.meta) ? (
                      <p role="alert" className={`${ui.hint} ${styles.accountNote}`}>
                        {webhookErrorText(a.meta)}{" "}
                        {can ? <a href={connectHref(a.platform)}>Reconnect Instagram</a> : null}
                      </p>
                    ) : null}
                    {(state === "expiring" || state === "expired") && (
                      <p className={`${ui.hint} ${styles.accountNote}`}>
                        {a.status === "disconnected"
                          ? `Disconnected. Connect again to schedule posts${a.platform === "instagram" ? " and send auto-DMs" : " here"}.`
                          : !can
                            ? `${platformLabel(a.platform)} access expired. It can be reconnected once connecting is switched on.`
                            : a.platform !== "instagram"
                              ? `${platformLabel(a.platform)} access ${state === "expired" ? "expired or was removed" : "ends soon"}. Reconnect so scheduled posts keep publishing.`
                              : state === "expired"
                                ? "Instagram access expired or was removed. Reconnect so posts publish and auto-DMs keep sending."
                                : "Instagram needs you to reconnect so auto-DMs keep sending."}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className={styles.section} aria-labelledby="youtube-heading">
          <h2 id="youtube-heading" className={styles.sectionTitle}>YouTube</h2>
          <ul className={styles.accountList}>
            {youtubeChannel ? (
              <li className={styles.accountCard}>
                <div className={styles.accountIdentity}>
                  {youtubeChannel.avatar_url ? (
                    // YouTube CDN URLs expire, so a plain <img> (no Next image cache) is used on purpose.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={youtubeChannel.avatar_url} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-full border border-[var(--poskoo-line)] object-cover" />
                  ) : (
                    <span className={local.connectIcon} aria-hidden="true"><Youtube width={18} height={18} /></span>
                  )}
                  <span className={styles.username}>{youtubeChannel.title || "YouTube channel"}</span>
                  <span className={`${ui.pill} ${styles.platform}`}>YouTube</span>
                </div>
                <div className={styles.accountActions}>
                  {youtubeChannel.status === "active" ? (
                    <>
                      <span className={`${ui.pill} ${ui.pillMint}`}>Connected</span>
                      <ConfirmAction action={disconnectYouTubeAction} label="Disconnect" pendingLabel="Disconnecting…" title="Disconnect your YouTube channel?" text="Scheduled videos won't upload until you connect it again. Videos already on YouTube stay there." />
                    </>
                  ) : youtubeReady ? (
                    <>
                      <span className={`${ui.pill} ${ui.pillPeach}`}>Reconnect needed</span>
                      <BtnA href="/api/youtube/connect" size="sm" variant="line">Reconnect</BtnA>
                    </>
                  ) : (
                    <span className={`${ui.pill} ${ui.pillPeach}`}>Expired</span>
                  )}
                </div>
                <p className={`${ui.hint} ${styles.accountNote}`}>
                  {youtubeChannel.status === "active"
                    ? "Videos you schedule upload to this channel at the set time."
                    : youtubeReady
                      ? "This channel stopped working. Connect again so scheduled videos keep uploading."
                      : "This channel stopped working. It can be reconnected once YouTube connecting is switched on."}
                </p>
              </li>
            ) : (
              <li className={styles.accountCard}>
                <div className={styles.accountIdentity}>
                  <span className={local.connectIcon} aria-hidden="true"><Youtube width={18} height={18} /></span>
                  <span className={styles.username}>No channel connected</span>
                </div>
                <div className={styles.accountActions}>
                  {youtubeReady ? (
                    <BtnA href="/api/youtube/connect" size="sm" variant="line"><Youtube width={16} height={16} aria-hidden="true" /> Connect YouTube</BtnA>
                  ) : (
                    <span className={local.disabledBtn} aria-disabled="true">Connect YouTube</span>
                  )}
                </div>
                <p className={`${ui.hint} ${styles.accountNote}`}>
                  {youtubeReady
                    ? "Schedule video uploads. Poskoo asks for permission to upload videos and read your channel details; you can revoke access any time in your Google account settings."
                    : "YouTube connecting isn’t switched on for this server yet."}
                </p>
              </li>
            )}
          </ul>
        </section>
        <section id="ai-replies" className={styles.section} aria-labelledby="ai-reply-heading">
          <h2 id="ai-reply-heading" className={styles.sectionTitle}>AI DM replies{!aiConfigured ? <> <span className={`${ui.pill} ${ui.pillSoon}`}>Not switched on</span></> : null}</h2>
          {!aiConfigured && !aiKeyReady ? (
            <AiOffNote isAdmin={viewerIsAdmin}>Automatic AI replies to your DMs need AI first. Your saved instructions stay, and nothing is sent by AI until this is switched on.</AiOffNote>
          ) : !aiConfigured && viewerIsAdmin ? (
            <p role="status" className={`${ui.notice} ${ui.noticeSoon}`}>
              <strong>AI DM replies are on hold.</strong> AI is on (caption and DM ideas work), but automatic replies send messages without a human, so they have their own switch: set{" "}
              <code>AI_REPLIES_ENABLED=1</code> in the server environment and restart when you&apos;re ready. See <Link href={AI_SETTINGS_HREF}>Admin → Settings → AI</Link>.
            </p>
          ) : !aiConfigured ? (
            <p role="status" className={`${ui.notice} ${ui.noticeSoon}`}><strong>{FEATURE_COPY.ai_replies.title}.</strong> {FEATURE_COPY.ai_replies.body}</p>
          ) : null}
          {aiAccounts.length === 0 ? (
            <p className={ui.hint}>Connect an Instagram account first, then switch on AI replies.</p>
          ) : (
            <ul className={styles.accountList}>
              {aiAccounts.map((a) => (
                <li key={a.id} className={styles.accountCard}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12, width: "100%", minWidth: 0 }}>
                    <span className={styles.username}>@{a.username ?? "unknown"}</span>
                    <form action={saveAiReplySettings} className={styles.voiceForm}>
                      <input type="hidden" name="account_id" value={a.id} />
                      <label htmlFor={`ai-reply-${a.id}`} className={ui.checkRow}>
                        <input
                          id={`ai-reply-${a.id}`}
                          type="checkbox"
                          name="ai_reply_enabled"
                          value="on"
                          defaultChecked={a.ai_reply_enabled}
                          disabled={!aiConfigured}
                        />
                        Reply to new DMs with AI
                      </label>
                      <label htmlFor={`ai-instructions-${a.id}`} className={ui.label}>What should the AI know? (services, hours, tone)</label>
                      <textarea
                        id={`ai-instructions-${a.id}`}
                        name="ai_reply_instructions"
                        maxLength={1500}
                        rows={4}
                        defaultValue={a.ai_reply_instructions ?? ""}
                        className={`${ui.input} ${styles.textarea}`}
                        placeholder="We are a yoga studio in Toronto, open 9-6, friendly and short…"
                      />
                      <label htmlFor={`ai-booking-${a.id}`} className={ui.label}>Booking link (optional)</label>
                      <input
                        id={`ai-booking-${a.id}`}
                        name="ai_booking_link"
                        type="url"
                        defaultValue={a.ai_booking_link ?? ""}
                        className={ui.input}
                        placeholder="https://cal.com/you"
                      />
                      <p className={ui.hint}>AI answers people who message you, asks for their name and email, and shares your booking link. It never replies more than 5 times a day to one person and only within Instagram&apos;s 24-hour window. If you reply to someone yourself from the Inbox, the AI stays quiet with that person for 12 hours.</p>
                      <div>
                        <SubmitButton label="Save AI reply settings" size="sm" />
                      </div>
                    </form>
                    <AiReplyPreview instructions={a.ai_reply_instructions} bookingLink={a.ai_booking_link} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {aiReplySaved && <p role="status" className={ui.notice}>AI reply settings saved.</p>}
          {aiReplyFailed && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>We couldn&apos;t save your AI reply settings. Please try again.</p>}
        </section>
      </div>

      <div id="schedule" className={local.group}>
        <section className={styles.section} aria-labelledby="channels-heading">
          <h2 id="channels-heading" className={styles.sectionTitle}>Posting schedule</h2>
          <p className={ui.hint}>
            Pick the days and times each channel should publish. The composer&apos;s “Add to queue” and “Next available” use these slots.
          </p>
          {isDbConfigured() ? (
            <>
              <ScheduleSeeder needed={seedSchedule} />
              <ChannelSchedules channels={channelSchedules} />
            </>
          ) : (
            <p className={ui.hint}>Channel schedules can be saved once the database is set up on this server.</p>
          )}
          {scheduleSaved && <p role="status" className={ui.notice}>Posting schedule saved.</p>}
          {scheduleFailed && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>We couldn&apos;t save your posting schedule. Please try again.</p>}
        </section>
      </div>

      <div id="preferences" className={local.group}>
        <section className={styles.section} aria-labelledby="prefs-heading">
          <h2 id="prefs-heading" className={styles.sectionTitle}>Preferences</h2>
          <p className={ui.hint}>How the calendar shows your week. Posting times above keep their own time zones.</p>
          <form action={saveCalendarPrefsAction} className={local.schedCard}>
            <label className={local.schedField}>
              <span className={local.schedLabel}>Calendar time zone</span>
              <select name="timezone" defaultValue={prefs.timezone ?? ""} className={local.select}>
                <option value="">Use my browser&apos;s time zone</option>
                {prefZones.map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>)}
              </select>
            </label>
            <fieldset className={local.schedField}>
              <legend className={local.schedLabel}>Week starts on</legend>
              <div className={local.dayChips}>
                {([[0, "Sunday"], [1, "Monday"]] as const).map(([value, label]) => (
                  <label key={value} className={local.dayChip}>
                    <input type="radio" name="weekStart" value={value} defaultChecked={prefs.weekStart === value} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className={local.schedField}>
              <SubmitButton label="Save preferences" size="sm" />
            </div>
          </form>
          {prefsSaved && <p role="status" className={ui.notice}>Preferences saved.</p>}
          {prefsFailed && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>We couldn&apos;t save your preferences. Pick a time zone from the list and try again.</p>}
        </section>
      </div>

      {/* Workspace composer presets (migration 058), managed by owners and admins like the rest of this page. */}
      <div id="signatures" className={local.group}>
        <SignaturesSection ownerId={user.id} />
      </div>
      <div id="sets" className={local.group}>
        <SetsSection ownerId={user.id} />
      </div>
      <div id="links" className={local.group}>
        <LinkShorteningSection ownerId={user.id} />
      </div>

      {ctx.role === "owner" && <div id="payments" className={local.group}>
        <PaymentsSettings userId={user.id} status={typeof paymentsParam === "string" ? paymentsParam : undefined} />
      </div>}

      {own && <div id="plan" className={local.group}>
        <section className={styles.section} aria-labelledby="plan-heading">
          <div className={styles.sectionHeader}>
            <h2 id="plan-heading" className={styles.sectionTitle}>Plan &amp; billing</h2>
            <BtnA href="/app/settings/billing" size="sm" variant="line">{plan === "Free" ? "Upgrade" : "Manage plan"}</BtnA>
          </div>
          <p className={ui.hint}>You are on the {plan} plan.</p>
        </section>
        <section className={styles.section} aria-labelledby="media-heading">
          <h2 id="media-heading" className={styles.sectionTitle}>Media storage</h2>
          <p className={ui.hint}>
            {libraryStorageLabel(mediaPending, plan)}. <Link href="/app/media">Open Media library</Link>
          </p>
          <p className={ui.hint}>
            Every upload is saved to your media library and stays there after its post is published, so you can reuse it.
            Delete files you no longer need in Media library to free up space. Per file: images up to {formatBytes(PLAN_MEDIA_LIMITS[plan].imageBytes)},
            videos up to {formatBytes(PLAN_MEDIA_LIMITS[plan].videoBytes)} on the {plan} plan (each network may allow less).
          </p>
        </section>
      </div>}

      {own && <div id="api-keys" className={local.group}>
        <section className={styles.section} aria-labelledby="api-keys-heading">
          <div className={styles.sectionHeader}>
            <h2 id="api-keys-heading" className={styles.sectionTitle}>API keys</h2>
            <BtnA href="/developers" size="sm" variant="line">Developer guide</BtnA>
          </div>
          <p className={ui.hint}>
            Connect Claude, ChatGPT or another AI assistant to Poskoo through the MCP server at{" "}
            <code style={code}>{BRAND.url}/api/mcp</code>.
            Create a key, copy it once, and share it with your assistant.
            By default a key can only create <strong>drafts</strong> (and paused Auto-DMs) that you approve in Poskoo;
            tick &ldquo;Allow publishing&rdquo; to let the assistant schedule posts and switch Auto-DMs on itself.
          </p>
          {apiKey === "created" && newKey && (
            <p role="status" className={ui.notice}>
              Your new API key — copy it now, it is shown only once:{" "}
              <code style={{ ...code, background: "rgba(0,0,0,0.06)", borderRadius: 6, padding: "2px 6px", overflowWrap: "anywhere" }}>{newKey}</code>
            </p>
          )}
          {apiKey === "revoked" && <p role="status" className={ui.notice}>API key revoked. It stops working right away.</p>}
          {apiKey === "error" && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>We couldn&apos;t save your API key. Please try again.</p>}
          {isDbConfigured() ? (
            <form action={createApiKeyAction} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <input name="key_name" maxLength={60} defaultValue="" className={ui.input} placeholder="Name this key, e.g. Claude" aria-label="API key name" style={{ maxWidth: 280 }} />
              <label className={ui.checkRow} style={{ margin: 0 }}>
                <input type="checkbox" name="can_publish" /> Allow publishing
              </label>
              <SubmitButton label="Create API key" pendingLabel="Creating…" size="sm" />
            </form>
          ) : (
            <p className={ui.hint}>API keys are available once the database is set up on this server.</p>
          )}
          {apiKeys.length > 0 && (
            <ul className={styles.accountList}>
              {apiKeys.map((k) => (
                <li key={k.id} className={styles.accountCard}>
                  <div className={styles.accountIdentity}>
                    <span className={styles.username}>{k.name}</span>
                    <code style={code}>{k.key_prefix}…</code>
                    <span className={k.revoked_at ? `${ui.pill} ${ui.pillPeach}` : `${ui.pill} ${ui.pillMint}`}>{k.revoked_at ? "Revoked" : "Active"}</span>
                    {!k.revoked_at && <span className={ui.pill}>{k.can_publish === false ? "Drafts only" : "Can publish"}</span>}
                  </div>
                  <div className={styles.accountActions}>
                    <span className={ui.hint}>Created {new Date(k.created_at).toLocaleDateString()}</span>
                    {k.last_used_at && <span className={ui.hint}>Last used {new Date(k.last_used_at).toLocaleDateString()}</span>}
                    {!k.revoked_at && (
                      <form action={revokeApiKeyAction}>
                        <input type="hidden" name="key_id" value={k.id} />
                        <SubmitButton label="Revoke" pendingLabel="Revoking…" variant="ghost" size="sm" />
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>}

      {/* Workspace data (owner's RSS / Atom feeds), managed by owners and admins. */}
      <div id="autopost" className={local.group}>
        <AutoPostSection ownerId={user.id} plan={plan} viewerIsAdmin={viewerIsAdmin} searchParams={searchParams} />
      </div>

      {/* Workspace data (owner's endpoints), managed by owners and admins like the rest of this page. */}
      <div id="webhooks" className={local.group}>
        <WebhooksSection
          ownerId={user.id}
          plan={plan}
          status={typeof webhookParam === "string" ? webhookParam : null}
          msg={typeof msgParam === "string" ? msgParam.slice(0, 300) : null}
          httpStatus={typeof statusParam === "string" && /^\d{3}$/.test(statusParam) ? statusParam : null}
        />
      </div>

      {own && <div id="danger" className={local.group}>
        <section className={styles.section} aria-labelledby="danger-heading">
          <h2 id="danger-heading" className={styles.sectionTitle}>Danger zone</h2>
          {isDbConfigured() ? (
            <DeleteAccountForm action={deleteMyAccountAction} />
          ) : (
            <p className={ui.hint}>
              You can delete your account yourself once the database is set up on this server. Until then, email {BRAND.supportEmail} from your account email.
            </p>
          )}
          {account === "confirm_needed" && (
            <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>Type DELETE in capitals to confirm.</p>
          )}
          {account === "delete_error" && (
            <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>We couldn&apos;t delete your account. Please try again or email support.</p>
          )}
          {account === "subscription_error" && (
            <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>
              We couldn&apos;t cancel your paid plan, so your account was not deleted. Cancel it in <Link href="/app/settings/billing">Plan &amp; billing</Link> first, then try again.
            </p>
          )}
          {account === "reviewer_locked" && (
            <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>The demo review account can&apos;t be deleted.</p>
          )}
        </section>
      </div>}
    </div>
  );
}
