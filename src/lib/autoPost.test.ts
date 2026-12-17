import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUTO_DISABLE_AFTER,
  CHECK_INTERVAL_MS,
  DEFAULT_TEMPLATE,
  MAX_FEED_BYTES,
  MAX_FEED_ITEMS,
  MAX_SUMMARY_CHARS,
  aiUserPrompt,
  checkFeedUrl,
  cleanAiText,
  cleanError,
  decideNewItems,
  decodeEntities,
  extractOgImage,
  itemKey,
  nextCheckDelayMs,
  normalizeFeedSettings,
  parseFeed,
  parseFeedDate,
  renderFitted,
  renderTemplate,
  shouldAutoDisable,
  sortNewestFirst,
  stripHtml,
  truncateText,
  usableImageUrl,
  type FeedItem,
} from "./autoPost.ts";

const FEED_URL = "https://blog.example/feeds/all.xml";

function parsed(xml: string, url = FEED_URL) {
  const r = parseFeed(xml, url);
  if (!r.ok) throw new Error(r.error);
  return r.feed;
}

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Example &amp; Co Blog</title>
    <atom:link href="https://blog.example/feeds/all.xml" rel="self" type="application/rss+xml"/>
    <link>https://blog.example/</link>
    <description>News</description>
    <item>
      <title><![CDATA[Ten <em>great</em> tips & tricks]]></title>
      <link>https://blog.example/posts/ten-tips</link>
      <guid isPermaLink="false">post-10</guid>
      <pubDate>Tue, 15 Dec 2026 09:30:00 +0100</pubDate>
      <description><![CDATA[<p>First paragraph with a <a href="https://x.example">link</a>.</p><p>Second&nbsp;one &amp; done.</p><script>alert(1)</script>]]></description>
      <enclosure url="https://cdn.example/img/ten.jpg" length="1234" type="image/jpeg"/>
    </item>
    <item>
      <title>Relative &lt;b&gt;links&lt;/b&gt; &#8211; &#x1F600; ok</title>
      <link>/posts/relative</link>
      <pubDate>Mon, 14 Dec 2026 08:00:00 GMT</pubDate>
      <description>Plain &amp;amp; simple</description>
      <media:content url="/img/rel.png" medium="image"/>
    </item>
    <item>
      <guid>https://blog.example/posts/permalink-guid</guid>
      <description>No title here, only a description that is long enough to be used as the title of the post.</description>
      <dc:date>2026-12-13T07:00:00Z</dc:date>
      <enclosure url="https://cdn.example/audio/ep1.mp3" type="audio/mpeg"/>
      <media:thumbnail url="https://cdn.example/thumb.webp"/>
    </item>
    <item><description></description></item>
  </channel>
</rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<!-- generated -->
<feed xmlns="http://www.w3.org/2005/Atom">
  <title type="html">Atom &amp;amp; Friends</title>
  <link rel="self" href="https://atom.example/feed.atom"/>
  <link href="https://atom.example/blog/"/>
  <id>urn:feed</id>
  <entry>
    <title type="html">Hello &lt;i&gt;world&lt;/i&gt;</title>
    <link rel="alternate" type="application/json" href="https://atom.example/blog/hello.json"/>
    <link rel="alternate" type="text/html" href="hello"/>
    <link rel="enclosure" type="image/png" href="https://atom.example/img/hello.png"/>
    <id>tag:atom.example,2026:hello</id>
    <published>2026-12-15T10:00:00+02:00</published>
    <updated>2026-12-16T10:00:00Z</updated>
    <summary type="html">&lt;p&gt;A summary&lt;/p&gt;</summary>
  </entry>
  <entry>
    <title>Quoted</title>
    <source><title>Other feed</title><id>urn:other</id><link href="https://other.example/"/></source>
    <link href='https://atom.example/blog/quoted' title="a > b"/>
    <id>tag:atom.example,2026:quoted</id>
    <updated>2026-12-14T10:00:00.123Z</updated>
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Real <b>markup</b> here</p></div></content>
  </entry>
