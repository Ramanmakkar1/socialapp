import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { BLOCKED_LINK_MESSAGE, importMediaFromUrl, ingestMedia } from "./mediaIngest.ts";
import { createSafeFetch, type Sender } from "./netGuard.ts";

const OWNER = "11111111-1111-4111-8111-111111111111";
const dir = mkdtempSync(path.join(tmpdir(), "poskoo-ingest-"));
const previous = { dir: process.env.MEDIA_STORAGE_DIR, secret: process.env.MEDIA_URL_SECRET, db: process.env.DATABASE_URL };
process.env.MEDIA_STORAGE_DIR = dir;
process.env.MEDIA_URL_SECRET = "test-secret";
delete process.env.DATABASE_URL; // no database: the plan is Free and the library record is skipped

after(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of [["MEDIA_STORAGE_DIR", previous.dir], ["MEDIA_URL_SECRET", previous.secret], ["DATABASE_URL", previous.db]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const opts = (fetchImpl: typeof fetch) => ({ ownerId: OWNER, uploadedBy: OWNER, baseUrl: "https://poskoo.test", fetchImpl });
const storedFiles = () => readdirSync(dir, { recursive: true }).filter((f) => /\.(jpg|png|mp4|mov)$/.test(String(f)));

/** A fetch whose DNS answers come from `dns` and whose network is `send` (never the real internet). */
function fakeNet(dns: Record<string, string>, send: Sender) {
  const sent: string[] = [];
  const fetchImpl = createSafeFetch({
    resolver: async (host) => {
      if (!dns[host]) throw new Error("ENOTFOUND");
      return [{ address: dns[host], family: 4 }];
    },
    send: (url, pinned, init) => {
      sent.push(`${url.href} -> ${pinned.address}`);
      return send(url, pinned, init);
    },
  });
  return { fetchImpl, sent };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const pngResponse = (headers: Record<string, string> = {}) => new Response(PNG, { status: 200, headers: { "content-type": "image/png", ...headers } });

test("importMediaFromUrl: a host that resolves to an internal address is refused before any request is sent", async () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.0.10", "169.254.169.254", "100.64.0.1"]) {
    const { fetchImpl, sent } = fakeNet({ "evil.example": address }, async () => pngResponse());
    const result = await importMediaFromUrl("https://evil.example/a.png", opts(fetchImpl));
    assert.deepEqual(result, { ok: false, status: 400, error: BLOCKED_LINK_MESSAGE, blocked: true }, address);
    assert.deepEqual(sent, [], `no request may be sent to ${address}`);
  }
  assert.deepEqual(storedFiles(), []);
});

test("importMediaFromUrl: an unresolvable host is refused", async () => {
  const { fetchImpl, sent } = fakeNet({}, async () => pngResponse());
  const result = await importMediaFromUrl("https://nowhere.example/a.png", opts(fetchImpl));
  assert.equal(result.ok, false);
  assert.deepEqual(sent, []);
});

test("importMediaFromUrl: redirects to an internal host, to http or to a metadata address are refused", async () => {
  const targets = ["https://internal.example/secret.png", "http://public.example/a.png", "http://169.254.169.254/latest/meta-data/", "https://127.0.0.1/a.png", "file:///etc/passwd"];
  for (const location of targets) {
    const { fetchImpl, sent } = fakeNet({ "public.example": "93.184.216.34", "internal.example": "10.0.0.5" }, async (url) =>
      url.hostname === "public.example" && url.pathname === "/start.png" ? new Response(null, { status: 302, headers: { location } }) : pngResponse(),
    );
    const result = await importMediaFromUrl("https://public.example/start.png", opts(fetchImpl));
    assert.equal(result.ok, false, location);
    if (!result.ok) {
      assert.equal(result.status, 400, location);
      assert.equal(result.blocked, true, location);
    }
    assert.deepEqual(sent, ["https://public.example/start.png -> 93.184.216.34"], `only the first hop may be sent (${location})`);
  }
  assert.deepEqual(storedFiles(), []);
});

test("importMediaFromUrl: too many redirects, error statuses and unsupported types are refused", async () => {
  const loop = fakeNet({ "public.example": "93.184.216.34" }, async (url) => new Response(null, { status: 302, headers: { location: `${url.pathname}x` } }));
  const looped = await importMediaFromUrl("https://public.example/a", opts(loop.fetchImpl));
  assert.equal(looped.ok, false);
  assert.equal(loop.sent.length, 4, "the first request plus 3 redirects");

  const missing = fakeNet({ "public.example": "93.184.216.34" }, async () => new Response("nope", { status: 404 }));
  const notFound = await importMediaFromUrl("https://public.example/a.png", opts(missing.fetchImpl));
  assert.deepEqual([notFound.ok, !notFound.ok && notFound.status], [false, 422]);

  const html = fakeNet({ "public.example": "93.184.216.34" }, async () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }));
  const wrongType = await importMediaFromUrl("https://public.example/a.png", opts(html.fetchImpl));
  assert.equal(wrongType.ok, false);
  if (!wrongType.ok) {
    assert.equal(wrongType.status, 400);
    assert.match(wrongType.error, /JPG, PNG, MP4 or MOV/);
  }
  assert.deepEqual(storedFiles(), []);
});

test("importMediaFromUrl: a public image is stored in the owner's folder (with and without Content-Length)", async () => {
  const variants: Record<string, string>[] = [{ "content-length": String(PNG.length) }, {}, { "content-type": "application/octet-stream" }];
  for (const headers of variants) {
    const { fetchImpl, sent } = fakeNet({ "cdn.example": "93.184.216.34" }, async () => pngResponse(headers));
    const result = await importMediaFromUrl("https://cdn.example/files/photo%20one.png", opts(fetchImpl));
    assert.equal(result.ok, true, JSON.stringify(result));
    if (result.ok) {
      assert.equal(result.kind, "image");
      assert.equal(result.name, "photo one.png");
      assert.ok(result.key.startsWith(`${OWNER}/`) && result.key.endsWith(".png"));
      assert.ok(result.url.startsWith(`https://poskoo.test/api/media/${OWNER}/`));
    }
    assert.equal(sent.length, 1);
  }
  assert.equal(storedFiles().length, 3);
});

test("ingestMedia: a body larger than the plan's per-file limit is cut off and nothing is kept", async () => {
  const before = storedFiles().length;
  const chunk = new Uint8Array(1_000_000);
  let sentChunks = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sentChunks++ < 30) controller.enqueue(chunk);
      else controller.close();
    },
  });
  // Size unknown (no Content-Length): the stream cap enforces Free's 20 MB image limit.
  const result = await ingestMedia({ ownerId: OWNER, uploadedBy: OWNER, type: "image/png", size: null, body, baseUrl: "https://poskoo.test" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 413);
  assert.ok(sentChunks < 30, "the download stops once the cap is passed");
  assert.equal(storedFiles().length, before);
  assert.deepEqual(readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".part")), []);
});
