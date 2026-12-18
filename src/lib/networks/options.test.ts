// Platform-policy rules in the shared network options: TikTok over-long videos are refused (not only
// warned), and API / MCP TikTok targets are forced to the inbox upload mode.
import assert from "node:assert/strict";
import { test } from "node:test";
import { API_TIKTOK_OPTIONS, forceTikTokInbox, parseTikTokOptions, tiktokOptionsError, tiktokVideoTooLong } from "./options.ts";

const video = [{ type: "video" as const, url: "https://ex.com/a.mp4" }];
const direct = { mode: "direct", privacyLevel: "SELF_ONLY" };

test("TikTok: a video longer than the creator's limit is refused, in direct and inbox mode", () => {
  const long = parseTikTokOptions({ ...direct, videoDurationSec: 650, maxVideoDurationSec: 600 });
  assert.equal(tiktokVideoTooLong(long), true);
  assert.match(tiktokOptionsError(long, video) ?? "", /650 seconds.*600 seconds/);
  const inbox = parseTikTokOptions({ mode: "inbox", videoDurationSec: 650, maxVideoDurationSec: 600 });
  assert.match(tiktokOptionsError(inbox, video) ?? "", /600 seconds/);
});

test("TikTok: within the limit, or with an unknown length or limit, the duration does not block", () => {
  assert.equal(tiktokOptionsError(parseTikTokOptions({ ...direct, videoDurationSec: 30, maxVideoDurationSec: 600 }), video), null);
  assert.equal(tiktokOptionsError(parseTikTokOptions({ ...direct, videoDurationSec: 900 }), video), null);
  assert.equal(tiktokOptionsError(parseTikTokOptions({ ...direct, maxVideoDurationSec: 60 }), video), null);
  const junk = parseTikTokOptions({ ...direct, videoDurationSec: "900", maxVideoDurationSec: -1 });
  assert.equal(junk.videoDurationSec, undefined);
  assert.equal(junk.maxVideoDurationSec, undefined);
});

test("TikTok: API / MCP options are replaced by the inbox mode when TikTok is a target", () => {
  const forced = forceTikTokInbox(["tiktok", "x"], { tiktok: { mode: "direct", privacyLevel: "PUBLIC_TO_EVERYONE" }, x: { a: 1 } });
  assert.deepEqual(forced, { tiktok: { mode: "inbox" }, x: { a: 1 } });
  assert.deepEqual(forceTikTokInbox(["tiktok"], undefined), { tiktok: API_TIKTOK_OPTIONS });
  const untouched = { x: { a: 1 } };
  assert.equal(forceTikTokInbox(["x"], untouched), untouched);
  assert.equal(parseTikTokOptions(forced?.tiktok).mode, "inbox");
});
