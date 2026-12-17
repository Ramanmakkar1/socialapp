import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { hashToken } from "./password.ts";
import {
  addShareComment,
  canTurnOffShare,
  deleteShareComment,
  disableShareLink,
  ensureShareLink,
  findShare,
  getShareState,
  isShareToken,
  listShareComments,
  loadSharedPost,
  newShareNonce,
  onShareComment,
  setShareCommentResolved,
  shareCaptionTexts,
  shareMediaUrls,
  shareTokenFor,
} from "./postShare.ts";
import { SHARE_COMMENTS_PER_POST } from "./shareAnchors.ts";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const POST = "33333333-3333-4333-8333-333333333333";
const MEMBER = "44444444-4444-4444-8444-444444444444";
const COMMENT = "55555555-5555-4555-8555-555555555555";
const REPLY = "66666666-6666-4666-8666-666666666666";
const FILE = "77777777-7777-4777-8777-777777777777";

function withPool<T>(handlers: FakeHandler[], fn: (calls: ReturnType<typeof createFakePool>["calls"]) => Promise<T>): Promise<T> {
  const { pool, calls } = createFakePool(handlers);
  const restore = installFakePool(pool);
  return fn(calls).finally(restore);
}
const missing = () => {
  throw Object.assign(new Error("relation does not exist"), { code: "42P01" });
};
const postFound: FakeHandler = { match: /select requested_by_user_id from socialapp\.scheduled_posts/, reply: () => [{ requested_by_user_id: null }] };

test("share tokens: 43 url-safe characters, derived from nonce + secret, different per nonce and secret", () => {
  const nonce = newShareNonce();
  const token = shareTokenFor(nonce, "secret-a");
  assert.equal(isShareToken(token), true);
  assert.equal(shareTokenFor(nonce, "secret-a"), token);
  assert.notEqual(shareTokenFor(nonce, "secret-b"), token);
  assert.notEqual(shareTokenFor(newShareNonce(), "secret-a"), token);
  for (const bad of ["", "short", `${token}x`, token.slice(1), `${token.slice(0, 42)}/`, 12, null, undefined]) assert.equal(isShareToken(bad), false);
});

test("canTurnOffShare: admins always; a tracked creator and the link creator; anyone when untracked", () => {
  const member = { userId: MEMBER, role: "member" as const };
  assert.equal(canTurnOffShare({ userId: MEMBER, role: "admin" }, { requestedBy: OTHER, linkCreatedBy: OTHER }), true);
  assert.equal(canTurnOffShare({ userId: OWNER, role: "owner" }, { requestedBy: OTHER, linkCreatedBy: OTHER }), true);
  assert.equal(canTurnOffShare(member, { requestedBy: null, linkCreatedBy: OTHER }), true);
  assert.equal(canTurnOffShare(member, { requestedBy: MEMBER, linkCreatedBy: OTHER }), true);
  assert.equal(canTurnOffShare(member, { requestedBy: OTHER, linkCreatedBy: MEMBER }), true);
  assert.equal(canTurnOffShare(member, { requestedBy: OTHER, linkCreatedBy: OTHER }), false);
});

test("ensureShareLink creates a link, stores only the hash + nonce, and refuses another workspace's post", async () => {
  await withPool(
    [
      { match: /select requested_by_user_id from socialapp\.scheduled_posts/, reply: (p) => (p[1] === OWNER ? [{ requested_by_user_id: null }] : []) },
      { match: /select token_hash, token_nonce, enabled, created_by_user_id from socialapp\.post_share_links/, reply: () => [] },
      { match: /insert into socialapp\.post_share_links/, reply: () => [] },
    ],
    async (calls) => {
      assert.deepEqual(await ensureShareLink(OTHER, POST, MEMBER), { ok: false, error: "Post not found." });
      assert.equal((await ensureShareLink(OWNER, "not-a-uuid", MEMBER)).ok, false);
      const res = await ensureShareLink(OWNER, POST, MEMBER);
      assert.equal(res.ok, true);
      if (!res.ok) return;
      assert.equal(res.created, true);
      const token = res.path.replace("/share/", "");
      assert.equal(isShareToken(token), true);
      const insert = calls.find((c) => /insert into socialapp\.post_share_links/.test(c.sql));
      assert.ok(insert);
      assert.deepEqual([insert.params[0], insert.params[1], insert.params[2], insert.params[4]], [POST, OWNER, hashToken(token), MEMBER]);
      assert.equal(insert.params.includes(token), false, "the raw token is never written to the database");
      assert.match(insert.sql, /on conflict \(post_id\) do update/);
    },
  );
});

