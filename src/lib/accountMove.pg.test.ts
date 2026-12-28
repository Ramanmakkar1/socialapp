// Bringing a social account from one Poskoo account to another, against a real throwaway Postgres
// (setup: src/lib/threadsRetry.pg.test.ts). Skipped unless POSKOO_TEST_PG is set.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { findAccountIdsByMetaUser } from "./accountData.ts";
import { takenByHint } from "./accountMove.ts";
import { getPool } from "./db.ts";
import { saveNetworkAccount } from "./networks/store.ts";

const url = process.env.POSKOO_TEST_PG ?? "";
const usable = /^postgres(ql)?:\/\/\/poskoo_test\?host=\//.test(url);
const opts = { skip: usable ? false : "POSKOO_TEST_PG is not set" };

before(() => {
  if (!usable) return;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_SSL = "false";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
});
after(async () => {
  if (usable) await getPool().end();
});

async function person(): Promise<string> {
  const id = randomUUID();
  await getPool().query("insert into users (id, email, password_hash) values ($1, $2, 'x')", [id, `${id}@example.test`]);
  return id;
}
const connect = (user: string, ext: string, move = false) =>
  saveNetworkAccount(user, "tiktok", { externalId: ext, username: "shop", tokens: { accessToken: "synthetic" }, scopes: [] }, move);
async function rows(user: string) {
  const r = await getPool().query("select id, external_id, status, access_token_enc is not null as token from social_accounts where user_id=$1 order by created_at", [user]);
  return r.rows as { id: string; external_id: string; status: string; token: boolean }[];
}

test("pg: an account in use elsewhere needs the person's choice, then moves; STOP lists follow and nothing pending is sent", opts, async () => {
  const db = getPool();
  const [a, b, ext] = [await person(), await person(), `tt-${randomUUID()}`];
  assert.equal(await connect(a, ext), "ok");
  const old = (await rows(a))[0];
  await db.query("insert into dm_opt_outs (social_account_id, recipient_external_id, keyword) values ($1, 'fan-1', 'STOP')", [old.id]);

  assert.equal(await connect(b, ext), "taken");
  assert.equal((await rows(a))[0].status, "active", "asking changes nothing");
  assert.match((await takenByHint("tiktok", ext)) ?? "", /^..•••@example\.test$/);

  assert.equal(await connect(b, ext, true), "ok");
  const [mine] = await rows(b);
  const [theirs] = await rows(a);
  assert.deepEqual([mine.external_id, mine.status, mine.token], [ext, "active", true]);
  assert.deepEqual([theirs.id, theirs.external_id, theirs.status, theirs.token], [old.id, `${ext}#moved-${old.id}`, "disconnected", false]);
  const stop = await db.query("select recipient_external_id from dm_opt_outs where social_account_id=$1", [mine.id]);
  assert.deepEqual(stop.rows, [{ recipient_external_id: "fan-1" }]);
});

test("pg: a disconnected account elsewhere never blocks, and moving back revives the old row", opts, async () => {
  const db = getPool();
  const [a, b, ext] = [await person(), await person(), `tt-${randomUUID()}`];
  await connect(a, ext);
  const [old] = await rows(a);
  await db.query("update social_accounts set status='disconnected' where id=$1", [old.id]);
  assert.equal(await connect(b, ext), "ok");
  assert.equal(await connect(a, ext), "taken");
  assert.equal(await connect(a, ext, true), "ok");
  const back = await rows(a);
  assert.equal(back.length, 1);
  assert.deepEqual([back[0].id, back[0].external_id, back[0].status], [old.id, ext, "active"]);
  assert.equal((await rows(b))[0].status, "disconnected");
});

test("pg: two people moving the same account at once: one row is active", opts, async () => {
  const [a, b, c, ext] = [await person(), await person(), await person(), `tt-${randomUUID()}`];
  await connect(a, ext);
  await Promise.allSettled([connect(b, ext, true), connect(c, ext, true)]);
  const live = await getPool().query("select count(*)::int as n from social_accounts where external_id=$1 and status='active'", [ext]);
  assert.equal(live.rows[0].n, 1);
});

test("pg: Meta's data-deletion request also finds the moved row", opts, async () => {
  const [a, ext] = [await person(), `ig-${randomUUID()}`];
  const r = await getPool().query("insert into social_accounts (user_id, platform, external_id, status) values ($1, 'instagram', $2 || '#moved-x', 'disconnected') returning id", [a, ext]);
  assert.deepEqual(await findAccountIdsByMetaUser(ext), [r.rows[0].id]);
});
