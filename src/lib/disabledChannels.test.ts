import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { enabledSql } from "./savePost.ts";

// A channel switched off in the channel menu (disabled_at, migration 080) must never be published to.
test("disabled channels: every query that picks a publishing account or checks readiness skips them", () => {
  assert.equal(enabledSql("social_accounts"), "(to_jsonb(social_accounts)->>'disabled_at') is null");
  const publisher = readFileSync(new URL("./publisher.ts", import.meta.url), "utf8");
  const picks = [...publisher.matchAll(/from socialapp\.(social_accounts|youtube_channels)\s+where user_id=\$1[^`]*status='active'[^`]*/g)].map((m) => m[0]);
  assert.equal(picks.length, 4, "instagram, facebook page, threads, youtube");
  for (const sql of picks) assert.match(sql, /\(to_jsonb\((social_accounts|youtube_channels)\)->>'disabled_at'\) is null/);
  const save = readFileSync(new URL("./savePost.ts", import.meta.url), "utf8");
  const ready = save.split("\n").filter((l) => l.includes("status='active'") && l.trim().startsWith('"select'));
  assert.equal(ready.length, 6);
  for (const sql of ready) assert.match(sql, /->>'disabled_at'\) is null/);
});
