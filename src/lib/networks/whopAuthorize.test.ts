import test from "node:test";
import assert from "node:assert/strict";
import { whopAuthorizeUrl } from "@/lib/networks/moreApps";

test("Whop sign-in carries a nonce (Whop refuses the openid scope without one) and PKCE", () => {
  const q = new URL(whopAuthorizeUrl("state-1", "verifier-1")).searchParams;
  assert.ok(q.get("scope")?.split(" ").includes("openid"));
  assert.equal(q.get("nonce"), "state-1");
  assert.equal(q.get("state"), "state-1");
  assert.equal(q.get("code_challenge_method"), "S256");
});
