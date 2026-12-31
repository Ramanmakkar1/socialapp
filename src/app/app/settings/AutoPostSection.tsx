import Link from "next/link";
import { Image as ImageIcon, Rss, Sparkles } from "lucide-react";
import SubmitButton from "@/components/ui/SubmitButton";
import ui from "@/components/ui/ui.module.css";
import { FEED_ACTION_LABEL, MAX_NEW_ITEMS_PER_CHECK } from "@/lib/autoPost";
import { listAutoPostFeeds, loadFeedChannelOptions, type AutoPostFeed } from "@/lib/autoPostFeeds";
import { isDbConfigured } from "@/lib/db";
import { isFeatureReadyNow } from "@/lib/featureReadinessNow";
import { PLAN_LIMITS, type PlanName } from "@/lib/planLimits";
import { PLATFORMS, type PlatformId } from "@/lib/platforms";
import styles from "../app-page.module.css";
import AutoPostForm, { ConfirmForm, EMPTY_FEED, type FeedFormValues } from "./AutoPostForm";
import { deleteFeedAction, runFeedAction, toggleFeedAction } from "./autoPostActions";
import css from "./autopost.module.css";

const BANNERS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  created: { tone: "ok", text: "Feed added. Poskoo checks it within a minute, then once an hour." },
  saved: { tone: "ok", text: "Changes saved." },
  enabled: { tone: "ok", text: "Feed switched on. It is checked within a minute." },
  disabled: { tone: "ok", text: "Feed switched off. Nothing is posted from it until you switch it back on." },
  deleted: { tone: "ok", text: "Feed deleted. Posts it already created stay in your calendar." },
  error: { tone: "warn", text: "We couldn't save that. Please try again." },
};

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string | null {
  const v = params[key];
  return typeof v === "string" ? v : null;
}

function when(date: Date | null): string {
  if (!date) return "Not yet";
  return `${new Date(date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`;
}

function platformLabel(id: string): string {
  return Object.hasOwn(PLATFORMS, id) ? PLATFORMS[id as PlatformId].label : id;
}

function ranText(created: number, drafts: number): string {
  const parts: string[] = [];
  if (created > 0) parts.push(`${created} post${created === 1 ? "" : "s"} scheduled`);
  if (drafts > 0) parts.push(`${drafts} draft${drafts === 1 ? "" : "s"} saved`);
  return parts.length > 0 ? `Feed checked: ${parts.join(" and ")}.` : "Feed checked: nothing new right now.";
}

function formValues(feed: AutoPostFeed): FeedFormValues {
  return {
    title: feed.title,
    url: feed.url,
    platforms: feed.platforms ?? [],
    accounts: feed.accounts ?? {},
    template: feed.template,
    useAi: feed.use_ai,
    attachImage: feed.attach_image,
    startWithLatest: feed.start_with_latest,
    action: feed.action,
  };
}

