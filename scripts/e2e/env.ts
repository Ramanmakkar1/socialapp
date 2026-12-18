// WP6 e2e harness: environment + safety guard. Loads .env.local (for TOKEN_ENCRYPTION_KEY; never
// printed) and pins the database to the local throwaway DB. Refuses to run against anything else.
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export const LOCAL_DB = "postgres://poskoo@127.0.0.1:55440/poskoo_parity";
export const E2E_EMAIL = "e2e-wp6@poskoo.test";

const envFile = resolve(process.cwd(), ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Always the local DB, whatever .env.local says. Override only with another 127.0.0.1:55440 URL.
const url = process.env.E2E_DATABASE_URL ?? LOCAL_DB;
if (!/^postgres:\/\/[^@]*@127\.0\.0\.1:55440\//.test(url)) {
  console.error("e2e: refusing to run: the database must be the local 127.0.0.1:55440 throwaway DB");
  process.exit(2);
}
process.env.DATABASE_URL = url;
process.env.DATABASE_SSL = "false";
if (!process.env.TOKEN_ENCRYPTION_KEY) {
  console.error("e2e: TOKEN_ENCRYPTION_KEY missing (expected in .env.local)");
  process.exit(2);
}
// No outgoing mail / webhooks from e2e runs.
delete process.env.SMTP_URL;
delete process.env.SMTP_HOST;
// Farcaster posts through the server's Neynar key; a fake one is enough for the mocked API.
process.env.NEYNAR_API_KEY ||= "e2e-neynar-key";
// Failure alerts are "sent" to the dev log when SMTP is off: keep them out of the e2e report.
const info = console.info.bind(console);
console.info = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].trimStart().startsWith("[email")) return;
  info(...args);
};
// The crash-recovery scenario recovers every seeded post on purpose: one line per post is noise here.
const error = console.error.bind(console);
console.error = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].startsWith("publisher: recovered interrupted publish")) return;
  error(...args);
};
