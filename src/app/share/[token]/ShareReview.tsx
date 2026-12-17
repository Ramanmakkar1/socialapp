"use client";

// The interactive part of the public post preview: one mock per network with its full caption
// (select text to comment on it; commented passages are highlighted) and the review comments.
// All comment text is rendered as React text nodes: never as HTML.
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition, type FormEvent, type ReactNode } from "react";
import { Check, CornerDownRight, MessageSquarePlus, MessageSquareText, Quote, RotateCcw, Trash2, X } from "lucide-react";
import PostPreview from "@/app/app/publish/PostPreview";
import { BrandLogo, hasBrandLogo } from "@/components/BrandLogo";
import LocalTime from "@/components/LocalTime";
import { Btn } from "@/components/ui/kit";
import type { SharedNetwork } from "@/lib/postShare";
import type { PlatformId } from "@/lib/platforms";
import {
  MAIN_CAPTION,
  SHARE_COMMENT_MAX,
  SHARE_NAME_MAX,
  SHARE_QUOTE_MAX,
  anchorMatches,
  highlightSegments,
  threadComments,
  type ShareAnchor,
  type ShareComment,
} from "@/lib/shareAnchors";
import { postShareComment, refreshShareComments, removeShareComment, resolveShareComment, type ShareActionResult } from "./actions";
import s from "./share.module.css";

type Viewer = { isTeam: boolean; name: string | null };
type Props = {
  token: string;
  networks: SharedNetwork[];
  mainCaption: string;
  mediaUrls: string[];
  firstComment: string | null;
  when: string | null;
  initialComments: ShareComment[];
  viewer: Viewer;
};
type Pick = { anchor: ShareAnchor | null; top: number; left: number };

const NAME_KEY = "poskoo-share-name";
const POLL_MS = 20_000;
const noopSubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

function targetLabel(target: string, networks: SharedNetwork[]): string {
  if (target === MAIN_CAPTION) return networks.length > 1 ? "Caption" : `${networks[0]?.label ?? "Post"} caption`;
  return `${networks.find((n) => n.platform === target)?.label ?? "Network"} caption`;
}

/** A caption whose text can be selected to comment on; commented passages are highlighted. */
function CommentableCaption({ target, text, ranges, activeId, onOpen }: {
  target: string;
  text: string;
  ranges: { id: string; start: number; end: number; author: string }[];
  activeId: string | null;
  onOpen: (id: string) => void;
}) {
  const segments = useMemo(() => highlightSegments(text, ranges), [text, ranges]);
  if (!text.trim()) return <p className={s.captionEmpty}>No caption.</p>;
  return (
    // No whitespace or extra nodes inside: selection offsets are measured against this element's text.
    <p className={s.captionText} data-share-target={target}>
      {segments.map((seg) =>
        seg.ids.length === 0 ? (
          <span key={seg.start}>{seg.text}</span>
        ) : (
          <mark
            key={seg.start}
            className={`${s.hl} ${activeId && seg.ids.includes(activeId) ? s.hlActive : ""}`}
            data-comment-ids={seg.ids.join(" ")}
            role="button"
            tabIndex={0}
            title={`Comment by ${ranges.find((r) => r.id === seg.ids[0])?.author ?? "a reviewer"}`}
            onClick={() => {
              // A drag that ends on a highlight is a selection, not a click.
              if (window.getSelection()?.isCollapsed !== false) onOpen(seg.ids[0]);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") onOpen(seg.ids[0]);
            }}
          >
            {seg.text}
          </mark>
        ),
      )}
    </p>
  );
}

function Initial({ name, team }: { name: string; team: boolean }) {
  return <span className={`${s.avatar} ${team ? s.avatarTeam : ""}`} aria-hidden="true">{[...name.trim()][0]?.toUpperCase() ?? "?"}</span>;
}

function Byline({ c }: { c: ShareComment }) {
  return (
    <p className={s.byline}>
      <span className={s.author}>{c.authorName}</span>
      {c.isTeam && <span className={s.teamPill}>Team</span>}
      <span className={s.time}><LocalTime value={c.createdAt} /></span>
    </p>
  );
}

