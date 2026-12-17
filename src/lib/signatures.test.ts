import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool, type FakeHandler } from "../test-utils/fakePool.ts";
import { SIGNATURE_LIMIT, SIGNATURE_MAX_CHARS, appendSignature, autoSignature, cleanSignatureInput, signaturePreview } from "./signatures.ts";
import { createSignature, deleteSignature, listSignatures, setAutoSignature, updateSignature } from "./signatureStore.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const SIG = "22222222-2222-4222-8222-222222222222";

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

test("cleanSignatureInput: trims, normalises line endings, enforces the limits", () => {
  assert.deepEqual(cleanSignatureInput({ name: "  Shop   link ", content: "\r\n\r\nThanks!  \r\nexample.com/shop\n\n" }), {
    ok: true,
    name: "Shop link",
    content: "Thanks!\nexample.com/shop",
  });
  assert.equal(cleanSignatureInput({ name: "", content: "x" }).ok, false);
  assert.equal(cleanSignatureInput({ name: "a".repeat(81), content: "x" }).ok, false);
  assert.equal(cleanSignatureInput({ name: "n", content: "   \n " }).ok, false);
  assert.equal(cleanSignatureInput({ name: "n", content: "x".repeat(SIGNATURE_MAX_CHARS) }).ok, true);
  const tooLong = cleanSignatureInput({ name: "n", content: "x".repeat(SIGNATURE_MAX_CHARS + 1) });
  assert.deepEqual(tooLong, { ok: false, error: "A signature can be up to 2,000 characters." });
  assert.equal(cleanSignatureInput({ name: 5, content: null }).ok, false);
});

test("appendSignature: goes at the end after one blank line, and never twice", () => {
  assert.equal(appendSignature("", "Bye\nexample.com"), "Bye\nexample.com");
  assert.equal(appendSignature("Hello", "Bye"), "Hello\n\nBye");
  assert.equal(appendSignature("Hello\n\n  ", "Bye"), "Hello\n\nBye");
  const once = appendSignature("Hello", "Bye\nexample.com");
  assert.equal(appendSignature(once, "Bye\nexample.com"), once);
  assert.equal(appendSignature(`${once}\n`, "Bye\r\nexample.com  "), `${once}\n`);
  // A different signature is still added.
  assert.equal(appendSignature(once, "Other"), `${once}\n\nOther`);
  // A signature that starts with "#" must not get the hashtag helper's leading space.
  assert.equal(appendSignature("Hello", "#poskoo #social"), "Hello\n\n#poskoo #social");
  assert.equal(appendSignature("Hello", "   "), "Hello");
});

test("autoSignature / signaturePreview", () => {
  const list = [
    { id: "a", name: "A", content: "one", auto_add: false },
    { id: "b", name: "B", content: "two", auto_add: true },
  ];
  assert.equal(autoSignature(list)?.id, "b");
  assert.equal(autoSignature([list[0]]), null);
  assert.equal(signaturePreview("a\n\nb   c"), "a b c");
  assert.equal(signaturePreview("x".repeat(200), 10).length, 10);
});

test("listSignatures: scoped to the workspace owner; empty before migration 058", async () => {
  const rows = [{ id: SIG, name: "A", content: "one", auto_add: true }];
  await withPool([{ match: /^select id, name, content, auto_add from socialapp\.signatures where user_id = \$1/, reply: (params) => (assert.deepEqual(params, [USER]), rows) }], async () => {
    assert.deepEqual(await listSignatures(USER), rows);
  });
  await withPool([{ match: /socialapp\.signatures/, reply: () => { throw pgError("42P01"); } }], async () => {
    assert.deepEqual(await listSignatures(USER), []);
  });
});

test("createSignature: validates, clears the old auto-add first, respects the limit", async () => {
  await withPool([], async (calls) => {
    assert.equal((await createSignature(USER, { name: "", content: "x" })).ok, false);
    assert.equal(calls.length, 0);
  });
  await withPool(
    [
      { match: /^select count/, reply: () => [{ n: 2 }] },
      { match: /^update socialapp\.signatures set auto_add = false/, reply: () => [] },
      { match: /^insert into socialapp\.signatures/, reply: () => [] },
    ],
    async (calls) => {
      assert.deepEqual(await createSignature(USER, { name: " Sign off ", content: "Bye\r\n", autoAdd: true }), { ok: true });
      assert.deepEqual(calls.map((c) => c.sql.split(" ")[0]), ["select", "update", "insert"]);
      assert.deepEqual(calls[2].params, [USER, "Sign off", "Bye", true]);
    },
  );
  await withPool([{ match: /^select count/, reply: () => [{ n: SIGNATURE_LIMIT }] }], async (calls) => {
    const r = await createSignature(USER, { name: "n", content: "c" });
    assert.equal(r.ok, false);
    assert.equal(calls.length, 1);
  });
  await withPool([{ match: /socialapp\.signatures/, reply: () => { throw pgError("42P01"); } }], async () => {
    const r = await createSignature(USER, { name: "n", content: "c" });
    assert.equal(r.ok, false);
    assert.match(r.ok ? "" : r.error, /not available/);
  });
});

test("updateSignature / deleteSignature: only rows of this workspace, bad ids never reach the database", async () => {
  await withPool([], async (calls) => {
    assert.equal((await updateSignature(USER, "nope", { name: "n", content: "c" })).ok, false);
    assert.equal((await deleteSignature(USER, "1; drop table")).ok, false);
    assert.equal(calls.length, 0);
  });
  await withPool(
    [
      { match: /^update socialapp\.signatures set name/, reply: (params) => (params[1] === USER ? [{ id: SIG }] : []) },
      { match: /^delete from socialapp\.signatures where id = \$1 and user_id = \$2/, reply: () => [] },
    ],
    async () => {
      assert.deepEqual(await updateSignature(USER, SIG, { name: "n", content: "c" }), { ok: true });
      assert.equal((await deleteSignature(USER, SIG)).ok, false);
    },
  );
});

test("setAutoSignature: switches the others off before switching one on", async () => {
  await withPool(
    [
      { match: /^select id from socialapp\.signatures where id = \$1 and user_id = \$2/, reply: () => [{ id: SIG }] },
      { match: /^update socialapp\.signatures set auto_add = false/, reply: () => [] },
      { match: /^update socialapp\.signatures set auto_add = \$3/, reply: () => [] },
    ],
    async (calls) => {
      assert.deepEqual(await setAutoSignature(USER, SIG, true), { ok: true });
      assert.equal(calls.length, 3);
      assert.match(calls[1].sql, /auto_add = false/);
      assert.deepEqual(calls[2].params, [SIG, USER, true]);
      calls.length = 0;
      assert.deepEqual(await setAutoSignature(USER, SIG, false), { ok: true });
      assert.equal(calls.length, 2);
      assert.deepEqual(calls[1].params, [SIG, USER, false]);
    },
  );
  await withPool([{ match: /^select id from socialapp\.signatures/, reply: () => [] }], async (calls) => {
    assert.equal((await setAutoSignature(USER, SIG, true)).ok, false);
    assert.equal(calls.length, 1);
  });
});