test("ensureShareLink returns the existing live link, and makes a NEW token once it was turned off", async () => {
  const secret = Buffer.alloc(32).toString("base64");
  const nonce = newShareNonce();
  const token = shareTokenFor(nonce, secret);
  const row = { token_hash: hashToken(token), token_nonce: nonce, enabled: true, created_by_user_id: MEMBER };
  await withPool(
    [postFound, { match: /from socialapp\.post_share_links/, reply: () => [row] }, { match: /insert into socialapp\.post_share_links/, reply: () => [] }],
    async (calls) => {
      assert.deepEqual(await ensureShareLink(OWNER, POST, MEMBER), { ok: true, path: `/share/${token}`, created: false });
      assert.equal(calls.some((c) => /^insert/.test(c.sql)), false);
      row.enabled = false;
      const again = await ensureShareLink(OWNER, POST, MEMBER);
      assert.equal(again.ok && again.created, true);
      assert.notEqual(again.ok && again.path, `/share/${token}`);
    },
  );
});

test("disableShareLink enforces the turn-off rule and scopes the update to the workspace", async () => {
  const link = { token_hash: "h", token_nonce: "n", enabled: true, created_by_user_id: OTHER };
  await withPool(
    [
      { match: /select requested_by_user_id/, reply: () => [{ requested_by_user_id: OTHER }] },
      { match: /select token_hash/, reply: () => [link] },
      { match: /update socialapp\.post_share_links set enabled=false/, reply: () => [] },
    ],
    async (calls) => {
      const denied = await disableShareLink(OWNER, POST, { userId: MEMBER, role: "member" });
      assert.equal(denied.ok, false);
      assert.equal(calls.some((c) => /^update/.test(c.sql)), false);
      assert.deepEqual(await disableShareLink(OWNER, POST, { userId: MEMBER, role: "admin" }), { ok: true });
      const update = calls.find((c) => /^update/.test(c.sql));
      assert.deepEqual(update?.params, [POST, OWNER]);
    },
  );
});

test("getShareState degrades to 'not available' before migration 059 and for other workspaces' posts", async () => {
  const actor = { userId: MEMBER, role: "member" as const };
  await withPool([postFound, { match: /post_share_links|post_share_comments/, reply: missing }], async () => {
    assert.deepEqual(await getShareState(OWNER, POST, actor), { available: false, path: null, canTurnOff: false, openComments: 0 });
  });
  await withPool([{ match: /select requested_by_user_id/, reply: () => [] }], async () => {
    assert.equal((await getShareState(OTHER, POST, actor)).available, false);
  });
  await withPool(
    [postFound, { match: /from socialapp\.post_share_links/, reply: () => [] }, { match: /count\(\*\)::int as n from socialapp\.post_share_comments/, reply: () => [{ n: 3 }] }],
    async () => {
      assert.deepEqual(await getShareState(OWNER, POST, actor), { available: true, path: null, canTurnOff: true, openComments: 3 });
    },
  );
});

test("findShare looks tokens up by hash, only while enabled, and never queries for a malformed token", async () => {
  const token = shareTokenFor(newShareNonce(), "s");
  await withPool(
    [{ match: /from socialapp\.post_share_links l/, reply: (p) => (p[0] === hashToken(token) ? [{ post_id: POST, user_id: OWNER }] : []) }],
    async (calls) => {
      assert.equal(await findShare("nope"), null);
      assert.equal(await findShare({ evil: true }), null);
      assert.equal(calls.length, 0);
      assert.deepEqual(await findShare(token), { postId: POST, ownerId: OWNER });
      assert.match(calls[0].sql, /where l\.token_hash = \$1 and l\.enabled/);
      assert.equal(await findShare(shareTokenFor(newShareNonce(), "s")), null);
    },
  );
  await withPool([{ match: /post_share_links/, reply: missing }], async () => {
    assert.equal(await findShare(token), null);
  });
});

