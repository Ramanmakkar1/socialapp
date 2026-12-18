// WP6 browser smoke helper (local throwaway DB only): gives the local login's seeded channels a fake
// encrypted token so the composer treats them as connected. `--undo` removes the tokens again.
//   npx tsx scripts/e2e/smoke-accounts.ts [--undo] [email]
import "./env";
import { encryptToken } from "@/lib/crypto";
import { getPool } from "@/lib/db";

async function main() {
  const undo = process.argv.includes("--undo");
  const email = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "local@poskoo.test";
  const token = undo ? null : encryptToken("e2e-smoke-fake-token");
  // Only rows this helper may own: no token yet, or the fake one it wrote (marked in meta).
  const res = await getPool().query(
    undo
      ? `update socialapp.social_accounts a set access_token_enc=null, meta = a.meta - 'e2eSmoke' from socialapp.users u
         where u.id=a.user_id and u.email=$1 and a.meta ? 'e2eSmoke' and $2::text is null`
      : `update socialapp.social_accounts a set access_token_enc=$2, meta = a.meta || '{"e2eSmoke":true}'::jsonb from socialapp.users u
         where u.id=a.user_id and u.email=$1 and a.access_token_enc is null`,
    [email, token],
  );
  console.log(`smoke accounts: ${res.rowCount} channel(s) ${undo ? "restored" : "given a fake token"} for ${email}`);
  await getPool().end();
}

main().catch(async (err) => {
  console.error("smoke-accounts failed:", err instanceof Error ? err.message : err);
  await getPool().end().catch(() => undefined);
  process.exit(1);
});
