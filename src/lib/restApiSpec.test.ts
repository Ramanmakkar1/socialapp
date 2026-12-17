import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { REST_API_SPEC } from "./restApiSpec.ts";

const ROOT = path.join(process.cwd(), "src", "app", "api", "v1");

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

/** src/app/api/v1/posts/[id]/route.ts -> /posts/{id} */
function specPath(file: string): string {
  const rel = path.relative(ROOT, path.dirname(file)).split(path.sep).join("/");
  return `/${rel}`.replace(/\[([^\]]+)\]/g, "{$1}");
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const paths = REST_API_SPEC.paths as unknown as Record<string, Record<string, { operationId?: string; responses?: Record<string, unknown>; security?: readonly unknown[] }>>;

test("every route file under src/app/api/v1 has a matching path and methods in the OpenAPI spec", () => {
  const files = routeFiles(ROOT);
  assert.ok(files.length >= 10, "expected the v1 routes to be found");
  for (const file of files) {
    const p = specPath(file);
    assert.ok(paths[p], `${p} (${path.relative(process.cwd(), file)}) is missing from REST_API_SPEC.paths`);
    const source = readFileSync(file, "utf8");
    for (const method of METHODS) {
      const exported = new RegExp(`export (const|function|async function) ${method}\\b`).test(source);
      assert.equal(Boolean(paths[p][method.toLowerCase()]), exported, `${method} ${p}: route and spec disagree`);
    }
  }
});

test("every path in the spec has a route file", () => {
  const known = new Set(routeFiles(ROOT).map(specPath));
  for (const p of Object.keys(paths)) assert.ok(known.has(p), `${p} is in the spec but has no route file`);
});

test("spec basics: OpenAPI 3.1, bearer auth, unique operation ids, 401 + 429 on every authenticated operation", () => {
  assert.equal(REST_API_SPEC.openapi, "3.1.0");
  assert.equal(REST_API_SPEC.components.securitySchemes.apiKey.scheme, "bearer");
  const ids = new Set<string>();
  for (const [p, item] of Object.entries(paths)) {
    for (const [method, op] of Object.entries(item)) {
      assert.ok(op.operationId, `${method} ${p} needs an operationId`);
      assert.ok(!ids.has(op.operationId!), `duplicate operationId ${op.operationId}`);
      ids.add(op.operationId!);
      if (Array.isArray(op.security) && op.security.length === 0) continue; // public
      assert.ok(op.responses?.["401"], `${method} ${p} must document 401`);
      assert.ok(op.responses?.["429"], `${method} ${p} must document 429`);
    }
  }
});

test("every $ref in the spec resolves", () => {
  const schemas = REST_API_SPEC.components.schemas as Record<string, unknown>;
  const refs = JSON.stringify(REST_API_SPEC).match(/"#\/components\/schemas\/[A-Za-z]+"/g) ?? [];
  assert.ok(refs.length > 0);
  for (const r of refs) {
    const name = r.slice(1, -1).split("/").pop()!;
    assert.ok(schemas[name], `unresolved $ref ${r}`);
  }
});
