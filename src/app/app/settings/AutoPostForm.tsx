"use client";

import { useActionState, useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import AiOffNote from "@/components/AiOffNote";
import { Btn } from "@/components/ui/kit";
import SubmitButton from "@/components/ui/SubmitButton";
import ui from "@/components/ui/ui.module.css";
import { DEFAULT_TEMPLATE, DRAFT_ONLY_AUTOPOST_NOTE, FEED_ACTIONS, FEED_ACTION_LABEL, MAX_TEMPLATE_CHARS, MAX_TITLE_CHARS, isDraftOnlyAutoPostNetwork, type FeedAction } from "@/lib/autoPostOptions";
import { checkFeedAction, saveFeedAction, type FeedFormState } from "./autoPostActions";
import css from "./autopost.module.css";

export type FeedChannel = { platform: string; label: string; accounts: { id: string; name: string }[] };

export type FeedFormValues = {
  title: string;
  url: string;
  platforms: string[];
  accounts: Record<string, string[]>;
  template: string;
  useAi: boolean;
  attachImage: boolean;
  startWithLatest: boolean;
  action: FeedAction;
};

export const EMPTY_FEED: FeedFormValues = {
  title: "",
  url: "",
  platforms: [],
  accounts: {},
  template: DEFAULT_TEMPLATE,
  useAi: false,
  attachImage: false,
  startWithLatest: false,
  action: "draft",
};

type Preview = Awaited<ReturnType<typeof checkFeedAction>>;

const ACTION_HINT: Record<FeedAction, string> = {
  draft: "Each new item waits in your drafts until you schedule it.",
  queue: "Each new item takes the next free slot of your posting schedule.",
  now: "Each new item is posted about 2 minutes after Poskoo finds it. Feeds are checked once an hour.",
};

const PLACEHOLDERS = ["{title}", "{link}", "{summary}"];

/** Add / edit form for one Auto Post feed. All fields are controlled, so an error keeps what was typed. */
export default function AutoPostForm({
  feedId,
  initial,
  channels,
  ai,
}: {
  feedId?: string;
  initial: FeedFormValues;
  channels: FeedChannel[];
  ai: { ready: boolean; isAdmin: boolean };
}) {
  const uid = useId();
  const [state, formAction] = useActionState<FeedFormState, FormData>(saveFeedAction, { error: null });
  const [title, setTitle] = useState(initial.title);
  const [url, setUrl] = useState(initial.url);
  const [platforms, setPlatforms] = useState<string[]>(initial.platforms.filter((p) => channels.some((c) => c.platform === p)));
  const [accounts, setAccounts] = useState<Record<string, string[]>>(initial.accounts);
  const [template, setTemplate] = useState(initial.template);
  const [useAi, setUseAi] = useState(initial.useAi);
  const [attachImage, setAttachImage] = useState(initial.attachImage);
  const [startWithLatest, setStartWithLatest] = useState(initial.startWithLatest);
  const [action, setAction] = useState<FeedAction>(initial.action);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checking, startCheck] = useTransition();
  const templateRef = useRef<HTMLTextAreaElement>(null);

  const checkFeed = () => {
    setPreview(null);
    startCheck(async () => {
      try {
        const result = await checkFeedAction(url);
        setPreview(result);
        // A new feed takes the feed's own title as its name unless one was typed.
        if (result.ok && result.title) setTitle((current) => (current.trim() ? current : result.title.slice(0, MAX_TITLE_CHARS)));
      } catch {
        setPreview({ ok: false, error: "We couldn't check that feed. Please try again." });
      }
    });
  };

  const togglePlatform = (platform: string, on: boolean) => {
    setPlatforms((list) => (on ? [...new Set([...list, platform])] : list.filter((p) => p !== platform)));
  };

  const pickedFor = (channel: FeedChannel): string[] => {
    const valid = (accounts[channel.platform] ?? []).filter((id) => channel.accounts.some((a) => a.id === id));
    return valid.length > 0 ? valid : channel.accounts.slice(0, 1).map((a) => a.id);
  };

  const toggleAccount = (channel: FeedChannel, id: string, on: boolean) => {
    const current = pickedFor(channel);
    const next = on ? [...new Set([...current, id])] : current.filter((x) => x !== id);
    // A ticked network always keeps at least one account.
    if (next.length > 0) setAccounts((all) => ({ ...all, [channel.platform]: next }));
  };

  const insertPlaceholder = (token: string) => {
    const el = templateRef.current;
    const start = el?.selectionStart ?? template.length;
    const end = el?.selectionEnd ?? template.length;
    const next = (template.slice(0, start) + token + template.slice(end)).slice(0, MAX_TEMPLATE_CHARS);
    setTemplate(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const needsImage = platforms.includes("instagram") && !attachImage;

  return (
    <form action={formAction} className={css.form}>
      {feedId && <input type="hidden" name="feed_id" value={feedId} />}

      <div className={css.row}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={`${uid}-title`}>Name</label>
          <input id={`${uid}-title`} name="title" className={ui.input} required maxLength={MAX_TITLE_CHARS} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Our blog" autoComplete="off" />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={`${uid}-url`}>Feed address (RSS or Atom)</label>
          <div className={css.urlRow}>
            <input
              id={`${uid}-url`}
              name="url"
              type="url"
              inputMode="url"
              className={ui.input}
              required
              maxLength={2000}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setPreview(null);
              }}
              placeholder="https://example.com/feed.xml"
              autoComplete="off"
              aria-describedby={`${uid}-preview`}
            />
            <Btn variant="line" size="sm" onClick={checkFeed} disabled={checking || url.trim() === ""} aria-busy={checking}>
              {checking ? "Checking…" : "Check feed"}
            </Btn>
          </div>
        </div>
      </div>

      <div id={`${uid}-preview`} role="status" aria-live="polite">
        {preview &&
          (preview.ok ? (
            <div className={css.preview}>
              <p className={css.previewTitle}>
                {preview.title || "Feed found"} · {preview.itemCount} item{preview.itemCount === 1 ? "" : "s"}
              </p>
              {preview.latest.length > 0 ? (
                <ol className={css.previewList}>
                  {preview.latest.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ol>
              ) : (
                <p className={css.note}>The feed works, but it has no items yet. Posts start when the first one appears.</p>
              )}
            </div>
          ) : (
            <div className={`${css.preview} ${css.previewError}`}>{preview.error}</div>
          ))}
      </div>

      <fieldset className={css.group}>
        <legend className={css.legend}>Post to</legend>
        <div className={css.options}>
          {channels.map((c) => (
            <label key={c.platform} className={css.option}>
              <input type="checkbox" name="platforms" value={c.platform} checked={platforms.includes(c.platform)} onChange={(e) => togglePlatform(c.platform, e.target.checked)} />
              {c.label}
            </label>
          ))}
        </div>
        {channels
          .filter((c) => c.accounts.length > 1 && platforms.includes(c.platform))
          .map((c) => {
            const picked = pickedFor(c);
            return (
              <div key={c.platform} className={css.accounts} role="group" aria-label={`${c.label} accounts`}>
                <span className={css.accountsTitle}>{c.label} accounts</span>
                {c.accounts.map((a) => (
                  <label key={a.id} className={ui.checkRow} style={{ margin: 0 }}>
                    <input type="checkbox" name={`accounts:${c.platform}`} value={a.id} checked={picked.includes(a.id)} onChange={(e) => toggleAccount(c, a.id, e.target.checked)} />
                    {a.name}
                  </label>
                ))}
              </div>
            );
          })}
        {needsImage && (
          <p className={ui.hint} style={{ marginTop: 8 }}>
            Instagram only takes posts with an image. Switch on &ldquo;Attach the article image&rdquo; below; an item without a usable image is saved as a draft.
          </p>
        )}
      </fieldset>

      <fieldset className={css.group}>
        <legend className={css.legend}>What each post says</legend>
        <div className={css.options}>
          <label className={css.option}>
            <input type="radio" name="content_mode" value="template" checked={!useAi} onChange={() => setUseAi(false)} />
            Use my template
          </label>
          <label className={css.option}>
            <input type="radio" name="content_mode" value="ai" checked={useAi} onChange={() => setUseAi(true)} />
            Write with AI
          </label>
        </div>
        {useAi &&
          (ai.ready ? (
            <p className={ui.hint} style={{ marginTop: 8 }}>
              AI writes a short post about each article in your brand voice and adds the link. Each post counts as one AI suggestion.
            </p>
          ) : (
            <AiOffNote isAdmin={ai.isAdmin}>Until then, your template below is used.</AiOffNote>
          ))}
        <div className={ui.field} style={{ marginTop: 12 }}>
          <label className={ui.label} htmlFor={`${uid}-template`}>{useAi ? "Fallback template" : "Template"}</label>
          <textarea
            id={`${uid}-template`}
            ref={templateRef}
            name="template"
            className={`${ui.input} ${css.template}`}
            maxLength={MAX_TEMPLATE_CHARS}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            aria-describedby={`${uid}-template-hint`}
          />
          <div className={css.placeholders}>
            <span className={ui.hint}>Insert:</span>
            {PLACEHOLDERS.map((token) => (
              <button key={token} type="button" className={css.placeholder} onClick={() => insertPlaceholder(token)}>
                {token}
              </button>
            ))}
          </div>
          <span id={`${uid}-template-hint`} className={ui.hint}>
            {useAi ? "Used when AI can't write a post. " : ""}
            Long posts are shortened to fit each network; the link is always kept.
          </span>
        </div>
      </fieldset>

      <fieldset className={css.group}>
        <legend className={css.legend}>Options</legend>
        <label className={ui.checkRow}>
          <input type="checkbox" name="attach_image" checked={attachImage} onChange={(e) => setAttachImage(e.target.checked)} />
          Attach the article image
        </label>
        <label className={ui.checkRow}>
          <input type="checkbox" name="start_with_latest" checked={startWithLatest} onChange={(e) => setStartWithLatest(e.target.checked)} />
          Start with the latest existing item
        </label>
        <p className={ui.hint}>
          {startWithLatest
            ? "The newest item already in the feed is used once, then every new item after it."
            : "Items already in the feed are left alone. Only items published from now on are used."}
        </p>
      </fieldset>

      <fieldset className={css.group}>
        <legend className={css.legend}>For each new item</legend>
        <div className={css.options}>
          {FEED_ACTIONS.map((a) => (
            <label key={a} className={css.option}>
              <input type="radio" name="action" value={a} checked={action === a} onChange={() => setAction(a)} />
              {FEED_ACTION_LABEL[a]}
            </label>
          ))}
        </div>
        <p className={ui.hint} style={{ marginTop: 8 }}>{ACTION_HINT[action]}</p>
        {action !== "draft" && platforms.some(isDraftOnlyAutoPostNetwork) && (
          <p className={ui.hint} role="note" style={{ marginTop: 4 }}>{DRAFT_ONLY_AUTOPOST_NOTE}</p>
        )}
      </fieldset>

      {state.error && <p role="alert" className={`${ui.notice} ${ui.noticeWarn} ${css.note}`}>{state.error}</p>}
      <div className={css.submitRow}>
        <SubmitButton label={feedId ? "Save changes" : "Add feed"} pendingLabel={feedId ? "Saving…" : "Checking feed…"} size="sm" />
      </div>
    </form>
  );
}

/** A form whose submit asks first (used for Delete). */
export function ConfirmForm({ action, message, children }: { action: (formData: FormData) => void | Promise<void>; message: string; children: ReactNode }) {
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (!window.confirm(message)) e.preventDefault();
  };
  return (
    <form action={action} onSubmit={onSubmit}>
      {children}
    </form>
  );
}