export default async function AutoPostSection({
  ownerId,
  plan,
  viewerIsAdmin,
  searchParams,
}: {
  ownerId: string;
  plan: PlanName;
  viewerIsAdmin: boolean;
  /** The page's search params: ?autopost=<code> (+ msg, created, drafts) carries the result of a row button. */
  searchParams: Promise<Params>;
}) {
  const [params, feeds, channels, aiReady] = await Promise.all([
    searchParams,
    listAutoPostFeeds(ownerId),
    loadFeedChannelOptions(ownerId),
    isFeatureReadyNow("ai").catch(() => false),
  ]);
  const status = one(params, "autopost");
  const msg = one(params, "msg")?.slice(0, 300) ?? null;
  const count = (key: string) => {
    const n = Number(one(params, key));
    return Number.isInteger(n) && n >= 0 && n <= 99 ? n : 0;
  };
  const banner = status && Object.hasOwn(BANNERS, status) ? BANNERS[status] : null;
  const limit = PLAN_LIMITS[plan].autoPostFeeds;
  const atLimit = feeds.length >= limit;
  const ai = { ready: aiReady, isAdmin: viewerIsAdmin };

  return (
    <section className={styles.section} aria-labelledby="autopost-heading">
      <div className={styles.sectionHeader}>
        <h2 id="autopost-heading" className={styles.sectionTitle}>Auto post</h2>
        <span className={css.count}>{Number.isFinite(limit) ? `${feeds.length} of ${limit} feed${limit === 1 ? "" : "s"}` : `${feeds.length} feed${feeds.length === 1 ? "" : "s"}`}</span>
      </div>
      <p className={ui.hint}>
        Turn new articles from a blog, podcast or news site into posts. Give Poskoo the RSS or Atom feed and it checks
        once an hour, then drafts, queues or posts each new item (up to {MAX_NEW_ITEMS_PER_CHECK} per check).
      </p>

      {banner && <p role={banner.tone === "warn" ? "alert" : "status"} className={`${ui.notice} ${banner.tone === "warn" ? ui.noticeWarn : ""}`}>{banner.text}</p>}
      {status === "ran" && (
        <p role="status" className={ui.notice}>
          {ranText(count("created"), count("drafts"))}
          {msg ? ` ${msg}` : ""} {count("created") + count("drafts") > 0 && <Link href="/app/publish" className={ui.link}>Open the calendar</Link>}
        </p>
      )}
      {status === "run_failed" && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>The feed wasn&apos;t checked: {msg ?? "unknown error"}</p>}

      {feeds.length === 0 && (
        <div className={css.empty}>
          <span className={css.emptyIcon} aria-hidden><Rss size={20} /></span>
          <div>
            <p className={css.emptyTitle}>No feeds yet</p>
            <p className={css.emptyText}>
              Add your blog&apos;s feed and every new article becomes a post, with its title, link and image. Most sites
              have one at <code>/feed</code>, <code>/rss</code> or <code>/atom.xml</code>.
            </p>
          </div>
        </div>
      )}

      {feeds.length > 0 && (
        <ul className={css.list}>
          {feeds.map((feed) => (
            <li key={feed.id} className={`${css.feed} ${feed.enabled ? "" : css.feedOff}`}>
              <div className={css.feedTop}>
                <span className={css.feedIcon} aria-hidden><Rss size={18} /></span>
                <div className={css.feedName}>
                  <h3 className={css.feedTitle}>{feed.title}</h3>
                  <span className={css.feedUrl} title={feed.url}>{feed.url}</span>
                </div>
                <span className={feed.enabled ? `${ui.pill} ${ui.pillMint}` : `${ui.pill} ${ui.pillPeach}`}>{feed.enabled ? "On" : "Off"}</span>
              </div>

              <ul className={css.chips} aria-label="Feed settings">
                <li className={css.chip}>{FEED_ACTION_LABEL[feed.action] ?? feed.action}</li>
                {(feed.platforms ?? []).map((p) => (
                  <li key={p} className={css.chip}>{platformLabel(p)}</li>
                ))}
                {feed.use_ai && <li className={css.chip}><Sparkles size={13} aria-hidden /> Written with AI</li>}
                {feed.attach_image && <li className={css.chip}><ImageIcon size={13} aria-hidden /> Article image</li>}
              </ul>

              <dl className={css.facts}>
                <div className={css.fact}>
                  <dt>Last checked</dt>
                  <dd>{when(feed.last_checked_at)}</dd>
                </div>
                <div className={css.fact}>
                  <dt>Last item posted</dt>
                  <dd>
                    {feed.last_item_title ? (
                      <>
                        {feed.last_item_url ? <a href={feed.last_item_url} target="_blank" rel="noopener noreferrer nofollow">{feed.last_item_title}</a> : feed.last_item_title}
                        {feed.last_item_at ? ` (${when(feed.last_item_at)})` : ""}
                      </>
                    ) : (
                      "Nothing yet"
                    )}
                  </dd>
                </div>
              </dl>

              {feed.disabled_reason && <p role="status" className={`${ui.notice} ${ui.noticeWarn} ${css.note}`}>{feed.disabled_reason}</p>}
              {feed.last_error && <p className={`${ui.notice} ${ui.noticeWarn} ${css.note}`}><b>Last check:</b> {feed.last_error}</p>}
              {feed.use_ai && !aiReady && <p className={`${ui.hint} ${css.note}`}>AI isn&apos;t switched on yet, so this feed uses its template for now.</p>}

              <div className={css.feedActions}>
                <form action={runFeedAction}>
                  <input type="hidden" name="feed_id" value={feed.id} />
                  <SubmitButton label="Run now" pendingLabel="Checking…" variant="line" size="sm" />
                </form>
                <form action={toggleFeedAction}>
                  <input type="hidden" name="feed_id" value={feed.id} />
                  <input type="hidden" name="enable" value={feed.enabled ? "0" : "1"} />
                  <SubmitButton label={feed.enabled ? "Switch off" : "Switch on"} pendingLabel="Saving…" variant="ghost" size="sm" />
                </form>
                <ConfirmForm action={deleteFeedAction} message={`Delete the feed “${feed.title}”? Posts it already created stay.`}>
                  <input type="hidden" name="feed_id" value={feed.id} />
                  <SubmitButton label="Delete" pendingLabel="Deleting…" variant="ghost" size="sm" />
                </ConfirmForm>
              </div>

              <details className={css.disclosure}>
                <summary>Edit feed</summary>
                <AutoPostForm feedId={feed.id} initial={formValues(feed)} channels={channels} ai={ai} />
              </details>
            </li>
          ))}
        </ul>
      )}

      {!isDbConfigured() ? (
        <p className={ui.hint}>Auto post is available once the database is set up on this server.</p>
      ) : channels.length === 0 ? (
        <p className={`${ui.notice} ${ui.noticeSoon}`}>
          Connect a channel first, then add a feed. <a href="#channels" className={ui.link}>Go to Channels</a>
        </p>
      ) : atLimit ? (
        <p className={ui.hint}>
          You are using {limit === 1 ? "the 1 Auto post feed" : `all ${limit} Auto post feeds`} on the {plan} plan. Delete one to add another{plan === "Agency" ? "" : ", or upgrade in Plan & billing"}.
        </p>
      ) : (
        <details className={`${css.disclosure} ${css.addBox}`} open={feeds.length === 0 || status === "add"}>
          <summary>Add a feed</summary>
          <AutoPostForm initial={EMPTY_FEED} channels={channels} ai={ai} />
        </details>
      )}
    </section>
  );
}
