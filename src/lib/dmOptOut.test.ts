import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakePool, installFakePool } from "../test-utils/fakePool.ts";
import { createDmWorld, rule, type WQueue } from "../test-utils/dmWorld.ts";
import { OPT_IN_CONFIRMATION, OPT_OUT_CONFIRMATION, OPTED_OUT_SKIP_ERROR, isAutomatedKind, optOutCommand } from "./dmOptOut.ts";

test("optOutCommand: STOP / UNSUBSCRIBE / STOPP / ARRET as the whole message, any case", () => {
  for (const t of ["STOP", "stop", " Stop! ", "unsubscribe", "UNSUBSCRIBE.", "stopp", "ARRET", "arrêt"]) {
    assert.equal(optOutCommand(t), "stop", t);
  }
  for (const t of ["START", "start", " Start "]) assert.equal(optOutCommand(t), "start", t);
  for (const t of ["please stop", "stop it", "don't stop", "", "starting", "link"]) assert.equal(optOutCommand(t), null, t);
  assert.equal(optOutCommand(null), null);
});

test("isAutomatedKind: everything but manual replies and the confirmation", () => {
  for (const k of ["comment_reply", "gated_link", "follow_nudge", "follow_check", "story_reply", "dm_keyword", "ai_reply"]) {
    assert.equal(isAutomatedKind(k), true, k);
  }
  assert.equal(isAutomatedKind("manual_reply"), false);
  assert.equal(isAutomatedKind("opt_out_confirm"), false);
});

const ACCOUNT = { id: "account-1", user_id: "owner", external_id: "ig-acct", status: "active", access_token_enc: "x", dm_cooldown_until: null };
const msg = (text: string, mid: string) => ({ accountExternalId: "ig-acct", senderId: "lead", text, mid });

function pendingRow(id: string, kind: string): WQueue {
  return {
    id, user_id: "owner", social_account_id: "account-1", rule_id: "rule-a", contact_id: "c1", comment_id: null,
    recipient_external_id: "lead", message: "auto", status: "pending", kind, attempts: 0, last_error: null,
    created_at: Date.now(), sent_at: null, next_attempt_at: Date.now(),
  };
}

test("processMessageEvents: STOP opts out once, skips pending automation, blocks keyword replies; START opts back in", async () => {
  const world = createDmWorld({
    accounts: [ACCOUNT],
    rules: [rule({ id: "rule-a", triggers: ["dm"], keywords: ["link"] })],
    queue: [pendingRow("q-link", "gated_link"), pendingRow("q-nudge", "follow_nudge")],
  });
  const { pool } = createFakePool(world.handlers);
  const restore = installFakePool(pool);
  try {
    const { processMessageEvents } = await import("./messages.ts");
    await processMessageEvents([msg("STOP", "m1")]);
    assert.equal(world.optOuts.length, 1);
    assert.equal(world.optOuts[0].recipient_external_id, "lead");
    for (const id of ["q-link", "q-nudge"]) {
      const row = world.queue.find((q) => q.id === id)!;
      assert.equal(row.status, "skipped");
      assert.equal(row.last_error, OPTED_OUT_SKIP_ERROR);
    }
    const confirms = () => world.queue.filter((q) => q.kind === "opt_out_confirm");
    assert.equal(confirms().length, 1);
    assert.equal(confirms()[0].message, OPT_OUT_CONFIRMATION);
    assert.ok(world.contacts.some((c) => c.external_id === "lead"), "contact row kept so Contacts shows the opt-out");

    // A second STOP does not send a second confirmation; a keyword DM queues nothing.
    await processMessageEvents([msg("unsubscribe", "m2"), msg("send me the link", "m3")]);
    assert.equal(confirms().length, 1);
    assert.equal(world.queue.filter((q) => q.kind === "dm_keyword").length, 0);

    // START opts back in (one confirmation), then the keyword works again.
    await processMessageEvents([msg("Start", "m4")]);
    assert.equal(world.optOuts.length, 0);
    assert.equal(confirms().length, 2);
    assert.equal(confirms()[1].message, OPT_IN_CONFIRMATION);
    await processMessageEvents([msg("link please", "m5")]);
    assert.equal(world.queue.filter((q) => q.kind === "dm_keyword").length, 1);

    // START when not opted out: nothing happens.
    await processMessageEvents([msg("START", "m6")]);
    assert.equal(confirms().length, 2);
  } finally {
    restore();
  }
});
