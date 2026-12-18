// Server only: load the composer's per-network account choices (src/lib/accountChoices.ts).
import { query } from "@/lib/db";
import { buildAccountChoices, type AccountChoices, type SocialAccountChoiceRow, type YouTubeChoiceRow } from "@/lib/accountChoices";

export async function loadAccountChoices(userId: string): Promise<AccountChoices> {
  const [social, youtube] = await Promise.all([
    query<SocialAccountChoiceRow>(
      `select a.id, a.platform, a.username, a.page_name, a.auth_type, a.page_id, a.display_name, a.disabled_at, c.name as customer_name
         from socialapp.social_accounts a left join socialapp.customers c on c.id = a.customer_id
        where a.user_id=$1 and a.status='active' order by a.created_at`,
      [userId],
    ).catch(() =>
      // Migration 080 (channel preferences) not applied yet.
      query<SocialAccountChoiceRow>(
        "select id, platform, username, page_name, auth_type, page_id from socialapp.social_accounts where user_id=$1 and status='active' order by created_at",
        [userId],
      ),
    ),
    query<YouTubeChoiceRow>("select id, title, display_name, disabled_at from socialapp.youtube_channels where user_id=$1 and status='active' order by updated_at desc", [userId]).catch(() =>
      query<YouTubeChoiceRow>("select id, title from socialapp.youtube_channels where user_id=$1 and status='active' order by updated_at desc", [userId]),
    ),
  ]);
  return buildAccountChoices(social, youtube);
}
