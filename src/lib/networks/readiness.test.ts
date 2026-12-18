// "Coming soon" / "Awaiting approval" vs ready for every OAuth app network, per env combination:
// a channel is ready only with ALL of its keys (blank values don't count), and the status pill in
// the Connect dialog follows (src/lib/channelStatus.ts, wired in src/app/app/layout.tsx).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { channelStatus, COMING_CHANNELS, type ComingChannel } from "../channelStatus.ts";
import { linkedinConfig } from "./linkedin.ts";
import { networkAvailability, NETWORKS } from "./registry.ts";

const KEYS: Record<Exclude<ComingChannel, "linkedin_pages">, string[]> = {
  tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
  pinterest: ["PINTEREST_APP_ID", "PINTEREST_APP_SECRET"],
  x: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
  gbp: ["GBP_CLIENT_ID", "GBP_CLIENT_SECRET"],
  tumblr: ["TUMBLR_CLIENT_ID", "TUMBLR_CLIENT_SECRET"],
  wpcom: ["WPCOM_CLIENT_ID", "WPCOM_CLIENT_SECRET"],
  plurk: ["PLURK_APP_KEY", "PLURK_APP_SECRET"],
  twitch: ["TWITCH_CLIENT_ID", "TWITCH_CLIENT_SECRET"],
  farcaster: ["NEYNAR_API_KEY", "NEYNAR_CLIENT_ID"],
  reddit: ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"],
  dribbble: ["DRIBBBLE_CLIENT_ID", "DRIBBBLE_CLIENT_SECRET"],
  vk: ["VK_CLIENT_ID"],
  kick: ["KICK_CLIENT_ID", "KICK_CLIENT_SECRET"],
  whop: ["WHOP_CLIENT_ID"],
  mewe: ["MEWE_APP_ID", "MEWE_API_KEY"],
  tiktok_business: ["TIKTOK_BUSINESS_CLIENT_ID", "TIKTOK_BUSINESS_CLIENT_SECRET"],
};
const EXTRA = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GBP_ENABLED", "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET", "LINKEDIN_PAGES_ENABLED", "LINKEDIN_COMPANY_PAGES"];
const ALL = [...new Set([...Object.values(KEYS).flat(), ...EXTRA])];
const saved = Object.fromEntries(ALL.map((k) => [k, process.env[k]]));

function setEnv(values: Record<string, string>) {
  for (const k of ALL) delete process.env[k];
  Object.assign(process.env, values);
}

afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

test("every coming channel is ready only with all of its keys; one missing or blank key keeps it off", () => {
  for (const [id, keys] of Object.entries(KEYS) as [Exclude<ComingChannel, "linkedin_pages">, string[]][]) {
    setEnv(Object.fromEntries(keys.map((k) => [k, "value"])));
    assert.equal(NETWORKS[id].configured(), true, `${id} with all keys`);
    assert.equal(channelStatus(id, NETWORKS[id].configured()).state, "ready", id);

    for (const missing of keys) {
      setEnv(Object.fromEntries(keys.filter((k) => k !== missing).map((k) => [k, "value"])));
      assert.equal(NETWORKS[id].configured(), false, `${id} without ${missing}`);
      const s = channelStatus(id, false);
      assert.notEqual(s.state, "ready");
      assert.ok(s.pill.length > 0, `${id} shows a pill`);

      setEnv(Object.fromEntries(keys.map((k) => [k, k === missing ? "   " : "value"])));
      assert.equal(NETWORKS[id].configured(), false, `${id} with a blank ${missing}`);
    }
  }
});

test("empty env: every coming channel shows Awaiting approval or Not available yet", () => {
  setEnv({});
  const avail = networkAvailability();
  for (const id of COMING_CHANNELS) {
    const configured = id === "linkedin_pages" ? Boolean(avail.linkedin) && linkedinConfig().companyPages : Boolean(avail[id]);
    assert.equal(configured, false, id);
    const s = channelStatus(id, configured);
    assert.ok(s.state === "awaiting" || s.state === "soon", id);
    assert.match(s.pill, /^(Awaiting .+ approval|Not available yet)$/);
  }
  // Token networks and the reminder channels need no server keys.
  assert.equal(avail.bluesky, true);
  assert.equal(avail.mastodon, true);
  assert.equal(avail.telegram, true);
});

test("Business Profile: own client, or the Google sign-in client only with GBP_ENABLED=1", () => {
  setEnv({ GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s" });
  assert.equal(NETWORKS.gbp.configured(), false, "sign-in keys alone don't switch GBP on");
  setEnv({ GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", GBP_ENABLED: "1" });
  assert.equal(NETWORKS.gbp.configured(), true);
  setEnv({ GBP_ENABLED: "1" });
  assert.equal(NETWORKS.gbp.configured(), false, "the switch without any client stays off");
});

test("LinkedIn Pages: needs LinkedIn keys AND the Pages switch", () => {
  const pagesReady = () => Boolean(networkAvailability().linkedin) && linkedinConfig().companyPages;
  setEnv({ LINKEDIN_PAGES_ENABLED: "1" });
  assert.equal(pagesReady(), false);
  setEnv({ LINKEDIN_CLIENT_ID: "a", LINKEDIN_CLIENT_SECRET: "b" });
  assert.equal(pagesReady(), false);
  assert.equal(channelStatus("linkedin_pages", pagesReady()).pill, "Awaiting LinkedIn approval");
  setEnv({ LINKEDIN_CLIENT_ID: "a", LINKEDIN_CLIENT_SECRET: "b", LINKEDIN_PAGES_ENABLED: "true" });
  assert.equal(pagesReady(), true);
  setEnv({ LINKEDIN_CLIENT_ID: "a", LINKEDIN_CLIENT_SECRET: "b", LINKEDIN_COMPANY_PAGES: "1" });
  assert.equal(pagesReady(), true);
});

test("an override can say 'awaiting' for a configured channel, but never makes an unconfigured one ready", () => {
  setEnv({});
  for (const id of COMING_CHANNELS) {
    assert.notEqual(channelStatus(id, false, "ready").state, "ready", id);
    assert.equal(channelStatus(id, true, "awaiting").state, "awaiting", id);
  }
});
