// YouTube channel data: deleted on disconnect, refreshed within 30 days, deleted after revocation (B12).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { encryptToken } from "./crypto.ts";
import { disconnectYouTubeChannel, refreshYouTubeChannels } from "./youtubeAccounts.ts";
import { YouTubeAuthError } from "./youtubeAuth.ts";

test("disconnect deletes the refresh token, title and avatar", async () => {
  const { pool, calls } = createFakePool([
    { match: /update socialapp\.youtube_channels/, reply: () => [] },
    { match: /update socialapp\.post_targets t set insights=null/, reply: () => [] },
  ]);
  const restore = installFakePool(pool);
  try {
    await disconnectYouTubeChannel("u1");
    assert.match(calls[0].sql, /refresh_token_enc='', title='', avatar_url=null/);
    // Saved statistics go too: too old, or the channel is no longer connected.
    assert.match(calls[1].sql, /set insights=null[\s\S]*platform='youtube'[\s\S]*not exists[\s\S]*status='active'/);
    assert.deepEqual(calls[1].params, [30]);
  } finally {
    restore();
  }
});

test("daily refresh: updates live channels, disconnects revoked ones, wipes disconnected leftovers", async () => {
  const { pool, calls } = createFakePool([
    { match: /set title='', avatar_url=null, refresh_token_enc='' where status='disconnected'/, reply: () => [{ id: "old" }] },
    {
      match: /select id, channel_id, refresh_token_enc from socialapp\.youtube_channels/,
      reply: () => [
        { id: "ok", channel_id: "UC1", refresh_token_enc: encryptToken("rt-ok") },
        { id: "revoked", channel_id: "UC2", refresh_token_enc: encryptToken("rt-dead") },
        { id: "flaky", channel_id: "UC3", refresh_token_enc: encryptToken("rt-flaky") },
      ],
    },
    { match: /update socialapp\.youtube_channels/, reply: () => [] },
    { match: /update socialapp\.post_targets t set insights=null/, reply: () => [] },
  ]);
  const restore = installFakePool(pool);
  try {
    const r = await refreshYouTubeChannels(200, {
      refreshToken: async (t) => {
        if (t === "rt-dead") throw new YouTubeAuthError("exchange_failed", true);
        if (t === "rt-flaky") throw new YouTubeAuthError("exchange_failed", false);
        return "access";
      },
      fetchChannel: async () => ({ channelId: "UC1", title: "New title", avatarUrl: "https://img/a.jpg" }),
    });
    assert.deepEqual(r, { refreshed: 1, revoked: 1, failed: 1, wiped: 1 });
    const updates = calls.filter((c) => c.sql.startsWith("update")).slice(1);
    assert.deepEqual(updates[0].params, ["ok", "New title", "https://img/a.jpg"]);
    assert.match(updates[1].sql, /status='disconnected', refresh_token_enc='', title='', avatar_url=null/);
    assert.equal(updates[1].params[0], "revoked");
    assert.match(updates[2].sql, /refreshed_at < now\(\) - interval '30 days'/);
  } finally {
    restore();
  }
});