test("shareMediaUrls re-signs only the owner's uploads and drops foreign upload keys and odd schemes", () => {
  const sign = (key: string, base: string, ttl: number) => `${base}/api/media/${key}?exp=${ttl}&sig=fresh`;
  const urls = shareMediaUrls(
    OWNER,
    [
      { url: `https://poskoo.com/api/media/${OWNER}/${FILE}.jpg?exp=1&sig=old`, type: "image" },
      { url: `https://poskoo.com/api/media/${OTHER}/${FILE}.jpg?exp=1&sig=stolen`, type: "image" },
      { url: `https://poskoo.com/api/media/library`, type: "image" },
      { url: "https://cdn.example.com/pic.png", type: "image" },
      { url: "javascript:alert(1)" },
      { url: "data:text/html,<script>1</script>" },
      { url: `https://poskoo.com/api/media/${OWNER}/${FILE}.mp4?exp=1&sig=old`, type: "video", purged: true, thumb: "/media/video-placeholder.svg" },
      "nonsense",
      null,
    ],
    "https://poskoo.com",
    sign,
  );
  assert.deepEqual(urls, [
    `https://poskoo.com/api/media/${OWNER}/${FILE}.jpg?exp=86400&sig=fresh`,
    "https://cdn.example.com/pic.png",
    "https://poskoo.com/media/video-placeholder.svg",
  ]);
  assert.deepEqual(shareMediaUrls(OWNER, "x", "https://poskoo.com", sign), []);
});

test("loadSharedPost returns captions per network without ids of anything but the post and no e-mail", async () => {
  const token = shareTokenFor(newShareNonce(), "s");
  await withPool(
    [
      { match: /from socialapp\.post_share_links l/, reply: () => [{ post_id: POST, user_id: OWNER }] },
      { match: /select caption, first_comment, scheduled_at, status, media/, reply: () => [{ caption: "Main", first_comment: " #tags ", scheduled_at: new Date("2027-01-02T10:00:00Z"), status: "scheduled", media: [] }] },
      {
        match: /from socialapp\.post_targets t/,
        reply: () => [
          { platform: "instagram", caption_override: null, net_options: null, username: "brew", page_name: null, yt_title: null, published_at: null },
          { platform: "linkedin", caption_override: "Pro version", net_options: null, username: null, page_name: null, yt_title: null, published_at: null },
          { platform: "made_up_network", caption_override: "x", net_options: null, username: null, page_name: null, yt_title: null, published_at: null },
        ],
      },
      { match: /from socialapp\.social_accounts where user_id/, reply: () => [{ platform: "linkedin", username: "Brew House", page_name: null }] },
      { match: /select workspace_name, name from socialapp\.users/, reply: () => [{ workspace_name: null, name: "Brew" }] },
    ],
    async () => {
      const post = await loadSharedPost(token, "https://poskoo.com");
      assert.ok(post);
      assert.equal(post.scheduledAt, "2027-01-02T10:00:00.000Z");
      assert.equal(post.workspaceName, "Brew");
      assert.equal(post.firstComment, " #tags ");
      assert.deepEqual(post.captions, { main: "Main", linkedin: "Pro version" });
      assert.deepEqual(post.networks.map((n) => [n.platform, n.target, n.text, n.account]), [
        ["instagram", "main", "Main", "@brew"],
        ["linkedin", "linkedin", "Pro version", "Brew House"],
      ]);
    },
  );
  await withPool([{ match: /post_share_links l/, reply: () => [] }], async () => {
    assert.equal(await loadSharedPost(token, "https://poskoo.com"), null);
  });
});

test("shareCaptionTexts lists the anchorable captions of a post", async () => {
  await withPool(
    [
      { match: /select caption from socialapp\.scheduled_posts/, reply: (p) => (p[1] === OWNER ? [{ caption: "Main" }] : []) },
      { match: /select platform, caption_override from socialapp\.post_targets/, reply: () => [{ platform: "threads", caption_override: "T" }, { platform: "facebook", caption_override: null }] },
    ],
    async () => {
      assert.deepEqual(await shareCaptionTexts(POST, OWNER), { threads: "T", main: "Main" });
      assert.equal(await shareCaptionTexts(POST, OTHER), null);
    },
  );
});

