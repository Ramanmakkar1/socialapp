import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "@/test-utils/fakePool";
import { BRAND } from "@/lib/brand";
import { findCaptionUrls, isOwnShortLink, NO_SHORTEN_PLATFORMS, shortenCaptionLinks, shouldShortenLinks } from "./captionLinks.ts";

function fakeShortener() {
  const codes = new Map<string, string>();
  const calls: string[] = [];
  const shorten = async (_u: string, postId: string, url: string) => {
    calls.push(url);
    const key = `${postId}|${url}`;
    if (!codes.has(key)) codes.set(key, `${BRAND.url}/l/c${codes.size + 1}`);
    return codes.get(key)!;
  };
  return { shorten, calls };
}

test("findCaptionUrls trims sentence punctuation and unbalanced brackets", () => {
  const text = "Read https://example.com/a. Also (see https://example.com/b) and https://en.wikipedia.org/wiki/Foo_(bar)! Not http://localhost";
  assert.deepEqual(findCaptionUrls(text).map((u) => u.url), [
    "https://example.com/a",
    "https://example.com/b",
    "https://en.wikipedia.org/wiki/Foo_(bar)",
  ]);
});

test("shortenCaptionLinks rewrites every link, keeps the rest of the caption as written", async () => {
  const { shorten } = fakeShortener();
  const text = "New post: https://example.com/x?utm=1, then https://shop.example.org.\nThanks";
  const out = await shortenCaptionLinks({ userId: "u", postId: "p", platform: "x", text, enabled: true, shorten });
  assert.equal(out, `New post: ${BRAND.url}/l/c1, then ${BRAND.url}/l/c2.\nThanks`);
});

test("shortenCaptionLinks is idempotent and never re-shortens its own short links", async () => {
  const { shorten, calls } = fakeShortener();
  const text = "Go https://example.com/x and again https://example.com/x";
  const once = await shortenCaptionLinks({ userId: "u", postId: "p", platform: "linkedin", text, enabled: true, shorten });
  assert.equal(calls.length, 1, "same URL twice in one caption → one short link");
  const twice = await shortenCaptionLinks({ userId: "u", postId: "p", platform: "linkedin", text: once, enabled: true, shorten });
  assert.equal(twice, once);
  assert.equal(calls.length, 1, "short links are left alone");
  const retry = await shortenCaptionLinks({ userId: "u", postId: "p", platform: "bluesky", text, enabled: true, shorten });
  assert.equal(retry, once, "a retry / another network of the same post gets the same codes");
});

test("shortenCaptionLinks skips Instagram, YouTube, Pinterest and disabled posts", async () => {
  const { shorten, calls } = fakeShortener();
  const text = "Link https://example.com";
  for (const platform of ["instagram", "youtube", "pinterest"]) {
    assert.ok(NO_SHORTEN_PLATFORMS.has(platform));
    assert.equal(await shortenCaptionLinks({ userId: "u", postId: "p", platform, text, enabled: true, shorten }), text);
  }
  assert.equal(await shortenCaptionLinks({ userId: "u", postId: "p", platform: "x", text, enabled: false, shorten }), text);
  assert.equal(calls.length, 0);
});

test("shortenCaptionLinks sends the original caption when shortening fails", async () => {
  const prev = console.error;
  console.error = () => {};
  try {
    const text = "Link https://example.com";
    const out = await shortenCaptionLinks({
      userId: "u", postId: "p", platform: "x", text, enabled: true,
      shorten: async () => { throw new Error("db down"); },
    });
    assert.equal(out, text);
  } finally {
    console.error = prev;
  }
});

test("shouldShortenLinks: the per-post toggle wins, otherwise the workspace setting", () => {
  assert.equal(shouldShortenLinks(true, null), true);
  assert.equal(shouldShortenLinks(true, false), false);
  assert.equal(shouldShortenLinks(false, true), true);
  assert.equal(shouldShortenLinks(null, undefined), false);
});

test("isOwnShortLink matches only /l/ paths on the Poskoo host", () => {
  assert.equal(isOwnShortLink(`${BRAND.url}/l/abc12345`), true);
  assert.equal(isOwnShortLink(`${BRAND.url}/pricing`), false);
  assert.equal(isOwnShortLink("https://example.com/l/abc"), false);
});

test("shortLinkForPost upserts on (post_id, target_url) and returns the stored code", async () => {
  const { pool, calls } = createFakePool([
    { match: /insert into socialapp\.short_links \(code, user_id, post_id, target_url\)/, reply: () => [{ code: "Existing1" }] },
  ]);
  const restore = installFakePool(pool);
  try {
    const { shortLinkForPost } = await import("./links.ts");
    const url = await shortLinkForPost("u1", "p1", "https://example.com");
    assert.equal(url, `${BRAND.url}/l/Existing1`);
    assert.match(calls[0]!.sql, /on conflict \(post_id, target_url\) where post_id is not null do update/);
    assert.deepEqual(calls[0]!.params.slice(1), ["u1", "p1", "https://example.com"]);
  } finally {
    restore();
  }
});

test("captionForTarget reads the post / workspace toggles and shortens; no query without links", async () => {
  let shortened = 0;
  const { pool, calls } = createFakePool([
    { match: /select p\.shorten_links as post, u\.shorten_links as "user"/, reply: (params) => [{ post: params[0] === "p-off" ? false : null, user: true }] },
    { match: /insert into socialapp\.short_links/, reply: () => [{ code: `Code${++shortened}x` }] },
  ]);
  const restore = installFakePool(pool);
  try {
    const { captionForTarget } = await import("./captionLinks.ts");
    assert.equal(await captionForTarget("u1", "p1", "x", "no links here"), "no links here");
    assert.equal(calls.length, 0);
    assert.equal(await captionForTarget("u1", "p1", "instagram", "https://example.com"), "https://example.com");
    assert.equal(calls.length, 0);
    assert.equal(await captionForTarget("u1", "p1", "x", "see https://example.com"), `see ${BRAND.url}/l/Code1x`);
    assert.equal(await captionForTarget("u1", "p-off", "x", "see https://example.com"), "see https://example.com", "per-post off wins over the workspace setting");
  } finally {
    restore();
  }
});

test("parseShortenLinks maps composer / API values to the per-post column", async () => {
  const { parseShortenLinks } = await import("./captionLinks.ts");
  assert.equal(parseShortenLinks(true), true);
  assert.equal(parseShortenLinks("off"), false);
  assert.equal(parseShortenLinks(undefined), null);
  assert.equal(parseShortenLinks("default"), null);
});
