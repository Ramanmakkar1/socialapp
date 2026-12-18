// Fills the App Review login (REVIEWER_EMAIL) with a demo dataset so a reviewer sees a populated app
// before connecting anything: sample posts in the calendar, a sample Auto-DM rule and sample contacts.
//
//   DATABASE_URL=postgres://... REVIEWER_EMAIL=reviewer@example.com node scripts/seed-reviewer.mjs
//
// Safe to run again: it removes the rows it created last time (tagged "reviewer-demo") and re-inserts them.
// It creates NO social account and NO token: posts are drafts with no account attached (the publish job
// only picks up status 'scheduled'), the rule is paused and attached to no account, and contacts use
// "demo-" ids that can never match a real Instagram-scoped id. If the reviewer user doesn't exist yet it is
// created without a password; the first reviewer login (src/lib/reviewer.ts) sets the password from env.
import pg from "pg";

const url = process.env.DATABASE_URL;
const email = (process.env.REVIEWER_EMAIL ?? "").trim().toLowerCase();
if (!url || !email) {
  console.error("Set DATABASE_URL and REVIEWER_EMAIL");
  process.exit(1);
}

const TAG = "reviewer-demo";
const DAY = 24 * 60 * 60 * 1000;

function at(daysFromNow, hourUtc) {
  const d = new Date(Date.now() + daysFromNow * DAY);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
}

const POSTS = [
  { days: 1, hour: 15, platforms: ["instagram", "facebook"], caption: "Behind the scenes of this week's shoot. Comment LINK and we'll DM you the full gear list." },
  { days: 2, hour: 17, platforms: ["instagram"], caption: "3 quick tips for planning a month of posts in one afternoon. Save this for later." },
  { days: 4, hour: 14, platforms: ["threads"], caption: "What's one tool you couldn't run your small business without? Ours is a good calendar." },
  { days: 6, hour: 16, platforms: ["instagram", "threads"], caption: "New guide out Friday. Comment GUIDE to get it first." },
  { days: 9, hour: 13, platforms: ["facebook"], caption: "Weekend opening hours: Saturday 10-4, closed Sunday. See you there!" },
];

const PUBLISHED = [
  { days: -3, hour: 15, platforms: ["instagram"], caption: "Thanks for 1,000 followers! Here's what's coming next month." },
  { days: -6, hour: 17, platforms: ["instagram", "facebook"], caption: "Our autumn menu is here. Comment MENU for the full list." },
];

const CONTACTS = [
  { username: "demo_sam.bakes", name: "Sam (demo)", email: "sam@example.com", tags: ["lead"], days: -1 },
  { username: "demo_priya.design", name: "Priya (demo)", email: null, tags: ["customer"], days: -2 },
  { username: "demo_alex_runs", name: "Alex (demo)", email: "alex@example.com", tags: [], days: -4 },
  { username: "demo_mia.travels", name: "Mia (demo)", email: null, tags: ["lead"], days: -5 },
];

const pool = new pg.Pool({ connectionString: url, max: 1 });
const client = await pool.connect();
try {
  await client.query("begin");
  let user = (await client.query("select id from socialapp.users where email=$1", [email])).rows[0];
  if (!user) {
    user = (
      await client.query("insert into socialapp.users (email, name) values ($1, 'Meta App Reviewer') returning id", [email])
    ).rows[0];
    console.log("created reviewer user (password is set on first reviewer login)");
  }
  const userId = user.id;

  // Remove last run's demo rows (only rows this script tagged).
  await client.query("delete from socialapp.scheduled_posts where user_id=$1 and $2 = any(tags)", [userId, TAG]);
  await client.query("delete from socialapp.contacts where user_id=$1 and $2 = any(tags)", [userId, TAG]);
  await client.query("delete from socialapp.dm_rules where user_id=$1 and name like 'Demo:%'", [userId]);

  const rule = (
    await client.query(
      `insert into socialapp.dm_rules (user_id, social_account_id, name, keywords, match_type, dm_text, link_url, link_label, status, triggers, public_reply)
       values ($1, null, 'Demo: LINK keyword (sample, paused)', '{link}', 'contains',
               'Automated message: thanks for your comment! Here is the gear list you asked for. Reply STOP to stop automated messages.',
               'https://example.com/gear-list', 'Open the list', 'paused', '{comment}', 'Sent you a DM!')
       returning id`,
      [userId]
    )
  ).rows[0];

  const insertPost = async (p, status) => {
    const post = (
      await client.query(
        `insert into socialapp.scheduled_posts (user_id, caption, scheduled_at, status, tags, dm_rule_id, created_via)
         values ($1, $2, $3, $4, $5, $6, null) returning id`,
        [userId, p.caption, at(p.days, p.hour), status, [TAG], p.caption.includes("LINK") ? rule.id : null]
      )
    ).rows[0];
    for (const platform of p.platforms) {
      await client.query(
        "insert into socialapp.post_targets (post_id, platform, social_account_id, status, published_at) values ($1, $2, null, $3, $4)",
        [post.id, platform, status === "published" ? "published" : "pending", status === "published" ? at(p.days, p.hour) : null]
      );
    }
  };
  for (const p of POSTS) await insertPost(p, "draft");
  for (const p of PUBLISHED) await insertPost(p, "published");

  for (const c of CONTACTS) {
    await client.query(
      `insert into socialapp.contacts (user_id, social_account_id, platform, external_id, username, name, email, source_rule_id, tags, created_at, last_seen_at)
       values ($1, null, 'instagram', $2, $3, $4, $5, $6, $7, $8, $8)`,
      [userId, `demo-${c.username}`, c.username, c.name, c.email, rule.id, [...c.tags, TAG], at(c.days, 12)]
    );
  }

  await client.query("commit");
  console.log(`seeded ${email}: ${POSTS.length} draft posts in the calendar, ${PUBLISHED.length} published samples, 1 paused rule, ${CONTACTS.length} contacts`);
} catch (err) {
  await client.query("rollback").catch(() => undefined);
  console.error("seed failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