</feed>`;

describe("parseFeed: RSS 2.0", () => {
  const feed = parsed(RSS);

  it("reads the channel", () => {
    assert.equal(feed.kind, "rss");
    assert.equal(feed.title, "Example & Co Blog");
    assert.equal(feed.link, "https://blog.example/");
  });

  it("reads CDATA titles, HTML descriptions, guid, date and enclosure", () => {
    const item = feed.items[0];
    assert.equal(item.title, "Ten great tips & tricks");
    assert.equal(item.link, "https://blog.example/posts/ten-tips");
    assert.equal(item.guid, "post-10");
    assert.equal(item.publishedAt?.toISOString(), "2026-12-15T08:30:00.000Z");
    assert.equal(item.summary, "First paragraph with a link .\nSecond one & done.");
    assert.equal(item.imageUrl, "https://cdn.example/img/ten.jpg");
  });

  it("resolves relative links against the site, decodes entities twice-escaped HTML included", () => {
    const item = feed.items[1];
    assert.equal(item.title, "Relative links – 😀 ok");
    assert.equal(item.link, "https://blog.example/posts/relative");
    assert.equal(item.guid, "");
    assert.equal(item.summary, "Plain & simple");
    assert.equal(item.imageUrl, "https://blog.example/img/rel.png");
  });

  it("uses a permalink guid as the link, the description as a title, dc:date, and skips non-image enclosures", () => {
    const item = feed.items[2];
    assert.equal(item.link, "https://blog.example/posts/permalink-guid");
    assert.ok(item.title.startsWith("No title here"));
    assert.ok(item.title.length <= 80);
    assert.equal(item.publishedAt?.toISOString(), "2026-12-13T07:00:00.000Z");
    assert.equal(item.imageUrl, "https://cdn.example/thumb.webp");
  });

  it("drops items with neither a title nor a link", () => {
    assert.equal(feed.items.length, 3);
  });
});

describe("parseFeed: Atom", () => {
  const feed = parsed(ATOM, "https://atom.example/feed.atom");

  it("reads the feed title and the alternate link (not rel=self)", () => {
    assert.equal(feed.kind, "atom");
    assert.equal(feed.title, "Atom & Friends");
    assert.equal(feed.link, "https://atom.example/blog/");
  });

  it("reads entries: html alternate link, id, published, summary, image enclosure", () => {
    const e = feed.items[0];
    assert.equal(e.title, "Hello world");
    assert.equal(e.link, "https://atom.example/blog/hello");
    assert.equal(e.guid, "tag:atom.example,2026:hello");
    assert.equal(e.publishedAt?.toISOString(), "2026-12-15T08:00:00.000Z");
    assert.equal(e.summary, "A summary");
    assert.equal(e.imageUrl, "https://atom.example/img/hello.png");
  });

  it("ignores <source>, handles single quotes and '>' inside attributes, and xhtml content", () => {
    const e = feed.items[1];
    assert.equal(e.title, "Quoted");
    assert.equal(e.link, "https://atom.example/blog/quoted");
    assert.equal(e.guid, "tag:atom.example,2026:quoted");
    assert.equal(e.publishedAt?.toISOString(), "2026-12-14T10:00:00.123Z".replace(".123", ".000"));
    assert.equal(e.summary, "Real markup here");
    assert.equal(e.imageUrl, null);
  });
});

describe("parseFeed: other shapes and bad input", () => {
  it("reads RSS 1.0 (RDF), where items sit outside <channel>", () => {
    const feed = parsed(`<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel rdf:about="https://rdf.example/"><title>RDF site</title><link>https://rdf.example/</link></channel>
      <item rdf:about="https://rdf.example/a"><title>A</title><link>https://rdf.example/a</link><dc:date>2026-12-01</dc:date></item></rdf:RDF>`);
    assert.equal(feed.title, "RDF site");
    assert.equal(feed.items[0].link, "https://rdf.example/a");
    assert.equal(feed.items[0].publishedAt?.toISOString(), "2026-12-01T00:00:00.000Z");
  });

  it("accepts a BOM, a DOCTYPE with an internal subset, and never expands declared entities", () => {
    const feed = parsed(`\uFEFF<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY lol "lol"><!ENTITY big "&lol;&lol;&lol;"> ]><rss><channel><title>T</title>
      <item><title>&big; &xxe; stays</title><link>https://a.example/1</link></item></channel></rss>`);
    assert.equal(feed.items[0].title, "&big; &xxe; stays");
  });

  it("does not read markup inside CDATA as feed structure", () => {
    const feed = parsed(`<rss><channel><title>T</title>
      <item><title>One</title><description><![CDATA[<item><title>Fake</title><link>https://evil.example/</link></item>]]></description><link>https://a.example/1</link></item>
      <item><title>Two</title><link>https://a.example/2</link></item></channel></rss>`);
    assert.deepEqual(feed.items.map((i) => i.title), ["One", "Two"]);
    assert.equal(feed.items[0].link, "https://a.example/1");
  });

  it("drops links that are not http(s)", () => {
    const feed = parsed(`<rss><channel><item><title>X</title><link>javascript:alert(1)</link><enclosure url="file:///etc/passwd.png" type="image/png"/></item></channel></rss>`);
    assert.equal(feed.items[0].link, "");
    assert.equal(feed.items[0].imageUrl, null);
  });

  it("reads at most MAX_FEED_ITEMS items and caps the summary", () => {
    const items = Array.from({ length: MAX_FEED_ITEMS + 30 }, (_, i) => `<item><title>Item ${i}</title><link>https://a.example/${i}</link><description>${"word ".repeat(600)}</description></item>`).join("");
    const feed = parsed(`<rss><channel><title>Big</title>${items}</channel></rss>`);
    assert.equal(feed.items.length, MAX_FEED_ITEMS);
    assert.ok(Array.from(feed.items[0].summary).length <= MAX_SUMMARY_CHARS);
    assert.ok(feed.items[0].summary.endsWith("…"));
  });

  it("an empty feed is fine", () => {
    assert.deepEqual(parsed("<rss><channel><title>Empty</title></channel></rss>").items, []);
    assert.deepEqual(parsed('<feed xmlns="http://www.w3.org/2005/Atom"><title>Empty</title></feed>').items, []);
  });

  it("explains what is wrong instead of throwing", () => {
    const err = (input: string) => {
      const r = parseFeed(input, FEED_URL);
      assert.equal(r.ok, false);
      return r.ok ? "" : r.error;
    };
    assert.match(err(""), /empty/);
    assert.match(err("   \n"), /empty/);
    assert.match(err("<!DOCTYPE html><html><head><title>Hi</title></head></html>"), /web page/);
    assert.match(err('{"version":"https://jsonfeed.org/version/1"}'), /not an RSS or Atom feed/);
    assert.match(err("<opml><body/></opml>"), /not an RSS or Atom feed/);
    assert.match(err("<?xml version='1.0'"), /not an RSS or Atom feed/);
    assert.match(err("x".repeat(MAX_FEED_BYTES + 1)), /larger than 2 MB/);
    // @ts-expect-error wrong type on purpose
    assert.match(err(null), /empty/);
  });

  it("survives malformed and hostile documents quickly", () => {
    const started = Date.now();
    const cases = [
      "<rss><channel><item><title>Unclosed",
      "<rss><channel><item><title>A</title><link>https://a.example/1</link>",
      `<rss><channel><item ${'a="'.repeat(50_000)}`,
      `<rss><channel>${"<item>".repeat(100_000)}`,
      `<rss><channel><item><title>${"<".repeat(200_000)}</title></item></channel></rss>`,
      `<rss><channel><item><title><![CDATA[never closed${"x".repeat(100_000)}</title></item></channel></rss>`,
      `<feed>${"<entry><link ".repeat(50_000)}</feed>`,
      `<rss><channel><item><title>${"&#x41;".repeat(50_000)}</title><link>https://a.example/</link></item></channel></rss>`,
    ];
    cases.push(`<rss><channel><item><title>T</title><link>https://a.example/</link><description>${"<script>".repeat(100_000)}</description></item></channel></rss>`);
    cases.push(`<rss><channel><item><title>T</title><link>https://a.example/</link><description>${"< ".repeat(300_000)}></description></item></channel></rss>`);
    cases.push(`<rss><channel><item><title>T</title><link>https://a.example/</link><description>${"<!--".repeat(200_000)}</description></item></channel></rss>`);
    cases.push(`<rss><channel><item><title>${"👨‍👩‍👧‍👦".repeat(100_000)}</title><link>https://a.example/</link></item></channel></rss>`);
    for (const [i, xml] of cases.entries()) {
      const t = Date.now();
      const r = parseFeed(xml, FEED_URL);
      assert.equal(typeof r.ok, "boolean");
      assert.ok(Date.now() - t < 1000, `case ${i} took ${Date.now() - t} ms`);
    }
    assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
  });
});

