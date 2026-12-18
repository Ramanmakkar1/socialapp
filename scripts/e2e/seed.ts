// WP6 e2e seed (local throwaway DB only). Recreates one dedicated user (E2E_EMAIL) with a fake
// connected account for EVERY network, then saves one due post per network through the real
// savePostForUser path. Tokens are fake strings encrypted with the real key from .env.local.
//   npx tsx scripts/e2e/seed.ts [network ...]      (default: every network)
import "./env";
import { encryptToken } from "@/lib/crypto";
import { getPool } from "@/lib/db";
import { savePostForUser, type SavePostInput } from "@/lib/savePost";
import { FB_PUBLISH_SCOPE } from "@/lib/facebookPublish";
import { E2E_EMAIL } from "./env";
import { ALL_TARGETS, SETUP, type Target } from "./networks";

export async function resetUser(): Promise<string> {
  const pool = getPool();
  // Cascades to accounts, channels, posts and targets of this user only.
  await pool.query("delete from socialapp.users where email=$1", [E2E_EMAIL]);
  const r = await pool.query<{ id: string }>(
    "insert into socialapp.users (email, name, email_verified_at) values ($1, 'E2E WP6', now()) returning id",
    [E2E_EMAIL],
  );
  // Paid plan so the Free plan's monthly scheduled-post cap does not refuse e2e posts.
  await pool.query(
    "insert into socialapp.billing_subscriptions (user_id, stripe_customer_id, plan, status) values ($1, 'cus_e2e_wp6', 'Agency', 'active')",
    [r.rows[0].id],
  );
  return r.rows[0].id;
}

export async function seedAccounts(userId: string, targets: Target[]): Promise<Record<string, string>> {
  const pool = getPool();
  const ids: Record<string, string> = {};
  const add = async (platform: string, cols: Record<string, unknown>) => {
    const keys = ["user_id", "platform", ...Object.keys(cols)];
    const vals = [userId, platform, ...Object.values(cols)];
    const r = await pool.query<{ id: string }>(
      `insert into socialapp.social_accounts (${keys.join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
      vals,
    );
    return r.rows[0].id;
  };
  for (const t of targets) {
    if (t === "facebook") continue; // shares the Facebook-login Instagram row
    if (t === "youtube") {
      const r = await pool.query<{ id: string }>(
        "insert into socialapp.youtube_channels (user_id, channel_id, title, refresh_token_enc) values ($1, 'UC-e2e', 'E2E channel', $2) returning id",
        [userId, encryptToken("e2e-yt-refresh")],
      );
      ids.youtube = r.rows[0].id;
      continue;
    }
    if (t === "instagram") {
      ids.instagram = await add("instagram", {
        external_id: "e2e-ig-1",
        username: "e2e_ig",
        access_token_enc: encryptToken("e2e-ig-token"),
        auth_type: "facebook_login",
        page_id: "e2e-page-1",
        page_name: "E2E Page",
        scopes: [FB_PUBLISH_SCOPE, "instagram_content_publish"],
      });
      continue;
    }
    const s = SETUP[t];
    ids[t] = await add(t, {
      external_id: s.externalId ?? `e2e-${t}-1`,
      username: `e2e_${t}`,
      access_token_enc: encryptToken(s.token ?? `e2e-${t}-token`),
      refresh_token_enc: encryptToken(`e2e-${t}-refresh`),
      // Far in the future so no adapter refreshes before publishing.
      token_expires_at: new Date(Date.now() + 30 * 86400_000),
      meta: JSON.stringify(s.meta ?? {}),
      secret_enc: s.secret ? encryptToken(JSON.stringify(s.secret)) : null,
    });
  }
  if (targets.includes("facebook") && !ids.instagram) {
    ids.instagram = await add("instagram", {
      external_id: "e2e-ig-1",
      username: "e2e_ig",
      access_token_enc: encryptToken("e2e-ig-token"),
      auth_type: "facebook_login",
      page_id: "e2e-page-1",
      scopes: [FB_PUBLISH_SCOPE],
    });
  }
  return ids;
}

/** Targets whose post savePostForUser refused (last seed run). */
export const SEED_REFUSED: Partial<Record<Target, string>> = {};

/** Saves one post per target through savePostForUser, then makes it due now. Returns target -> post id. */
export async function seedPosts(userId: string, targets: Target[], label = "e2e", thread?: unknown): Promise<Record<string, string>> {
  const pool = getPool();
  const out: Record<string, string> = {};
  for (const k of Object.keys(SEED_REFUSED)) delete SEED_REFUSED[k as Target];
  for (const t of targets) {
    const s = SETUP[t];
    const media = s.media === "video" ? ["https://cdn.e2e.example/clip.mp4"] : s.media === "none" ? [] : ["https://cdn.e2e.example/photo.jpg"];
    const input: SavePostInput = {
      caption: `${label} post for ${t} https://example.com/x`,
      platforms: [t as SavePostInput["platforms"][number]],
      overrides: {},
      scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
      mode: "schedule",
      mediaUrls: media,
      ...(s.netOptions ? { netOptions: { [t]: s.netOptions } } : {}),
      ...(thread ? { thread } : {}),
      ...(t === "youtube" ? { ytTitle: "E2E video", ytMadeForKids: false, ytPrivacy: "private" as const } : {}),
    };
    const saved = await savePostForUser(userId, input);
    if (!saved.ok) {
      SEED_REFUSED[t] = saved.error;
      continue;
    }
    // Due now (savePostForUser refuses times in the past).
    await pool.query("update socialapp.scheduled_posts set scheduled_at=now() - interval '1 minute' where id=$1", [saved.id]);
    out[t] = saved.id;
  }
  return out;
}

async function main() {
  const wanted = process.argv.slice(2) as Target[];
  const targets = wanted.length ? wanted : ALL_TARGETS;
  const userId = await resetUser();
  await seedAccounts(userId, targets);
  const posts = await seedPosts(userId, targets);
  for (const [t, e] of Object.entries(SEED_REFUSED)) console.log(`  refused ${t}: ${e}`);
  console.log(`e2e seed: user ${E2E_EMAIL}, ${targets.length} accounts, ${Object.keys(posts).length} due posts`);
  await getPool().end();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(async (err) => {
    console.error("e2e seed failed:", err instanceof Error ? err.message : err);
    await getPool().end().catch(() => undefined);
    process.exit(1);
  });
}
