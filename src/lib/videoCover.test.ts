import assert from "node:assert/strict";
import { test } from "node:test";
import { mediaItems } from "@/lib/networks/common";
import { parseTikTokOptions } from "@/lib/networks/options";
import { buildTikTokPostInfo, type TikTokCreatorInfo } from "@/lib/networks/tiktok";
import { publishToInstagram } from "./publisher.ts";
import { coverMsOf, coversOf } from "./videoCover.ts";

const VIDEO = { type: "video", url: "https://cdn/v.mp4", coverMs: 2500 };

test("cover times: whole milliseconds above zero; everything else means the first frame", () => {
  assert.equal(coverMsOf(2500.4), 2500);
  for (const bad of [0, -5, NaN, Infinity, "2500", null, undefined, 1e12]) assert.equal(coverMsOf(bad), undefined);
  assert.deepEqual(coversOf([VIDEO, { type: "video", url: "https://cdn/w.mp4" }]), { "https://cdn/v.mp4": 2500 });
  assert.deepEqual(coversOf(null), {});
});

test("the cover travels with a video and never with an image", () => {
  assert.equal(mediaItems([VIDEO])[0].coverMs, 2500);
  assert.equal("coverMs" in mediaItems([{ ...VIDEO, type: "image" }])[0], false);
});

test("TikTok gets video_cover_timestamp_ms only when a frame was picked", () => {
  const info = { commentDisabled: false, duetDisabled: false, stitchDisabled: false } as TikTokCreatorInfo;
  const opts = parseTikTokOptions({ privacyLevel: "SELF_ONLY" });
  assert.equal(buildTikTokPostInfo(opts, info, "hi", "video", 2500).video_cover_timestamp_ms, 2500);
  assert.equal("video_cover_timestamp_ms" in buildTikTokPostInfo(opts, info, "hi", "video"), false);
});

test("Instagram Reels get thumb_offset only when a frame was picked", async () => {
  const bodies: string[] = [];
  const fetchImpl = (async (url: unknown, init?: RequestInit) => {
    bodies.push(`${String(url)} ${String(init?.body ?? "")}`);
    return Response.json({ id: "1", status_code: "FINISHED" });
  }) as typeof fetch;
  const post = (media: unknown) => publishToInstagram("https://graph.instagram.com/v1", "ig", "tok", [media], "hi", "feed", fetchImpl, async () => undefined);
  assert.equal((await post(VIDEO)).ok, true);
  assert.match(bodies[0], /thumb_offset/);
  assert.match(bodies[0], /2500/);
  bodies.length = 0;
  await post({ type: "video", url: "https://cdn/v.mp4" });
  assert.doesNotMatch(bodies.join("\n"), /thumb_offset/);
});
