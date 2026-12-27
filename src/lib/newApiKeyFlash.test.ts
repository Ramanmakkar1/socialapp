import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { generateApiKey } from "./apiKeys.ts";
import { newApiKeyCookieOptions, readNewApiKey } from "./newApiKeyFlash.ts";

test("a new API key travels in a short-lived httpOnly cookie", () => {
  const o = newApiKeyCookieOptions(true);
  assert.deepEqual(o, { httpOnly: true, secure: true, sameSite: "strict", path: "/app/settings", maxAge: 60 });
  const key = generateApiKey();
  assert.equal(readNewApiKey(key), key);
  assert.equal(readNewApiKey(undefined), null);
  assert.equal(readNewApiKey("poskoo_<b>x</b>"), null);
});

test("the key is never put in, or read from, the Settings URL", () => {
  const actions = readFileSync(new URL("../app/app/settings/actions.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/app/settings/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(actions, /[?&]key=/);
  assert.doesNotMatch(page, /keyParam/);
});
