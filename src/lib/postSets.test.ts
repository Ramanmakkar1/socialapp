import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { blankComposerState } from "./composerDraft.ts";
import { SET_LIMIT, applySet, cleanSetContent, cleanSetName, setContentError, setContentFromComposer, setSummary, type SetContent } from "./postSets.ts";
import { deleteSet, listSets, renameSet, saveSet } from "./postSetStore.ts";
import { PLATFORMS, type PlatformId } from "./platforms.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const SET = "33333333-3333-4333-8333-333333333333";

async function withPool<T>(handlers: FakeHandler[], run: (calls: { sql: string; params: unknown[] }[]) => Promise<T>): Promise<T> {
  const { pool, calls } = createFakePool(handlers);
  const restore = installFakePool(pool);
  try {
    return await run(calls);
  } finally {
    restore();
  }
}

function pgError(code: string): Error {
  return Object.assign(new Error(`pg ${code}`), { code });
}

const CONTENT: SetContent = {
  platforms: ["instagram", "tiktok", "linkedin"],
  accounts: { instagram: ["acc-1", "acc-2"] },
  caption: "Main caption",
  overrides: { linkedin: "LinkedIn caption" },
  tags: ["launch"],
  firstComment: "First!",
  igFormat: "story",
  netOptions: { tiktok: { privacy: "PUBLIC_TO_EVERYONE", duet: false } },
  youtube: null,
};

test("cleanSetContent: keeps a good set, drops junk", () => {
  assert.deepEqual(cleanSetContent(CONTENT), CONTENT);
  assert.deepEqual(cleanSetContent(null), {
    platforms: [], accounts: {}, caption: "", overrides: {}, tags: [], firstComment: "", igFormat: "feed", netOptions: {}, youtube: null,
  });
  const messy = cleanSetContent({
    platforms: ["instagram", "instagram", "myspace", 7],
    accounts: { instagram: ["a", "a", 5, ""], tiktok: ["x"], youtube: "nope" },
    caption: 42,
    overrides: { instagram: "IG", tiktok: "not selected", linkedin: 9 },
    tags: ["#one", "One", 3, "two"],
    firstComment: "c".repeat(5000),
    igFormat: "story",
    netOptions: { instagram: { a: 1 }, tiktok: { b: 2 }, x: "str" },
    youtube: { title: "T", privacy: "private", shorts: true },
    mediaUrls: ["https://example.com/a.jpg"],
    scheduledAt: "2027-01-01T00:00:00Z",
  });
  assert.deepEqual(messy.platforms, ["instagram"]);
  assert.deepEqual(messy.accounts, { instagram: ["a"] });
  assert.equal(messy.caption, "");
  assert.deepEqual(messy.overrides, { instagram: "IG" });
  assert.deepEqual(messy.tags, ["one", "two"]);
  assert.equal(messy.firstComment.length, 2200);
  assert.deepEqual(messy.netOptions, { instagram: { a: 1 } });
  assert.equal(messy.youtube, null); // YouTube is not one of the set's networks
  assert.equal("mediaUrls" in messy, false);
  assert.equal("scheduledAt" in messy, false);
  // Oversized options are dropped rather than stored.
  assert.deepEqual(cleanSetContent({ platforms: ["tiktok"], netOptions: { tiktok: { blob: "x".repeat(9000) } } }).netOptions, {});
  // Story format only makes sense with Instagram in the set.
  assert.equal(cleanSetContent({ platforms: ["tiktok"], igFormat: "story" }).igFormat, "feed");
});

test("cleanSetName / setContentError", () => {
  assert.deepEqual(cleanSetName("  Weekly   tips "), { ok: true, name: "Weekly tips" });
  assert.equal(cleanSetName("").ok, false);
  assert.equal(cleanSetName("a".repeat(81)).ok, false);
  assert.equal(cleanSetName(undefined).ok, false);
  assert.equal(setContentError(CONTENT), null);
  assert.match(setContentError({ ...CONTENT, platforms: [] }) ?? "", /at least one channel/);
  assert.match(setContentError({ ...CONTENT, caption: "x".repeat(63207) }) ?? "", /too long/);
  assert.match(setContentError({ ...CONTENT, firstComment: "x".repeat(2201) }) ?? "", /First comment/);
  assert.match(setContentError({ ...CONTENT, tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }) ?? "", /10 tags/);
  assert.notEqual(setContentError("nope"), null);
});