export default function ShareReview({ token, networks, mainCaption, mediaUrls, firstComment, when, initialComments, viewer }: Props) {
  const isClient = useIsClient();
  const uid = useId();
  const [comments, setComments] = useState(initialComments);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [anchor, setAnchor] = useState<ShareAnchor | null>(null);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [error, setError] = useState<{ where: string; text: string } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const knownIds = useRef(new Set(initialComments.map((c) => c.id)));
  const pendingRef = useRef(false);

  const captions = useMemo(() => {
    const out: Record<string, string> = { [MAIN_CAPTION]: mainCaption };
    for (const n of networks) out[n.target] = n.text;
    return out;
  }, [mainCaption, networks]);

  const threads = useMemo(() => threadComments(comments), [comments]);
  const openThreads = threads.filter((t) => !t.comment.resolved);
  const resolvedThreads = threads.filter((t) => t.comment.resolved);

  // Highlights: open, anchored threads whose quote is still at that place in the caption.
  const rangesByTarget = useMemo(() => {
    const out: Record<string, { id: string; start: number; end: number; author: string }[]> = {};
    for (const c of comments) {
      if (c.parentId || c.resolved || !c.anchor || !anchorMatches(captions[c.anchor.target], c.anchor)) continue;
      (out[c.anchor.target] ??= []).push({ id: c.id, start: c.anchor.start, end: c.anchor.end, author: c.authorName });
    }
    return out;
  }, [comments, captions]);

  const apply = useCallback((next: ShareComment[], own: boolean) => {
    const fresh = next.filter((c) => !knownIds.current.has(c.id));
    knownIds.current = new Set(next.map((c) => c.id));
    setComments(next);
    if (own) setAnnounce("Your comment was posted.");
    else if (fresh.length) setAnnounce(fresh.length === 1 ? `New comment from ${fresh[0].authorName}.` : `${fresh.length} new comments.`);
  }, []);

  // Remembered reviewer name (outside reviewers only). The input is uncontrolled on purpose.
  useEffect(() => {
    if (viewer.isTeam || !nameRef.current) return;
    try {
      const saved = window.localStorage.getItem(NAME_KEY);
      if (saved && !nameRef.current.value) nameRef.current.value = saved.slice(0, SHARE_NAME_MAX);
    } catch {
      // Storage blocked: the reviewer types the name again next time.
    }
  }, [viewer.isTeam]);

  // Other people's comments arrive while the page is open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || pendingRef.current) return;
      refreshShareComments(token).then(
        (res) => {
          if (res.ok && !pendingRef.current) apply(res.comments, false);
        },
        () => undefined,
      );
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [token, apply]);

  // A text selection inside one caption offers "Comment on this".
  useEffect(() => {
    let frame = 0;
    const read = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return setPick(null);
      const range = sel.getRangeAt(0);
      const holder = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-share-target]") ?? null;
      const el = holder(range.startContainer);
      if (!el || el !== holder(range.endContainer)) return setPick(null);
      const target = el.dataset.shareTarget ?? "";
      const text = captions[target];
      if (typeof text !== "string") return setPick(null);
      const before = document.createRange();
      before.selectNodeContents(el);
      before.setEnd(range.startContainer, range.startOffset);
      const raw = range.toString();
      let start = before.toString().length;
      let end = start + raw.length;
      // Drop the spaces / line breaks a double-click or drag picks up at the edges.
      start += raw.length - raw.trimStart().length;
      end -= raw.length - raw.trimEnd().length;
      if (end <= start || text.slice(start, end) !== raw.trim()) return setPick(null);
      const rect = range.getBoundingClientRect();
      const below = rect.bottom + 56 < window.innerHeight;
      setPick({
        anchor: end - start > SHARE_QUOTE_MAX ? null : { target, start, end, quote: text.slice(start, end) },
        top: below ? rect.bottom + 8 : Math.max(8, rect.top - 48),
        left: Math.min(Math.max(12, rect.left + rect.width / 2 - 90), window.innerWidth - 192),
      });
    };
    const onChange = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(read);
    };
    document.addEventListener("selectionchange", onChange);
    window.addEventListener("scroll", onChange, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", onChange);
      window.removeEventListener("scroll", onChange, true);
    };
  }, [captions]);

  function run(label: string, where: string, fn: () => Promise<ShareActionResult>, done?: () => void) {
    setError(null);
    setBusy(label);
    pendingRef.current = true;
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          apply(res.comments, label === "post" || label === "reply");
          done?.();
        } else {
          setError({ where, text: res.error });
        }
      } catch {
        setError({ where, text: "Something went wrong. Check your connection and try again." });
      } finally {
        pendingRef.current = false;
        setBusy(null);
      }
    });
  }

  function reviewerName(): string | null {
    if (viewer.isTeam) return viewer.name ?? "Team member";
    const name = nameRef.current?.value.replace(/\s+/g, " ").trim() ?? "";
    if (!name) {
      nameRef.current?.focus();
      return null;
    }
    try {
      window.localStorage.setItem(NAME_KEY, name.slice(0, SHARE_NAME_MAX));
    } catch {
      // Storage blocked: fine.
    }
    return name;
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return setError({ where: "new", text: "Write a comment first." });
    const name = reviewerName();
    if (!name) return setError({ where: "new", text: "Add your name so the team knows who is commenting." });
    run("post", "new", () => postShareComment(token, { body, name, anchor }), () => {
      setBody("");
      setAnchor(null);
    });
  }

  function submitReply(e: FormEvent, parentId: string) {
    e.preventDefault();
    if (!replyBody.trim()) return setError({ where: parentId, text: "Write a reply first." });
    const name = reviewerName();
    if (!name) return setError({ where: "new", text: "Add your name below first, then post your reply." });
    run("reply", parentId, () => postShareComment(token, { body: replyBody, name, parentId }), () => {
      setReplyBody("");
      setReplyTo(null);
    });
  }

  function attachSelection() {
    if (!pick?.anchor) return;
    setAnchor(pick.anchor);
    setPick(null);
    window.getSelection()?.removeAllRanges();
    setReplyTo(null);
    bodyRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    bodyRef.current?.focus({ preventScroll: true });
  }

  function openComment(id: string) {
    const thread = threads.find((t) => t.comment.id === id);
    if (thread?.comment.resolved) setShowResolved(true);
    setActiveId(id);
    window.requestAnimationFrame(() => document.getElementById(`${uid}-c-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  function showInPost(id: string) {
    setActiveId(id);
    document.querySelector(`[data-comment-ids~="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  const whenLabel = when && isClient ? new Date(when).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "now";
  const firstCommentOn = firstComment ? (networks.find((n) => n.platform === "instagram")?.platform ?? networks[0]?.platform ?? null) : null;

  function thread(t: { comment: ShareComment; replies: ShareComment[] }): ReactNode {
    const c = t.comment;
    const live = c.anchor ? anchorMatches(captions[c.anchor.target], c.anchor) : false;
    const replying = replyTo === c.id;
    return (
      <li key={c.id} id={`${uid}-c-${c.id}`} className={`${s.thread} ${activeId === c.id ? s.threadActive : ""} ${c.resolved ? s.threadResolved : ""}`}>
        {c.anchor && (
          <div className={s.quoteRow}>
            {live && !c.resolved ? (
              <button type="button" className={s.quote} onClick={() => showInPost(c.id)} title="Show in the post">
                <Quote width={13} height={13} aria-hidden="true" />
                <span className={s.quoteText}>{c.anchor.quote}</span>
              </button>
            ) : (
              <p className={`${s.quote} ${s.quoteStale}`}>
                <Quote width={13} height={13} aria-hidden="true" />
                <span className={s.quoteText}>{c.anchor.quote}</span>
              </p>
            )}
            <p className={s.quoteMeta}>
              {targetLabel(c.anchor.target, networks)}
              {!live && <span className={s.changedPill}>Text changed</span>}
            </p>
          </div>
        )}
        <div className={s.comment}>
          <Initial name={c.authorName} team={c.isTeam} />
          <div className={s.commentMain}>
            <Byline c={c} />
            <p className={s.body}>{c.body}</p>
          </div>
        </div>
        {t.replies.length > 0 && (
          <ul className={s.replies}>
            {t.replies.map((r) => (
              <li key={r.id} className={s.comment}>
                <Initial name={r.authorName} team={r.isTeam} />
                <div className={s.commentMain}>
                  <Byline c={r} />
                  <p className={s.body}>{r.body}</p>
                  {viewer.isTeam && (
                    <button type="button" className={s.act} disabled={pending} onClick={() => { if (window.confirm("Delete this reply?")) run(`del-${r.id}`, c.id, () => removeShareComment(token, r.id)); }}>
                      <Trash2 width={13} height={13} aria-hidden="true" /> {busy === `del-${r.id}` ? "Deleting…" : "Delete"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className={s.acts}>
          {!c.resolved && (
            <button type="button" className={s.act} aria-expanded={replying} onClick={() => { setReplyTo(replying ? null : c.id); setReplyBody(""); setError(null); }}>
              <CornerDownRight width={13} height={13} aria-hidden="true" /> Reply
            </button>
          )}
          {viewer.isTeam && (
            <>
              <button type="button" className={s.act} disabled={pending} onClick={() => run(`res-${c.id}`, c.id, () => resolveShareComment(token, c.id, !c.resolved))}>
                {c.resolved ? <RotateCcw width={13} height={13} aria-hidden="true" /> : <Check width={13} height={13} aria-hidden="true" />}
                {busy === `res-${c.id}` ? "Saving…" : c.resolved ? "Reopen" : "Resolve"}
              </button>
              <button type="button" className={s.act} disabled={pending} onClick={() => { if (window.confirm("Delete this comment and its replies?")) run(`del-${c.id}`, c.id, () => removeShareComment(token, c.id)); }}>
                <Trash2 width={13} height={13} aria-hidden="true" /> {busy === `del-${c.id}` ? "Deleting…" : "Delete"}
              </button>
            </>
          )}
          {c.resolved && <span className={s.resolvedPill}><Check width={12} height={12} aria-hidden="true" /> Resolved</span>}
        </div>
        {replying && (
          <form className={s.replyForm} onSubmit={(e) => submitReply(e, c.id)}>
            <label htmlFor={`${uid}-reply`} className="sr-only">Reply to {c.authorName}</label>
            <textarea
              id={`${uid}-reply`}
              className={s.input}
              rows={2}
              maxLength={SHARE_COMMENT_MAX}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder="Write a reply"
              autoFocus
            />
            <div className={s.formRow}>
              <Btn type="submit" size="sm" disabled={pending} aria-busy={busy === "reply" || undefined}>{busy === "reply" ? "Posting…" : "Reply"}</Btn>
              <Btn type="button" size="sm" variant="ghost" onClick={() => setReplyTo(null)}>Cancel</Btn>
            </div>
          </form>
        )}
        {error?.where === c.id && <p role="alert" className={s.error}>{error.text}</p>}
      </li>
    );
  }

  return (
    <div className={s.layout}>
      <div className={s.posts}>
        {networks.length === 0 && (
          <section className={s.net} aria-label="Post">
            <header className={s.netHead}><h2 className={s.netName}>Post</h2><span className={s.netNote}>No channel picked yet</span></header>
            <div className={s.captionBox}>
              <h3 className={s.captionLabel}>Caption</h3>
              <CommentableCaption target={MAIN_CAPTION} text={mainCaption} ranges={rangesByTarget[MAIN_CAPTION] ?? []} activeId={activeId} onOpen={openComment} />
            </div>
          </section>
        )}
        {networks.map((n) => (
          <section key={n.platform} className={s.net} aria-labelledby={`${uid}-n-${n.platform}`}>
            <header className={s.netHead}>
              {hasBrandLogo(n.platform) && <span className={s.netLogo}><BrandLogo id={n.platform} size={16} /></span>}
              <h2 id={`${uid}-n-${n.platform}`} className={s.netName}>{n.label}</h2>
              {n.account && <span className={s.netNote}>{n.account}</span>}
              {n.target !== MAIN_CAPTION && <span className={s.ownPill}>Own caption</span>}
            </header>
            <div className={s.mock}>
              <PostPreview
                bare
                selected={[n.platform as PlatformId]}
                captions={{ [n.platform]: n.text }}
                mediaUrls={mediaUrls}
                accountNames={n.account ? { [n.platform]: n.account } : {}}
                whenLabel={whenLabel}
                netOptions={n.netOptions ? { [n.platform]: n.netOptions } : {}}
              />
            </div>
            <div className={s.captionBox}>
              <h3 className={s.captionLabel}>Full caption <span>Select text to comment on it</span></h3>
              <CommentableCaption target={n.target} text={n.text} ranges={rangesByTarget[n.target] ?? []} activeId={activeId} onOpen={openComment} />
            </div>
            {firstComment && firstCommentOn === n.platform && (
              <div className={s.captionBox}>
                <h3 className={s.captionLabel}>First comment <span>Posted right after the post</span></h3>
                <p className={s.firstComment}>{firstComment}</p>
              </div>
            )}
          </section>
        ))}
      </div>

      <aside id="comments" className={s.panel} aria-labelledby={`${uid}-ct`}>
        <div className={s.panelHead}>
          <h2 id={`${uid}-ct`} className={s.panelTitle}>
            <MessageSquareText width={18} height={18} aria-hidden="true" /> Comments
            {openThreads.length > 0 && <span className={s.count}>{openThreads.length}</span>}
          </h2>
          {resolvedThreads.length > 0 && (
            <button type="button" className={s.act} aria-pressed={showResolved} onClick={() => setShowResolved((v) => !v)}>
              {showResolved ? "Hide" : "Show"} resolved ({resolvedThreads.length})
            </button>
          )}
        </div>
        <p className="sr-only" role="status" aria-live="polite">{announce}</p>

        {openThreads.length === 0 && !(showResolved && resolvedThreads.length > 0) ? (
          <div className={s.empty}>
            <span className={s.emptyIcon} aria-hidden="true"><MessageSquarePlus width={22} height={22} /></span>
            <p className={s.emptyTitle}>{resolvedThreads.length > 0 ? "All comments are resolved." : "No comments yet."}</p>
            <p className={s.emptyText}>Select text in the post to comment on it.</p>
          </div>
        ) : (
          <ul className={s.threads}>
            {openThreads.map(thread)}
            {showResolved && resolvedThreads.map(thread)}
          </ul>
        )}

        <form className={s.composer} onSubmit={submit} aria-label="Add a comment">
          {anchor && (
            <p className={s.anchorChip}>
              <Quote width={13} height={13} aria-hidden="true" />
              <span className={s.quoteText}>{anchor.quote}</span>
              <button type="button" className={s.chipX} onClick={() => setAnchor(null)} aria-label="Remove the selected text from this comment">
                <X width={14} height={14} aria-hidden="true" />
              </button>
            </p>
          )}
          {viewer.isTeam ? (
            <p className={s.as}>Commenting as <b>{viewer.name}</b> <span className={s.teamPill}>Team</span></p>
          ) : (
            <div className={s.field}>
              <label htmlFor={`${uid}-name`} className={s.label}>Your name</label>
              <input ref={nameRef} id={`${uid}-name`} className={s.input} type="text" name="name" maxLength={SHARE_NAME_MAX} autoComplete="name" placeholder="So the team knows who is commenting" />
            </div>
          )}
          <div className={s.field}>
            <label htmlFor={`${uid}-body`} className={s.label}>{anchor ? "Comment on the selected text" : "Comment"}</label>
            <textarea
              ref={bodyRef}
              id={`${uid}-body`}
              className={s.input}
              rows={3}
              maxLength={SHARE_COMMENT_MAX}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="What should change?"
              aria-describedby={error?.where === "new" ? `${uid}-err` : undefined}
              aria-invalid={error?.where === "new" || undefined}
            />
          </div>
          {error?.where === "new" && <p id={`${uid}-err`} role="alert" className={s.error}>{error.text}</p>}
          <div className={s.formRow}>
            <Btn type="submit" disabled={pending} aria-busy={busy === "post" || undefined}>{busy === "post" ? "Posting…" : "Post comment"}</Btn>
            {body.length > SHARE_COMMENT_MAX - 200 && <span className={s.counter}>{body.length.toLocaleString("en-US")} / {SHARE_COMMENT_MAX.toLocaleString("en-US")}</span>}
          </div>
        </form>
      </aside>

      {pick && (
        <button
          type="button"
          className={s.pick}
          style={{ top: pick.top, left: pick.left }}
          disabled={!pick.anchor}
          // Pointer down, not click: a tap elsewhere collapses the selection (and removes this button) first.
          onPointerDown={(e) => {
            e.preventDefault();
            attachSelection();
          }}
          onClick={attachSelection}
        >
          <MessageSquarePlus width={15} height={15} aria-hidden="true" />
          {pick.anchor ? "Comment on this" : "Select a shorter passage"}
        </button>
      )}
    </div>
  );
}
