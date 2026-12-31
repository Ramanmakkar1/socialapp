import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { RELATED_PATHS, relatedPagesFor } from "./relatedPages.ts";

test("related pages exist, never link to themselves and never repeat", () => {
  for (const path of RELATED_PATHS) {
    assert.ok(existsSync(`src/app${path}/page.tsx`), path);
    const hrefs = relatedPagesFor(path).map((r) => r.href);
    assert.ok(!hrefs.includes(path), path);
    assert.equal(new Set(hrefs).size, hrefs.length, path);
  }
  assert.deepEqual(relatedPagesFor("/pricing"), []);
  assert.deepEqual(relatedPagesFor(undefined), []);
});