test("setContentFromComposer: stores what is on, never media or a date", () => {
  const state = blankComposerState();
  state.mainCaption = "Hello";
  state.firstComment = "Link in bio";
  state.tags = ["promo"];
  state.enabled.tiktok = true;
  state.enabled.youtube = true;
  state.customize.tiktok = true;
  state.customCaption.tiktok = "TikTok version";
  state.customCaption.linkedin = "left over from an unticked network";
  state.mediaUrls = ["https://example.com/a.jpg"];
  const content = setContentFromComposer({
    ...state,
    picked: { instagram: ["i1"], tiktok: ["t1", "t2"] },
    accountChoices: { tiktok: [{ id: "t1", name: "@a" }, { id: "t2", name: "@b" }] },
    netOptions: { tiktok: { privacy: "SELF_ONLY" }, pinterest: { board: "b1" } },
    youtube: { title: "My video", tags: "a, b", privacy: "unlisted", shorts: true },
  });
  assert.deepEqual(content, {
    platforms: ["instagram", "youtube", "tiktok"].sort((a, b) => Object.keys(PLATFORMS).indexOf(a) - Object.keys(PLATFORMS).indexOf(b)),
    accounts: { tiktok: ["t1", "t2"] },
    caption: "Hello",
    overrides: { tiktok: "TikTok version" },
    tags: ["promo"],
    firstComment: "Link in bio",
    igFormat: "feed",
    netOptions: { tiktok: { privacy: "SELF_ONLY" } },
    youtube: { title: "My video", tags: "a, b", privacy: "unlisted", shorts: true },
  });
  assert.equal(JSON.stringify(content).includes("example.com"), false);
});

test("applySet: fills the composer and replaces every field a set holds", () => {
  const live: PlatformId[] = ["instagram", "tiktok", "linkedin", "youtube"];
  const applied = applySet(CONTENT, { livePlatforms: live, accountChoices: { instagram: [{ id: "acc-1", name: "@one" }, { id: "acc-2", name: "@two" }] } });
  assert.deepEqual(applied.skipped, []);
  assert.equal(applied.state.mainCaption, "Main caption");
  assert.equal(applied.state.firstComment, "First!");
  assert.deepEqual(applied.state.tags, ["launch"]);
  assert.equal(applied.state.igFormat, "story");
  for (const p of Object.keys(PLATFORMS) as PlatformId[]) {
    assert.equal(applied.state.enabled[p], CONTENT.platforms.includes(p), p);
    assert.equal(applied.state.customize[p], p === "linkedin", p);
    assert.equal(applied.state.customCaption[p], p === "linkedin" ? "LinkedIn caption" : "", p);
  }
  assert.deepEqual(applied.picked, { instagram: ["acc-1", "acc-2"] });
  assert.deepEqual(applied.netOptions, { tiktok: { privacy: "PUBLIC_TO_EVERYONE", duet: false } });
  assert.equal(applied.youtube, null);
  assert.equal(applied.activeTab, "instagram");
  // A set never touches media, the draft id or the Auto-DM rule.
  assert.deepEqual(applied.state.mediaUrls, [""]);
  assert.equal(applied.state.draftId, undefined);
  assert.equal(applied.state.selectedRuleId, "");
  // The result is a copy: editing it does not change the stored set.
  applied.netOptions.tiktok.privacy = "changed";
  applied.state.tags.push("x");
  assert.equal(CONTENT.netOptions.tiktok.privacy, "PUBLIC_TO_EVERYONE");
  assert.deepEqual(CONTENT.tags, ["launch"]);
});

test("applySet: networks that are no longer connected are skipped and reported", () => {
  const applied = applySet(CONTENT, { livePlatforms: ["instagram", "linkedin"], accountChoices: { instagram: [{ id: "acc-2", name: "@two" }, { id: "acc-9", name: "@nine" }] } });
  assert.deepEqual(applied.skipped, ["tiktok"]);
  assert.equal(applied.state.enabled.tiktok, false);
  assert.equal(applied.state.enabled.linkedin, true);
  assert.deepEqual(applied.netOptions, {});
  // acc-1 is gone: only the pick that still exists is kept.
  assert.deepEqual(applied.picked, { instagram: ["acc-2"] });

  // Nothing of the set is connected: the composer keeps its normal default channel, and says so.
  const none = applySet({ ...CONTENT, platforms: ["tiktok"], overrides: {}, igFormat: "feed" }, { livePlatforms: ["instagram"], accountChoices: {} });
  assert.deepEqual(none.skipped, ["tiktok"]);
  assert.equal(none.state.enabled.instagram, true);
  assert.equal(none.state.enabled.tiktok, false);
  assert.equal(none.activeTab, "instagram");
  assert.equal(none.state.mainCaption, "Main caption");

  // Instagram skipped: story format must not survive.
  const noIg = applySet(CONTENT, { livePlatforms: ["tiktok"], accountChoices: {} });
  assert.equal(noIg.state.igFormat, "feed");
  assert.equal(noIg.state.enabled.instagram, false);
  assert.equal(noIg.activeTab, "tiktok");
});

