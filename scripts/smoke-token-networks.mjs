// Opt-in live smoke test for the token / fediverse networks. Read-only: it only runs each network's
// connect check (the same call the Connect dialog makes) and, when given a post id, reads its stats.
// It never publishes. Credentials come from SMOKE_* env vars only and are never printed.
//
//   npx tsx scripts/smoke-token-networks.mjs
//
// Per token network: SMOKE_<NETWORK>_<FIELD> for each field in src/lib/networks/tokenNetworks.ts,
// e.g. SMOKE_TELEGRAM_TOKEN + SMOKE_TELEGRAM_CHAT, SMOKE_MISSKEY_INSTANCE + SMOKE_MISSKEY_TOKEN.
// A network runs only when all its required fields are set. Note: Matrix connect joins the room.
// Bluesky: SMOKE_BLUESKY_HANDLE + SMOKE_BLUESKY_APP_PASSWORD (+ SMOKE_BLUESKY_POST_URI for stats).
// Mastodon: SMOKE_MASTODON_INSTANCE + SMOKE_MASTODON_TOKEN (+ SMOKE_MASTODON_STATUS_ID for stats).
import { TOKEN_NETWORK_IDS, TOKEN_NETWORKS } from "../src/lib/networks/tokenNetworks.ts";
import { connectTokenNetwork } from "../src/lib/networks/tokenConnect.ts";
import { blueskyInsights, createBlueskySession } from "../src/lib/networks/bluesky.ts";
import { mastodonInsights, verifyMastodonCredentials } from "../src/lib/networks/mastodon.ts";

const env = (name) => (process.env[name] ?? "").trim();
const results = [];

async function run(name, fn) {
  try {
    results.push([name, "ok", await fn()]);
  } catch (err) {
    // Connect errors are the user-facing, already redacted messages.
    results.push([name, "FAIL", err instanceof Error ? err.message : String(err)]);
  }
}

for (const id of TOKEN_NETWORK_IDS) {
  const fields = {};
  let missing = false;
  for (const f of TOKEN_NETWORKS[id].fields) {
    const v = env(`SMOKE_${id.toUpperCase()}_${f.name.toUpperCase()}`);
    if (!v && !f.optional) missing = true;
    fields[f.name] = v;
  }
  if (missing) continue;
  await run(id, async () => `connected as ${(await connectTokenNetwork(id, fields)).username}`);
}

if (env("SMOKE_BLUESKY_HANDLE") && env("SMOKE_BLUESKY_APP_PASSWORD")) {
  await run("bluesky", async () => {
    const s = await createBlueskySession(env("SMOKE_BLUESKY_HANDLE"), env("SMOKE_BLUESKY_APP_PASSWORD"));
    const uri = env("SMOKE_BLUESKY_POST_URI");
    const stats = uri ? await blueskyInsights({ accessToken: s.accessJwt, meta: {} }, uri) : null;
    return `session for ${s.handle} on ${s.service}${uri ? `; stats ${JSON.stringify(stats)}` : ""}`;
  });
}

if (env("SMOKE_MASTODON_INSTANCE") && env("SMOKE_MASTODON_TOKEN")) {
  await run("mastodon", async () => {
    const instance = env("SMOKE_MASTODON_INSTANCE");
    const p = await verifyMastodonCredentials(instance, env("SMOKE_MASTODON_TOKEN"));
    const id = env("SMOKE_MASTODON_STATUS_ID");
    const stats = id ? await mastodonInsights({ accessToken: env("SMOKE_MASTODON_TOKEN"), meta: { instance } }, id) : null;
    return `@${p.acct}${id ? `; stats ${JSON.stringify(stats)}` : ""}`;
  });
}

if (results.length === 0) {
  console.log("No SMOKE_* credentials set: nothing to check. See the header of this file.");
} else {
  for (const [name, state, detail] of results) console.log(`${state.padEnd(4)} ${name.padEnd(12)} ${detail}`);
  if (results.some((r) => r[1] === "FAIL")) process.exitCode = 1;
}
