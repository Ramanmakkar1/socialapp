import Link from "next/link";
import { decryptToken } from "@/lib/crypto";
import { query } from "@/lib/db";
import { canPublishToFacebook } from "@/lib/facebookPublish";
import {
  changeFacebookPagePost, FacebookPageError, listFacebookPagePosts, type FacebookChange,
} from "@/lib/facebookPagePosts";
import { requireWorkspaceUser } from "@/lib/workspace";
import FacebookPostCard from "./FacebookPostCard";
import styles from "./channel.module.css";

async function pageAccess(userId: string, accountId: string, pageId: string) {
  const [account] = await query<{ access_token_enc: string; scopes: string[] | null; auth_type: string }>(
    `select access_token_enc, scopes, auth_type from socialapp.social_accounts
      where user_id=$1 and id=$2 and platform='instagram' and auth_type='facebook_login'
        and page_id=$3 and status='active' and access_token_enc is not null
        and (to_jsonb(social_accounts)->>'disabled_at') is null`,
    [userId, accountId, pageId],
  );
  if (!account) throw new FacebookPageError("Turn on or reconnect this Facebook Page in Settings.");
  if (!account.scopes?.includes("pages_read_engagement")) {
    throw new FacebookPageError("Reconnect in Settings and allow Poskoo to read Page content and engagement.");
  }
  return {
    token: decryptToken(account.access_token_enc),
    canWrite: canPublishToFacebook(account.scopes, account.auth_type),
    includeUserContent: account.scopes.includes("pages_read_user_content"),
  };
}

export default async function FacebookPosts({ accountId, pageId, pageName, href, after, canEdit }: {
  accountId: string; pageId: string; pageName: string; href: string; after?: string; canEdit: boolean;
}) {
  const user = await requireWorkspaceUser();
  let feed: Awaited<ReturnType<typeof listFacebookPagePosts>>;
  let canWrite: boolean;
  try {
    const access = await pageAccess(user.id, accountId, pageId);
    canWrite = access.canWrite;
    feed = await listFacebookPagePosts(pageId, access.token, access.includeUserContent, after);
  } catch (error) {
    return (
      <div className={styles.empty} role="alert">
        {error instanceof FacebookPageError ? error.message : "Could not load posts from Facebook. Try again."}
        <a className={styles.footBtn} href={href}>Retry</a>
        <Link className={styles.footBtn} href="/app/settings">Settings</Link>
      </div>
    );
  }

  async function changeAction(postId: string, change: FacebookChange) {
    "use server";
    const admin = await requireWorkspaceUser("admin");
    try {
      const access = await pageAccess(admin.id, accountId, pageId);
      if (!access.canWrite) return { error: "Reconnect in Settings and allow Page posting." };
      await changeFacebookPagePost(pageId, access.token, postId, change);
      return { error: null };
    } catch (error) {
      return { error: error instanceof FacebookPageError ? error.message : "Change not confirmed. Check Facebook before retrying." };
    }
  }

  return (
    <section className={styles.list} aria-label={`${pageName} Facebook posts`}>
      <div className={styles.actions}>
        <h2 className={styles.name}>{pageName}</h2>
        <a className={styles.footBtn} href={href}>Refresh posts</a>
      </div>
      {canEdit && !canWrite && <p className={styles.notice}>Reconnect in Settings and allow Page posting to edit or delete posts.</p>}
      {feed.limited && <p className={styles.created}>Facebook hasn’t granted access to reaction and comment counts. A dash means a count is unavailable.</p>}
      {!feed.posts.length && <p className={styles.empty}>No Facebook Page posts found.</p>}
      {feed.posts.map((post) => (
        <FacebookPostCard key={post.id} post={post} pageName={pageName} changeAction={canEdit && canWrite ? changeAction : undefined} />
      ))}
      {feed.next && <Link className={styles.newBtn} href={`${href}&after=${encodeURIComponent(feed.next)}`}>Older posts</Link>}
    </section>
  );
}