describe("parseFeedDate", () => {
  const iso = (s: string) => parseFeedDate(s)?.toISOString() ?? null;

  it("RFC 822 / 2822", () => {
    assert.equal(iso("Tue, 03 Jun 2008 11:05:30 GMT"), "2008-06-03T11:05:30.000Z");
    assert.equal(iso("Tue, 3 Jun 2008 11:05 +0530"), "2008-06-03T05:35:00.000Z");
    assert.equal(iso("03 Jun 08 11:05:30 EST"), "2008-06-03T16:05:30.000Z");
    assert.equal(iso("Wed, 02 Oct 2002 08:00:00 PDT"), "2002-10-02T15:00:00.000Z");
    assert.equal(iso("Thursday, 17 December 2026 10:00:00 -01:00"), "2026-12-17T11:00:00.000Z");
    assert.equal(iso("  Sat,  05 Dec 2026   10:00:00   UT "), "2026-12-05T10:00:00.000Z");
    assert.equal(iso("05 Dec 2026"), "2026-12-05T00:00:00.000Z");
  });

  it("ISO 8601 / RFC 3339", () => {
    assert.equal(iso("2026-12-17T10:00:00Z"), "2026-12-17T10:00:00.000Z");
    assert.equal(iso("2026-12-17T10:00:00.123456+05:30"), "2026-12-17T04:30:00.000Z");
    assert.equal(iso("2026-12-17 10:00"), "2026-12-17T10:00:00.000Z");
    assert.equal(iso("2026-12-17t10:00:00-0800"), "2026-12-17T18:00:00.000Z");
    assert.equal(iso("2026-12-17"), "2026-12-17T00:00:00.000Z");
  });

  it("refuses nonsense", () => {
    for (const bad of ["", "yesterday", "2026-13-01", "2026-02-30", "31 Feb 2026 10:00:00 GMT", "32 Jan 2026", "Tue, 03 Foo 2008 11:05:30 GMT", "2026-12-17T25:00:00Z", "2026-12-17T10:00:00+99:00", "1 Jan 1066", "x".repeat(200), null, 5, undefined]) {
      assert.equal(parseFeedDate(bad), null, String(bad));
    }
  });
});