test("addShareComment: a reply to a reply joins the top comment and loses its anchor; the cap is part of the insert", async () => {
  const anchor = { target: "main", start: 0, end: 4, quote: "Main" };
  const base = { postId: POST, ownerId: OWNER, authorUserId: null, authorName: "Asha", body: "Hi" };
  await withPool(
    [
      { match: /select id, parent_id from socialapp\.post_share_comments/, reply: (p) => (p[0] === REPLY && p[1] === POST ? [{ id: REPLY, parent_id: COMMENT }] : []) },
      { match: /insert into socialapp\.post_share_comments/, reply: () => [{ id: "new-id" }] },
    ],
    async (calls) => {
      assert.deepEqual(await addShareComment({ ...base, parentId: null, anchor }), { ok: true, id: "new-id" });
      assert.deepEqual(calls[0].params, [POST, OWNER, null, null, "Asha", "Hi", "main", 0, 4, "Main", SHARE_COMMENTS_PER_POST]);
      assert.match(calls[0].sql, /where \(select count\(\*\) from socialapp\.post_share_comments where post_id = \$1::uuid\) < \$11::int/);

      assert.deepEqual(await addShareComment({ ...base, parentId: REPLY, anchor }), { ok: true, id: "new-id" });
      assert.deepEqual(calls.at(-1)?.params.slice(2, 4).concat(calls.at(-1)?.params.slice(6, 10) ?? []), [COMMENT, null, null, null, null, null]);

      // A parent from another post (or a made-up id) is refused before any insert.
      const before = calls.length;
      assert.deepEqual(await addShareComment({ ...base, parentId: COMMENT, anchor: null }), { ok: false, error: "parent" });
      assert.deepEqual(await addShareComment({ ...base, parentId: "x' or 1=1", anchor: null }), { ok: false, error: "parent" });
      assert.equal(calls.slice(before).some((c) => /^insert/.test(c.sql)), false);
    },
  );
  await withPool([{ match: /insert into socialapp\.post_share_comments/, reply: () => [] }], async () => {
    assert.deepEqual(await addShareComment({ ...base, parentId: null, anchor: null }), { ok: false, error: "full" });
  });
  await withPool([{ match: /post_share_comments/, reply: missing }], async () => {
    assert.deepEqual(await addShareComment({ ...base, parentId: null, anchor: null }), { ok: false, error: "failed" });
  });
});

test("listShareComments maps rows to the public shape and is empty before the migration", async () => {
  const created = new Date("2026-12-17T09:00:00Z");
  await withPool(
    [
      {
        match: /from socialapp\.post_share_comments where post_id = \$1/,
        reply: () => [
          { id: COMMENT, parent_id: null, author_name: "Asha", is_team: false, body: "Fix", anchor_target: "main", anchor_start: 1, anchor_end: 3, anchor_quote: "ai", resolved_at: created, created_at: created },
          { id: REPLY, parent_id: COMMENT, author_name: "Sam", is_team: true, body: "Done", anchor_target: null, anchor_start: null, anchor_end: null, anchor_quote: null, resolved_at: null, created_at: created },
        ],
      },
    ],
    async () => {
      assert.deepEqual(await listShareComments(POST), [
        { id: COMMENT, parentId: null, authorName: "Asha", isTeam: false, body: "Fix", anchor: { target: "main", start: 1, end: 3, quote: "ai" }, resolved: true, createdAt: created.toISOString() },
        { id: REPLY, parentId: COMMENT, authorName: "Sam", isTeam: true, body: "Done", anchor: null, resolved: false, createdAt: created.toISOString() },
      ]);
    },
  );
  await withPool([{ match: /post_share_comments/, reply: missing }], async () => {
    assert.deepEqual(await listShareComments(POST), []);
  });
});

test("resolve and delete are scoped to the post and ignore malformed ids", async () => {
  await withPool(
    [
      { match: /update socialapp\.post_share_comments/, reply: (p) => (p[1] === POST ? [{ id: COMMENT }] : []) },
      { match: /delete from socialapp\.post_share_comments/, reply: (p) => (p[1] === POST ? [{ id: COMMENT }] : []) },
    ],
    async (calls) => {
      assert.equal(await setShareCommentResolved(POST, "nope", true, MEMBER), false);
      assert.equal(await deleteShareComment(POST, "nope"), false);
      assert.equal(calls.length, 0);
      assert.equal(await setShareCommentResolved(POST, COMMENT, true, MEMBER), true);
      assert.deepEqual(calls[0].params, [COMMENT, POST, true, MEMBER]);
      assert.match(calls[0].sql, /where id = \$1 and post_id = \$2 and parent_id is null/);
      assert.equal(await setShareCommentResolved(OTHER, COMMENT, true, MEMBER), false);
      assert.equal(await deleteShareComment(POST, COMMENT), true);
      assert.equal(await deleteShareComment(OTHER, COMMENT), false);
    },
  );
});

test("onShareComment is a no-op hook for now", async () => {
  assert.equal(await onShareComment({ ownerUserId: OWNER, postId: POST, commentId: COMMENT, authorName: "Asha", excerpt: "Hi" }), undefined);
});
