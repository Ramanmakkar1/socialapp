// Which dm_queue rows the numbers count: automated DMs, comments, and clicks on DM links.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("automated-DM counts leave out manual replies and the STOP / START confirmation everywhere", () => {
  assert.match(source("./sender.ts"), /kind not in \('manual_reply', '\$\{OPT_OUT_CONFIRM_KIND\}'\)/);
  for (const file of ["./stats.ts", "./adminUsers.ts", "../app/app/layout.tsx"]) {
    assert.match(source(file), /status ?= ?'sent' and kind not in \('manual_reply', 'opt_out_confirm'\)/, file);
  }
});

test("comment times come from comments only, and DM clicks from automation links only", () => {
  for (const file of ["./stats.ts", "../app/app/insights/commentTimes.ts"]) {
    assert.match(source(file), /comment_id is not null and kind <> 'manual_reply' and created_at/, file);
  }
  assert.match(source("../app/app/insights/DmAnalytics.tsx"), /s\.user_id=\$1 and s\.rule_id is not null and c\.clicked_at/);
});