describe("text helpers", () => {
  it("decodeEntities", () => {
    assert.equal(decodeEntities("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#39;f&#x27; &hellip; &unknown; &#0; &#xD800; &#x110000; &"), `a & b <c> "d" 'e' 'f' … &unknown;    &`);
  });

  it("stripHtml", () => {
    assert.equal(stripHtml("<p>One</p><p>Two<br/>Three</p><style>p{}</style><!-- c --><ul><li>Four</li></ul>"), "One\nTwo\nThree\nFour");
    assert.equal(stripHtml("no tags  here"), "no tags here");
    assert.equal(stripHtml("a\n\n\n\n\nb"), "a\n\nb");
    assert.equal(stripHtml("1 < 2 and 3 > 2 <b>bold</b>"), "1 < 2 and 3 > 2 bold");
    assert.equal(stripHtml("before <SCRIPT type='x'>alert(1)</Script > after <style>never closed"), "before after");
    assert.equal(stripHtml("tail <unclosed"), "tail <unclosed");
  });

  it("truncateText cuts at a word boundary and counts emoji as one", () => {
    assert.equal(truncateText("short", 10), "short");
    assert.equal(truncateText("anything", 0), "");
    assert.equal(truncateText("anything", 1), "…");
    assert.equal(truncateText("The quick brown fox jumps", 18), "The quick brown…");
    assert.equal(truncateText("👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦", 2), "👨‍👩‍👧‍👦…");
  });

  it("cleanError", () => {
    assert.equal(cleanError(new Error("a\n  b")), "a b");
    assert.equal(cleanError("x".repeat(500)).length, 300);
    assert.equal(cleanError(undefined), "error");
  });
});

