import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAN_LIMITS, accountConnectAllowed, autoDmLimitReached, autoDmLimitWithBonus, autoPostFeedAllowed, isTopPlan, upgradeHint, webhookEndpointAllowed } from "./planLimits.ts";
import { PLAN_MEDIA_LIMITS, libraryStorageLabel } from "./mediaLimits.ts";
import { PLAN_FEATURES, planHasFeature, type PlanFeature } from "./planFeatures.ts";
import { PLANS } from "./plans.ts";
import { trendWatchLimit } from "./trends.ts";

test("Admin has no limits, every feature, and is never sold", () => {
  assert.equal(accountConnectAllowed({ alreadyConnected: false, connectedCount: 5_000, limit: PLAN_LIMITS.Admin.socialAccounts }), true);
  assert.equal(PLAN_LIMITS.Admin.scheduledPostsPerMonth, null);
  assert.equal(autoDmLimitReached(9_999_999, autoDmLimitWithBonus("Admin", 500)), false);
  assert.equal(webhookEndpointAllowed(5_000, "Admin"), true);
  assert.equal(autoPostFeedAllowed(5_000, "Admin"), true);
  assert.equal(trendWatchLimit("Admin"), Infinity);
  assert.equal(PLAN_MEDIA_LIMITS.Admin.libraryBytes, Infinity);
  assert.match(libraryStorageLabel(5_000_000, "Admin"), /no limit/);
  for (const f of Object.keys(PLAN_FEATURES) as PlanFeature[]) assert.equal(planHasFeature("Admin", f), true);
  assert.equal(upgradeHint("Admin"), "");
  assert.equal(isTopPlan("Admin"), true);
  assert.ok(!PLANS.some((p) => p.name === "Admin"));
});
