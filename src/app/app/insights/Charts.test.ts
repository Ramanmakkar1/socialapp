import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// CSS modules only exist in the Next build: serve a stub where styles.foo === "foo".
createRequire(import.meta.url).extensions[".css"] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => (key === "__esModule" ? false : key) });
};

const series = [
  { day: "2026-11-05", followers: null },
  { day: "2026-11-06", followers: null },
  { day: "2026-11-07", followers: 5000 },
  { day: "2026-11-08", followers: 5010 },
  { day: "2026-11-09", followers: 5005 },
];

test("GrowthChart leaves unknown days out of the line, scale and label", async () => {
  const { GrowthChart } = await import("./Charts.tsx");
  const html = renderToStaticMarkup(createElement(GrowthChart, { series }));
  const paths = [...html.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 2);
  for (const d of paths) assert.match(d, /^M50\.00,/); // third of five days
  assert.match(paths[0], /L100\.00,100 L50\.00,100 Z$/);
  assert.doesNotMatch(html, /NaN|>0</);
  assert.match(html, /aria-label="Followers from 5,000 on Nov 7 to 5,005 on Nov 9"/);
  assert.equal(html.match(/<td>No data<\/td>/g)?.length, 2);
  assert.match(html, /<span[^>]*>Nov 5<\/span>/); // the axis still covers the whole period
});

test("GrowthChart draws a real zero and renders nothing when no day is known", async () => {
  const { GrowthChart } = await import("./Charts.tsx");
  const zero = renderToStaticMarkup(createElement(GrowthChart, { series: [{ day: "2026-11-08", followers: 0 }] }));
  assert.match(zero, /<td>0<\/td>/);
  assert.equal(renderToStaticMarkup(createElement(GrowthChart, { series: series.slice(0, 2) })), "");
});

test("growthTip separates unknown from zero", async () => {
  const { growthTip } = await import("./Charts.tsx");
  assert.deepEqual(growthTip(series[0]), { value: null, label: "No follower data", day: "Nov 5" });
  assert.deepEqual(growthTip({ day: "2026-11-08", followers: 0 }), { value: "0", label: "followers", day: "Nov 8" });
});