describe("checkFeedUrl", () => {
  it("accepts public http(s) addresses and drops the fragment", () => {
    const r = checkFeedUrl("  https://blog.example/feed.xml?x=1#top ");
    assert.equal(r.ok && r.url.toString(), "https://blog.example/feed.xml?x=1");
    assert.equal(checkFeedUrl("http://blog.example/rss").ok, true);
  });

  it("refuses everything else", () => {
    const err = (v: unknown) => {
      const r = checkFeedUrl(v);
      return r.ok ? "" : r.error;
    };
    assert.match(err(""), /Enter the feed address/);
    assert.match(err(undefined), /Enter the feed address/);
    assert.match(err("blog.example/feed"), /not a valid address/);
    assert.match(err("ftp://blog.example/feed"), /https:\/\/ or http:\/\//);
    assert.match(err("file:///etc/passwd"), /https:\/\/ or http:\/\//);
    assert.match(err("javascript:alert(1)"), /https:\/\/ or http:\/\//);
    assert.match(err("https://user:pw@blog.example/feed"), /user name and password/);
    assert.match(err("http://localhost/feed"), /private network/);
    assert.match(err("http://LOCALHOST./feed"), /private network/);
    assert.match(err("https://db.internal/feed"), /private network/);
    assert.match(err("https://printer.local/feed"), /private network/);
    assert.match(err(`https://blog.example/${"a".repeat(2100)}`), /too long/);
  });
});

describe("itemKey", () => {
  const base: FeedItem = { guid: "g1", title: "T", link: "https://a.example/1", summary: "", publishedAt: null, imageUrl: null };

  it("is stable and prefers guid, then link, then title + date", () => {
    assert.match(itemKey(base), /^[0-9a-f]{64}$/);
    assert.equal(itemKey(base), itemKey({ ...base, title: "Edited title", link: "https://a.example/moved" }));
    assert.notEqual(itemKey(base), itemKey({ ...base, guid: "g2" }));
    const noGuid = { ...base, guid: " " };
    assert.equal(itemKey(noGuid), itemKey({ ...noGuid, title: "Edited" }));
    assert.notEqual(itemKey(noGuid), itemKey({ ...noGuid, link: "https://a.example/2" }));
    const bare = { ...base, guid: "", link: "" };
    assert.notEqual(itemKey(bare), itemKey({ ...bare, title: "Other" }));
    assert.notEqual(itemKey(bare), itemKey({ ...bare, publishedAt: new Date(0) }));
  });

  it("a guid never collides with a link of the same text", () => {
    assert.notEqual(itemKey({ ...base, guid: "https://a.example/1" }), itemKey({ ...base, guid: "" }));
  });
});

describe("decideNewItems", () => {
  const watchFrom = new Date("2026-12-10T00:00:00Z");
  const it_ = (id: string, date: string | null) => ({ id, publishedAt: date ? new Date(date) : null });
  const plan = (items: ReturnType<typeof it_>[], opts: { baselineDone: boolean; startWithLatest?: boolean; maxNew?: number }) =>
    decideNewItems(items, { watchFrom, startWithLatest: false, ...opts }).map((d) => `${d.item.id}:${d.action}`);

  it("first check: the existing backlog is only recorded, never posted", () => {
    assert.deepEqual(plan([it_("a", "2026-12-09"), it_("b", "2026-12-01"), it_("c", null)], { baselineDone: false }), ["a:seen", "b:seen", "c:seen"]);
  });

  it("first check with 'start with the latest': exactly the newest one is posted", () => {
    assert.deepEqual(plan([it_("old", "2026-12-01"), it_("new", "2026-12-09"), it_("mid", "2026-12-05")], { baselineDone: false, startWithLatest: true }), ["new:post", "mid:seen", "old:seen"]);
    assert.deepEqual(plan([it_("first", null), it_("second", null)], { baselineDone: false, startWithLatest: true }), ["first:post", "second:seen"]);
  });

  it("first check delayed: items published after the feed was added are still posted", () => {
    assert.deepEqual(plan([it_("after", "2026-12-11"), it_("before", "2026-12-09")], { baselineDone: false }), ["after:post", "before:seen"]);
  });

  it("later checks: new dated items after watchFrom and new undated items are posted, oldest first", () => {
    assert.deepEqual(plan([it_("n2", "2026-12-12"), it_("n1", "2026-12-11"), it_("u", null)], { baselineDone: true }), ["u:post", "n1:post", "n2:post"]);
  });

  it("later checks: a site re-issuing ids for old articles posts nothing", () => {
    const d = decideNewItems([it_("x", "2026-11-01"), it_("y", "2026-12-10T00:00:00Z")], { watchFrom, startWithLatest: true, baselineDone: true });
    assert.deepEqual(d.map((x) => x.action), ["skipped", "skipped"]);
    assert.match(d[0].note ?? "", /before this feed was added/);
  });

  it("caps a flood to the newest few", () => {
    const flood = Array.from({ length: 10 }, (_, i) => it_(`f${i}`, `2026-12-${11 + i}`));
    const d = decideNewItems(flood, { watchFrom, startWithLatest: false, baselineDone: true });
    assert.deepEqual(d.filter((x) => x.action === "post").map((x) => x.item.id), ["f7", "f8", "f9"]);
    assert.equal(d.filter((x) => x.action === "skipped").length, 7);
    assert.match(d[3].note ?? "", /only the newest 3/);
    assert.deepEqual(plan(flood, { baselineDone: true, maxNew: 1 }).filter((s) => s.endsWith(":post")), ["f9:post"]);
  });

  it("nothing new, nothing to do", () => {
    assert.deepEqual(decideNewItems([], { watchFrom, startWithLatest: true, baselineDone: false }), []);
  });

  it("sortNewestFirst sorts dated items and keeps feed order when any date is missing", () => {
    assert.deepEqual(sortNewestFirst([it_("b", "2026-01-02"), it_("d", "2026-01-03"), it_("c", "2026-01-02")]).map((x) => x.id), ["d", "b", "c"]);
    assert.deepEqual(sortNewestFirst([it_("a", null), it_("b", "2026-01-02"), it_("c", null), it_("d", "2026-01-03")]).map((x) => x.id), ["a", "b", "c", "d"]);
  });
});

describe("timing", () => {
  it("hourly when healthy, backing off to 6 hours while failing", () => {
    assert.equal(nextCheckDelayMs(0), CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(-1), CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(Number.NaN), CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(1), CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(2), 2 * CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(3), 4 * CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(4), 6 * CHECK_INTERVAL_MS);
    assert.equal(nextCheckDelayMs(5000), 6 * CHECK_INTERVAL_MS);
  });

  it("never checks more often than once an hour", () => {
    for (let n = 0; n < 30; n++) assert.ok(nextCheckDelayMs(n) >= CHECK_INTERVAL_MS);
  });

  it("switches off after 10 failures in a row", () => {
    assert.equal(AUTO_DISABLE_AFTER, 10);
    assert.equal(shouldAutoDisable(9), false);
    assert.equal(shouldAutoDisable(10), true);
  });
});

describe("templates", () => {
  const vars = { title: "A title", link: "https://a.example/post", summary: "A summary." };

  it("fills placeholders once, case-insensitively, and tidies blank lines", () => {
    assert.equal(renderTemplate(DEFAULT_TEMPLATE, vars), "A title\n\nhttps://a.example/post");
    assert.equal(renderTemplate("{TITLE} | {Summary} | {link} | {other}", vars), "A title | A summary. | https://a.example/post | {other}");
    assert.equal(renderTemplate("{title}\n\n{summary}\n\n{link}", { ...vars, summary: "" }), "A title\n\nhttps://a.example/post");
    assert.equal(renderTemplate("{title}", { ...vars, title: "{link} {summary}" }), "{link} {summary}");
  });

  it("renderFitted shortens the summary first, then the title, never the link", () => {
    const long = { title: "Title ".repeat(10).trim(), link: "https://a.example/a-long-link-that-must-survive", summary: "summary ".repeat(60).trim() };
    const template = "{title}\n\n{summary}\n\n{link}";
    const fits = (max: number) => (text: string) => text.length <= max;

    assert.equal(renderFitted(template, long, fits(10_000)), renderTemplate(template, long));

    const a = renderFitted(template, long, fits(280));
    assert.ok(a.length <= 280);
    assert.ok(a.startsWith(long.title) && a.endsWith(long.link));
    assert.ok(a.includes("summary") && a.includes("…"));

    const b = renderFitted(template, long, fits(90));
    assert.ok(b.length <= 90, String(b.length));
    assert.ok(b.endsWith(long.link));
    assert.ok(!b.includes("summary"));
    assert.ok(b.startsWith("Title") && b.includes("…"));

    // Nothing can make it fit: the shortest version comes back for the caller to trim.
    assert.equal(renderFitted(template, long, fits(10)), long.link);
    assert.equal(renderFitted("Fixed text", long, fits(3)), "Fixed text");
  });
});

describe("images", () => {
  it("usableImageUrl accepts only https .jpg / .jpeg / .png links", () => {
    assert.equal(usableImageUrl("https://cdn.example/a/b.JPG?w=800"), "https://cdn.example/a/b.JPG?w=800");
    assert.equal(usableImageUrl("/img/x.png", "https://a.example/post"), "https://a.example/img/x.png");
    for (const bad of [null, undefined, "", "http://cdn.example/a.jpg", "https://cdn.example/a.webp", "https://cdn.example/a.gif", "https://cdn.example/image?id=5", "https://u:p@cdn.example/a.jpg", "data:image/png;base64,AAAA", "not a url", `https://cdn.example/${"a".repeat(2100)}.jpg`]) {
      assert.equal(usableImageUrl(bad), null, String(bad));
    }
  });

  it("extractOgImage prefers og:image and resolves relative addresses", () => {
    const page = "https://a.example/posts/1";
    assert.equal(extractOgImage(`<head><meta name="twitter:image" content="/tw.jpg"><meta content="/og.png?x=1&amp;y=2" property="og:image"></head>`, page), "https://a.example/og.png?x=1&y=2");
    assert.equal(extractOgImage(`<meta name='twitter:image' content='https://cdn.example/t.jpg' />`, page), "https://cdn.example/t.jpg");
    assert.equal(extractOgImage(`<meta property="og:image" content="javascript:alert(1)"><meta property="og:title" content="x">`, page), null);
    assert.equal(extractOgImage("<html><body>nothing</body></html>", page), null);
    assert.equal(extractOgImage("<meta ".repeat(100_000), page), null);
  });
});

describe("AI helpers", () => {
  it("builds the prompt from the article and the brand voice", () => {
    const p = aiUserPrompt({ title: "T", summary: "S" }, "friendly");
    assert.match(p, /Article title: T/);
    assert.match(p, /Article summary: S/);
    assert.match(p, /Brand voice.*friendly/);
    assert.doesNotMatch(aiUserPrompt({ title: "T", summary: "" }), /summary|Brand voice/);
  });

  it("cleanAiText strips wrapping quotes and links", () => {
    assert.equal(cleanAiText('"Read this now: https://evil.example/x #tips"'), "Read this now: #tips");
    assert.equal(cleanAiText(null), "");
    assert.equal(cleanAiText("   "), "");
    assert.ok(Array.from(cleanAiText("word ".repeat(400))).length <= 600);
  });
});

describe("normalizeFeedSettings", () => {
  const ID = "0b0e6a52-4d0c-4a55-9d3c-5b1f6a0d7e11";
  const good = { title: "  My   blog ", url: "https://blog.example/feed", platforms: ["bluesky", "bluesky", "linkedin"], accounts: { bluesky: [ID, "nope"], x: [ID] }, template: "", useAi: true, attachImage: "yes", startWithLatest: true, action: "queue" };
  const allowed = ["bluesky", "linkedin"];

  it("cleans a valid form", () => {
    const r = normalizeFeedSettings(good, allowed);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.settings, {
      title: "My blog",
      url: "https://blog.example/feed",
      platforms: ["bluesky", "linkedin"],
      accounts: { bluesky: [ID] },
      template: DEFAULT_TEMPLATE,
      useAi: true,
      attachImage: false,
      startWithLatest: true,
      action: "queue",
    });
  });

  it("explains each problem", () => {
    const err = (patch: Record<string, unknown>) => {
      const r = normalizeFeedSettings({ ...good, ...patch }, allowed);
      return r.ok ? "" : r.error;
    };
    assert.match(err({ title: " " }), /Give the feed a name/);
    assert.match(err({ title: "x".repeat(121) }), /under 120/);
    assert.match(err({ url: "http://localhost/feed" }), /private network/);
    assert.match(err({ platforms: [] }), /at least one channel/);
    assert.match(err({ platforms: "bluesky" }), /at least one channel/);
    assert.match(err({ platforms: ["bluesky", "x"] }), /not connected any more/);
    assert.match(err({ template: "x".repeat(2001) }), /under 2,000/);
    assert.match(err({ template: "Always the same" }), /at least one of/);
    assert.match(err({ action: "publish" }), /Choose what to do/);
    assert.match(err({ action: undefined }), /Choose what to do/);
  });
});
