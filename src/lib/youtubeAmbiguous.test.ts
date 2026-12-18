import assert from "node:assert/strict";
import { test } from "node:test";
import { publishToYouTube, YT_UPLOAD_UNCONFIRMED } from "./publisher.ts";

const VIDEO = "https://cdn.example.com/clip.mp4";
const meta = { title: "T", description: "", tags: [], privacy: "public" as const, shorts: false, madeForKids: false };

/** uploads = answers to the video PUT (per session); states = answers to the "what do you have?" PUT. */
function youtube(uploads: (number | "drop")[], states: ({ status: number; id?: string } | "drop")[]) {
  const log: string[] = [];
  let sessions = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === VIDEO) return new Response(new Uint8Array([1, 2, 3]));
    if (url.includes("uploadType=resumable")) {
      sessions += 1;
      return new Response("", { status: 200, headers: { location: `https://upload.example.com/s${sessions}` } });
    }
    const headers = new Headers(init?.headers);
    if (headers.get("content-range") === "bytes */3") {
      log.push(`state ${url.slice(-2)}`);
      const s = states.shift() ?? "drop";
      if (s === "drop") throw new Error("socket hang up");
      return new Response(s.id ? JSON.stringify({ id: s.id }) : "", { status: s.status });
    }
    log.push(`upload ${url.slice(-2)}`);
    const u = uploads.shift() ?? 200;
    if (u === "drop") throw new Error("socket hang up");
    return new Response(u === 200 ? JSON.stringify({ id: "fresh" }) : "backend error", { status: u });
  }) as typeof fetch;
  const run = () => publishToYouTube({ channelId: "UC1", refreshToken: "r", videoUrl: VIDEO, meta, fetchImpl, refreshAccessToken: async () => "access" });
  return { run, log };
}

test("youtube: a 5xx after the video was stored uses the stored video, no second upload", async () => {
  const yt = youtube([500], [{ status: 200, id: "stored1" }]);
  const r = await yt.run();
  assert.deepEqual(r, { ok: true, videoId: "stored1", videoUrl: "https://www.youtube.com/watch?v=stored1" });
  assert.deepEqual(yt.log, ["upload s1", "state s1"]);
});

test("youtube: a dropped connection whose session reports an incomplete upload starts a new session", async () => {
  const yt = youtube(["drop", 200], [{ status: 308 }]);
  const r = await yt.run();
  assert.equal(r.ok && r.videoId, "fresh");
  assert.deepEqual(yt.log, ["upload s1", "state s1", "upload s2"]);
});

test("youtube: when YouTube does not say what it stored, the upload fails as unconfirmed and is not repeated", async () => {
  for (const state of ["drop", { status: 503 }] as const) {
    const yt = youtube([502], [state]);
    const r = await yt.run();
    assert.deepEqual(r, { ok: false, error: YT_UPLOAD_UNCONFIRMED, tokenDead: false });
    assert.deepEqual(yt.log, ["upload s1", "state s1"], "one upload only");
  }
});

test("youtube: a session rejected outright (410) is still replaced without a state check", async () => {
  const yt = youtube([410, 200], []);
  const r = await yt.run();
  assert.equal(r.ok && r.videoId, "fresh");
  assert.deepEqual(yt.log, ["upload s1", "upload s2"]);
});
