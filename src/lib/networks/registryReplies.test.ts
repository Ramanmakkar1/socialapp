import assert from "node:assert/strict";
import { test } from "node:test";
import { NETWORKS } from "./registry.ts";
import { capabilitiesOf } from "./capabilities.ts";

test("WP2 wiring: thread networks have reply, insight networks have insights", () => {
  for (const id of ["bluesky", "mastodon", "pixelfed", "misskey", "nostr", "telegram", "matrix"] as const) {
    assert.equal(typeof NETWORKS[id].reply, "function", id);
    const c = capabilitiesOf(id);
    assert.ok(c.thread || c.comment, id);
  }
  for (const id of ["bluesky", "mastodon", "pixelfed", "misskey"] as const) {
    assert.equal(typeof NETWORKS[id].insights, "function", id);
    assert.ok(capabilitiesOf(id).insights, id);
  }
  for (const id of ["discord", "slack", "mattermost"] as const) assert.equal(NETWORKS[id].reply, undefined, id);
});