test("applySet: YouTube options come back only when YouTube is connected", () => {
  const content = cleanSetContent({ platforms: ["youtube"], youtube: { title: "T", tags: "a", privacy: "unlisted", shorts: true } });
  assert.deepEqual(applySet(content, { livePlatforms: ["instagram", "youtube"], accountChoices: {} }).youtube, { title: "T", tags: "a", privacy: "unlisted", shorts: true });
  assert.equal(applySet(content, { livePlatforms: ["instagram"], accountChoices: {} }).youtube, null);
});

test("setSummary", () => {
  const label = (p: PlatformId) => PLATFORMS[p].label;
  assert.equal(setSummary({ ...CONTENT, platforms: [] }, label), "No channels");
  assert.equal(setSummary(CONTENT, label, 2), `${PLATFORMS.instagram.label}, ${PLATFORMS.tiktok.label} +1`);
});

test("listSets: cleaned on the way out; empty before migration 058", async () => {
  await withPool(
    [{ match: /^select id, name, content from socialapp\.post_sets where user_id = \$1/, reply: (params) => (assert.deepEqual(params, [USER]), [{ id: SET, name: "A", content: { platforms: ["instagram", "gone"], caption: "c" } }]) }],
    async () => {
      const sets = await listSets(USER);
      assert.equal(sets.length, 1);
      assert.deepEqual(sets[0].content.platforms, ["instagram"]);
      assert.equal(sets[0].content.caption, "c");
    },
  );
  await withPool([{ match: /socialapp\.post_sets/, reply: () => { throw pgError("42P01"); } }], async () => {
    assert.deepEqual(await listSets(USER), []);
  });
});

test("saveSet: updates a set with the same name, otherwise inserts; validates first", async () => {
  await withPool([], async (calls) => {
    assert.equal((await saveSet(USER, { name: "", content: CONTENT })).ok, false);
    assert.equal((await saveSet(USER, { name: "A", content: { ...CONTENT, platforms: [] } })).ok, false);
    assert.equal(calls.length, 0);
  });
  await withPool([{ match: /^update socialapp\.post_sets set name = \$2, content = \$3::jsonb/, reply: () => [{ id: SET }] }], async (calls) => {
    assert.deepEqual(await saveSet(USER, { name: " Weekly  tips ", content: CONTENT }), { ok: true, id: SET, updated: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].params[0], USER);
    assert.equal(calls[0].params[1], "Weekly tips");
    assert.deepEqual(JSON.parse(String(calls[0].params[2])), CONTENT);
  });
  await withPool(
    [
      { match: /^update socialapp\.post_sets/, reply: () => [] },
      { match: /^select count/, reply: () => [{ n: 3 }] },
      { match: /^insert into socialapp\.post_sets/, reply: () => [{ id: SET }] },
    ],
    async () => {
      assert.deepEqual(await saveSet(USER, { name: "New", content: CONTENT }), { ok: true, id: SET, updated: false });
    },
  );
  await withPool(
    [
      { match: /^update socialapp\.post_sets/, reply: () => [] },
      { match: /^select count/, reply: () => [{ n: SET_LIMIT }] },
    ],
    async () => {
      const r = await saveSet(USER, { name: "New", content: CONTENT });
      assert.equal(r.ok, false);
      assert.match(r.ok ? "" : r.error, /up to 50 sets/);
    },
  );
  await withPool([{ match: /socialapp\.post_sets/, reply: () => { throw pgError("42P01"); } }], async () => {
    const r = await saveSet(USER, { name: "New", content: CONTENT });
    assert.match(r.ok ? "" : r.error, /not available/);
  });
});

test("renameSet / deleteSet: workspace-scoped, friendly errors", async () => {
  await withPool([], async (calls) => {
    assert.equal((await renameSet(USER, "bad-id", "x")).ok, false);
    assert.equal((await renameSet(USER, SET, "  ")).ok, false);
    assert.equal((await deleteSet(USER, "bad-id")).ok, false);
    assert.equal(calls.length, 0);
  });
  await withPool(
    [
      { match: /^update socialapp\.post_sets set name = \$3/, reply: (params) => (assert.deepEqual(params, [SET, USER, "Renamed"]), [{ id: SET }]) },
      { match: /^delete from socialapp\.post_sets where id = \$1 and user_id = \$2/, reply: () => [] },
    ],
    async () => {
      assert.deepEqual(await renameSet(USER, SET, " Renamed "), { ok: true });
      assert.equal((await deleteSet(USER, SET)).ok, false);
    },
  );
  await withPool([{ match: /^update socialapp\.post_sets/, reply: () => { throw pgError("23505"); } }], async () => {
    const r = await renameSet(USER, SET, "Taken");
    assert.match(r.ok ? "" : r.error, /already uses that name/);
  });
});
