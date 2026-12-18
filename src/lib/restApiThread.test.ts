import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./restApi.ts";
import { repeatField, shortenLinksField, threadField } from "./restApiOps.ts";
import { REST_API_SPEC } from "./restApiSpec.ts";
import { MCP_TOOLS, callMcpTool } from "./mcp.ts";
import { repeatInputError } from "./repeatPosts.ts";
import { threadInputError } from "./threadParts.ts";

const U1 = "11111111-1111-4111-8111-111111111111";

function refused(run: () => unknown, message: RegExp) {
  assert.throws(run, (err: unknown) => err instanceof ApiError && err.status === 400 && message.test(err.message));
}

test("REST thread: not sent / removed / parts; a bad part is a 400 that names it", () => {
  assert.equal(threadField({}), undefined);
  assert.deepEqual(threadField({ thread: null }), []);
  assert.deepEqual(threadField({ thread: [] }), []);
  assert.deepEqual(threadField({ thread: ["two", { text: "three", delayMinutes: 5 }] }), ["two", { text: "three", delayMinutes: 5 }]);
  refused(() => threadField({ thread: "two" }), /thread must be a list/);
  refused(() => threadField({ thread: [{ text: "" }] }), /thread\[0\]\.text is required/);
  refused(() => threadField({ thread: ["ok", { text: "x", delayMinutes: 1.5 }] }), /thread\[1\]\.delayMinutes/);
  refused(() => threadField({ thread: ["ok", { text: "x", delayMinutes: 10081 }] }), /thread\[1\]\.delayMinutes/);
  refused(() => threadField({ thread: Array.from({ length: 26 }, () => "x") }), /up to 25 parts/);
  assert.equal(threadInputError([{ text: "x", media: ["https://a.example/1.jpg"] }]), null);
  assert.match(threadInputError([{ text: "x", media: "https://a.example/1.jpg" }]) ?? "", /thread\[0\]\.media/);
});

test("REST repeat and shortenLinks: strict input, null switches them off", () => {
  assert.equal(repeatField({}), undefined);
  assert.equal(repeatField({ repeat: null }), null);
  assert.deepEqual(repeatField({ repeat: { every: "week", interval: 2, count: 4 } }), { every: "week", interval: 2, until: null, count: 4 });
  assert.deepEqual(repeatField({ repeat: { every: "month", until: "2027-06-30" } }), { every: "month", interval: 1, until: "2027-06-30", count: null });
  refused(() => repeatField({ repeat: "weekly" }), /repeat must be an object/);
  refused(() => repeatField({ repeat: { every: "year" } }), /repeat\.every/);
  refused(() => repeatField({ repeat: { every: "day", interval: 13 } }), /repeat\.interval/);
  refused(() => repeatField({ repeat: { every: "day", count: 1 } }), /repeat\.count/);
  refused(() => repeatField({ repeat: { every: "day", until: "31/01/2027" } }), /repeat\.until/);
  assert.equal(repeatInputError({ every: "day", until: "2027-01-31", count: 3 }), "repeat takes until or count, not both.");
  assert.equal(shortenLinksField({}), undefined);
  assert.equal(shortenLinksField({ shortenLinks: null }), null);
  assert.equal(shortenLinksField({ shortenLinks: true }), true);
  refused(() => shortenLinksField({ shortenLinks: "yes" }), /shortenLinks must be/);
});

test("OpenAPI: thread, repeat and shortenLinks are documented on create / update and on the post", () => {
  const spec = REST_API_SPEC as unknown as {
    paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: { properties: Record<string, unknown> } }> } }>>;
    components: { schemas: Record<string, { properties: Record<string, unknown> }> };
  };
  for (const [path, method] of [["/posts", "post"], ["/posts/{id}", "patch"]] as const) {
    const props = spec.paths[path][method].requestBody!.content["application/json"].schema.properties;
    for (const key of ["thread", "repeat", "shortenLinks"]) assert.ok(props[key], `${method} ${path}: ${key}`);
  }
  for (const key of ["thread", "repeat", "repeatOf", "shortenLinks"]) assert.ok(spec.components.schemas.PostBase.properties[key], `PostBase.${key}`);
  assert.ok(spec.components.schemas.PostTarget.properties.threadParts);
});

test("MCP create_post / update_post: thread and repeat are in the schema and checked before anything is saved", async () => {
  for (const name of ["create_post", "update_post"]) {
    const props = (MCP_TOOLS.find((t) => t.name === name)!.inputSchema as { properties: Record<string, unknown> }).properties;
    for (const key of ["thread", "repeat", "shortenLinks"]) assert.ok(props[key], `${name}: ${key}`);
  }
  const bad = async (args: Record<string, unknown>) => {
    const res = await callMcpTool("create_post", { caption: "Hello", channels: ["bluesky"], ...args }, U1, { canPublish: true });
    return JSON.parse(res.content[0].text) as { error?: string };
  };
  assert.match((await bad({ thread: [{ text: "" }] })).error ?? "", /thread\[0\]\.text is required/);
  assert.match((await bad({ repeat: { every: "hour" } })).error ?? "", /repeat\.every/);
  assert.match((await bad({ shortenLinks: "yes" })).error ?? "", /shortenLinks/);
});
