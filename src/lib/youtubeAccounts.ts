// Server only: stores the YouTube channel a user connected (encrypted refresh token) and reads it back
// for the scheduler and the publisher. Mirrors the social_accounts pattern from metaAccounts.ts.
import { decryptToken, encryptToken } from "@/lib/crypto";
import { query } from "@/lib/db";
import { fetchYouTubeChannel, refreshYouTubeToken, YouTubeAuthError, type YouTubeChannel } from "@/lib/youtubeAuth";

export type YouTubeChannelRow = {
  id: string;
  channelId: string;
  title: string;
  avatarUrl: string | null;
  refreshToken: string;
};

/** Saves (or re-connects) the user's YouTube channel with its encrypted refresh token. */
export async function saveYouTubeChannel(userId: string, channel: YouTubeChannel, refreshToken: string): Promise<void> {
  await query(
    `insert into socialapp.youtube_channels (user_id, channel_id, title, avatar_url, refresh_token_enc, status)
     values ($1, $2, $3, $4, $5, 'active')
     on conflict (user_id, channel_id) do update set
       title = excluded.title,
       avatar_url = excluded.avatar_url,
       refresh_token_enc = excluded.refresh_token_enc,
       status = 'active',
       refreshed_at = now(),
       updated_at = now()`,
    [userId, channel.channelId, channel.title, channel.avatarUrl, encryptToken(refreshToken)],
  );
}

/** The user's active YouTube channel (decrypted refresh token), or null when none is connected. */
export async function getYouTubeChannel(userId: string): Promise<YouTubeChannelRow | null> {
  const rows = await query<{
    id: string;
    channel_id: string;
    title: string;
    avatar_url: string | null;
    refresh_token_enc: string;
  }>(
    "select id, channel_id, title, avatar_url, refresh_token_enc from socialapp.youtube_channels where user_id=$1 and status='active' order by updated_at desc limit 1",
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  let refreshToken: string;
  try {
    refreshToken = decryptToken(row.refresh_token_enc);
  } catch {
    return null;
  }
  return { id: row.id, channelId: row.channel_id, title: row.title, avatarUrl: row.avatar_url, refreshToken };
}

/** Marks the user's YouTube channel disconnected and deletes the stored refresh token, channel title and
 * avatar (YouTube API Services Developer Policies III.E.4; the channel id stays so post history keeps its link).
 * Saved video statistics go too. */
export async function disconnectYouTubeChannel(userId: string): Promise<void> {
  await query(
    "update socialapp.youtube_channels set status='disconnected', refresh_token_enc='', title='', avatar_url=null, updated_at=now() where user_id=$1 and status='active'",
    [userId],
  );
  await purgeYouTubeStats();
}

/** Days a video's statistics may be kept: they are only refreshed for this long after publishing. */
export const YOUTUBE_STATS_DAYS = 30;

/** Deletes saved statistics of videos published over YOUTUBE_STATS_DAYS ago and of channels no longer connected. */
export async function purgeYouTubeStats(): Promise<void> {
  await query(
    `update socialapp.post_targets t set insights=null
     where t.platform='youtube' and t.insights is not null
       and (t.published_at is null or t.published_at < now() - make_interval(days => $1)
            or not exists (select 1 from socialapp.youtube_channels y where y.id = t.youtube_channel_id and y.status='active'))`,
    [YOUTUBE_STATS_DAYS],
  );
}

export type YouTubeRefreshDeps = {
  refreshToken?: (refreshToken: string) => Promise<string>;
  fetchChannel?: (accessToken: string) => Promise<YouTubeChannel>;
};

export type YouTubeRefreshResult = { refreshed: number; revoked: number; failed: number; wiped: number };

/** Re-fetch channel data this often (policy maximum is 30 days). */
export const YOUTUBE_REFRESH_DAYS = 7;

/**
 * Daily (refresh-tokens job):
 * - wipes title / avatar of channels disconnected elsewhere (e.g. the publisher on a dead token);
 * - re-fetches title and avatar of active channels not refreshed for YOUTUBE_REFRESH_DAYS, so stored channel
 *   data is never older than 30 days;
 * - a revoked grant (invalid_grant) disconnects the channel and deletes its data the same day, well inside the
 *   7 days the policy allows after revocation;
 * - deletes video statistics that are too old or belong to a disconnected channel.
 */
export async function refreshYouTubeChannels(limit = 200, deps: YouTubeRefreshDeps = {}): Promise<YouTubeRefreshResult> {
  const refresh = deps.refreshToken ?? refreshYouTubeToken;
  const fetchChannel = deps.fetchChannel ?? fetchYouTubeChannel;
  const wipedRows = await query<{ id: string }>(
    "update socialapp.youtube_channels set title='', avatar_url=null, refresh_token_enc='' where status='disconnected' and (title <> '' or avatar_url is not null or refresh_token_enc <> '') returning id",
  );
  const result: YouTubeRefreshResult = { refreshed: 0, revoked: 0, failed: 0, wiped: wipedRows.length };
  const rows = await query<{ id: string; channel_id: string; refresh_token_enc: string }>(
    `select id, channel_id, refresh_token_enc from socialapp.youtube_channels
     where status='active' and refreshed_at < now() - make_interval(days => $1) order by refreshed_at limit $2`,
    [YOUTUBE_REFRESH_DAYS, limit],
  );
  for (const row of rows) {
    let dead = false;
    try {
      let stored: string;
      try {
        stored = decryptToken(row.refresh_token_enc);
      } catch {
        dead = true; // unreadable token: the channel can only be reconnected
        throw new Error("token unreadable");
      }
      const access = await refresh(stored);
      const channel = await fetchChannel(access);
      if (channel.channelId !== row.channel_id) throw new YouTubeAuthError("channel_not_found");
      await query(
        "update socialapp.youtube_channels set title=$2, avatar_url=$3, refreshed_at=now() where id=$1 and status='active'",
        [row.id, channel.title, channel.avatarUrl],
      );
      result.refreshed += 1;
    } catch (err) {
      if (dead || (err instanceof YouTubeAuthError && err.tokenDead)) {
        await query(
          "update socialapp.youtube_channels set status='disconnected', refresh_token_enc='', title='', avatar_url=null, updated_at=now() where id=$1",
          [row.id],
        );
        result.revoked += 1;
      } else {
        result.failed += 1;
        // Could not refresh (network, quota): after 30 days without a refresh, drop the cached title and avatar.
        await query(
          "update socialapp.youtube_channels set title='', avatar_url=null where id=$1 and refreshed_at < now() - interval '30 days'",
          [row.id],
        );
      }
    }
  }
  await purgeYouTubeStats(); // last, so channels revoked in this run are covered
  return result;
}
