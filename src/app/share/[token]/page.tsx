// Public post preview (migration 059): anyone holding the secret link sees one post as each network
// will show it and can leave review comments. No login. Never indexed, never in the sitemap; an
// unknown or switched-off token is a plain 404.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, MessageSquareText } from "lucide-react";
import LocalTime from "@/components/LocalTime";
import PoskooMark from "@/components/PoskooMark";
import { BRAND } from "@/lib/brand";
import { lexend, outfit } from "@/lib/fonts";
import { listShareComments, loadSharedPost, type SharedPost } from "@/lib/postShare";
import ShareReview from "./ShareReview";
import { workspaceMember } from "./viewer";
import s from "./share.module.css";

export const metadata: Metadata = {
  title: "Post preview",
  description: "A post shared for review.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  alternates: { canonical: null },
  openGraph: null,
  twitter: null,
};
export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; tone: "draft" | "wait" | "ok" | "live" | "warn" }> = {
  draft: { label: "Draft", tone: "draft" },
  pending_approval: { label: "Waiting for approval", tone: "wait" },
  scheduled: { label: "Scheduled", tone: "ok" },
  publishing: { label: "Publishing", tone: "ok" },
  published: { label: "Published", tone: "live" },
  failed: { label: "Not published", tone: "warn" },
};

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let post: SharedPost | null = null;
  try {
    post = await loadSharedPost(token, BRAND.url);
  } catch (err) {
    console.error("share page: load failed", err instanceof Error ? err.message : err);
  }
  if (!post) notFound();

  const [comments, member] = await Promise.all([listShareComments(post.postId), workspaceMember(post.ownerId)]);
  const status = STATUS[post.status] ?? STATUS.draft;
  const published = post.status === "published" && post.publishedAt;
  const when = published ? post.publishedAt : post.scheduledAt;
  const open = comments.filter((c) => !c.parentId && !c.resolved).length;

  return (
    <div className={`ipSite ${outfit.variable} ${lexend.variable} ${s.page}`}>
      <header className={s.top}>
        <Link href="/" className={s.brand} aria-label={`${BRAND.name} home`}>
          <span className={s.mark}><PoskooMark size={28} animated={false} /></span>
          <span className={s.wordmark}>poskoo<span className={s.dot}>.</span></span>
        </Link>
        {member ? (
          <Link href="/app/publish" className={s.topLink}>Open calendar</Link>
        ) : (
          <span className={s.topNote}>Shared for review</span>
        )}
      </header>

      <main className={s.main}>
        <div className={s.intro}>
          <p className={s.eyebrow}>Post preview{post.workspaceName ? <> · shared by <b>{post.workspaceName}</b></> : null}</p>
          <h1 className={s.h1}>{published ? "This post is live" : "Review this post before it goes out"}</h1>
          <div className={s.metaRow}>
            <span className={`${s.status} ${s[`tone_${status.tone}`]}`}>{status.label}</span>
            <span className={s.when}>
              <CalendarClock width={16} height={16} aria-hidden="true" />
              {when ? (
                <span>{published ? "Published " : "Planned for "}<LocalTime value={when} style="medium" /></span>
              ) : (
                <span>No date set yet</span>
              )}
            </span>
            <a href="#comments" className={s.jump}>
              <MessageSquareText width={16} height={16} aria-hidden="true" />
              {open === 0 ? "Comments" : `${open} open comment${open === 1 ? "" : "s"}`}
            </a>
          </div>
        </div>

        <ShareReview
          token={token}
          networks={post.networks}
          mainCaption={post.captions.main ?? ""}
          mediaUrls={post.mediaUrls}
          firstComment={post.firstComment}
          when={when}
          initialComments={comments}
          viewer={member ? { isTeam: true, name: member.name } : { isTeam: false, name: null }}
        />
      </main>

      <footer className={s.foot}>
        <p>
          Planned with <Link href="/">{BRAND.name}</Link>, the social media scheduler. Only people with this link can see this page.
        </p>
      </footer>
    </div>
  );
}
