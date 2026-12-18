"use client";

import { useId } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { capabilitiesOf } from "@/lib/networks/capabilities";
import { captionLength, PLATFORMS, type PlatformId } from "@/lib/platforms";
import { MAX_THREAD_PARTS, THREAD_DELAY_CHOICES, threadDelayLabel, threadPartLimit, type ThreadPart } from "@/lib/threadParts";

const FIELD = "w-full rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-3 py-2.5 text-sm text-[var(--poskoo-ink)] placeholder:text-[var(--poskoo-muted)] focus:border-[var(--poskoo-violet)] focus:outline-none";
const ICON_BTN = "inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--poskoo-line)] text-[var(--poskoo-ink)] hover:border-[var(--poskoo-violet)] hover:text-[var(--poskoo-violet)] disabled:opacity-40";

function names(platforms: PlatformId[]): string {
  return platforms.map((p) => PLATFORMS[p].label).join(", ");
}

/**
 * The extra parts of a post: thread replies (Threads, X, Bluesky, Mastodon, ...) or comments under
 * the post (Instagram, Facebook). `threadPlatforms` = the selected networks that will send the parts;
 * `otherPlatforms` = selected networks that only get the main post.
 */
export default function ThreadEditor({ parts, onChange, threadPlatforms, otherPlatforms, maxOverrides = {}, disabled = false }: {
  parts: ThreadPart[];
  onChange: (next: ThreadPart[]) => void;
  threadPlatforms: PlatformId[];
  otherPlatforms: PlatformId[];
  maxOverrides?: Partial<Record<string, number | null>>;
  disabled?: boolean;
}) {
  const baseId = useId();
  const limit = threadPartLimit(threadPlatforms, maxOverrides);
  const maxParts = threadPlatforms.length > 0 ? Math.min(MAX_THREAD_PARTS, ...threadPlatforms.map((p) => capabilitiesOf(p).maxFollowups)) : MAX_THREAD_PARTS;
  const asComments = threadPlatforms.filter((p) => capabilitiesOf(p).comment);
  const asReplies = threadPlatforms.filter((p) => capabilitiesOf(p).thread);

  function update(index: number, patch: Partial<ThreadPart>) {
    onChange(parts.map((part, i) => (i === index ? { ...part, ...patch } : part)));
  }
  function move(index: number, delta: number) {
    const to = index + delta;
    if (to < 0 || to >= parts.length) return;
    const next = [...parts];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  }

  if (parts.length === 0 && threadPlatforms.length === 0) return null;

  return (
    <div data-thread-editor>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-[var(--poskoo-ink)]">Thread (optional)</span>
        {parts.length > 0 && <span className="text-xs text-[var(--poskoo-muted)]">{parts.length + 1} posts in this thread</span>}
      </div>
      <p className="mt-1 text-xs text-[var(--poskoo-muted)]">
        {threadPlatforms.length === 0
          ? "None of the selected channels takes a thread. These parts are kept with the post but will not be sent."
          : (
            <>
              Extra posts that go out after the main one, from the same account.
              {asReplies.length > 0 && <> As replies in a thread on {names(asReplies)}.</>}
              {asComments.length > 0 && <> As comments under the post on {names(asComments)}.</>}
              {parts.length > 0 && otherPlatforms.length > 0 && <> {names(otherPlatforms)} {otherPlatforms.length === 1 ? "gets" : "get"} the main post only.</>}
            </>
          )}
      </p>

      {parts.length > 0 && (
        <ol className="mt-3 space-y-3">
          {parts.map((part, index) => {
            const id = `${baseId}-part-${index}`;
            const length = limit ? captionLength(limit.platform, part.text) : part.text.length;
            const over = limit !== null && length > limit.max;
            const customDelay = !THREAD_DELAY_CHOICES.some((c) => c.minutes === part.delayMinutes);
            return (
              <li key={index} className="rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-paper)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wide text-[var(--poskoo-muted)]">Part {index + 2}</label>
                  <div className="flex items-center gap-1.5">
                    <button type="button" className={ICON_BTN} disabled={disabled || index === 0} onClick={() => move(index, -1)} aria-label={`Move part ${index + 2} up`}>
                      <ArrowUp className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" className={ICON_BTN} disabled={disabled || index === parts.length - 1} onClick={() => move(index, 1)} aria-label={`Move part ${index + 2} down`}>
                      <ArrowDown className="h-4 w-4" aria-hidden />
                    </button>
                    <button type="button" className={ICON_BTN} disabled={disabled} onClick={() => onChange(parts.filter((_, i) => i !== index))} aria-label={`Remove part ${index + 2}`}>
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>
                <textarea
                  id={id}
                  value={part.text}
                  onChange={(e) => update(index, { text: e.target.value })}
                  rows={3}
                  disabled={disabled}
                  placeholder="What comes next?"
                  aria-describedby={`${id}-count`}
                  aria-invalid={over || undefined}
                  className={`mt-2 resize-y ${FIELD}`}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-[var(--poskoo-muted)]">
                    <span>Send</span>
                    <select
                      value={part.delayMinutes}
                      disabled={disabled}
                      onChange={(e) => update(index, { delayMinutes: Number(e.target.value) })}
                      aria-label={`When part ${index + 2} goes out, after ${index === 0 ? "the main post" : `part ${index + 1}`}`}
                      className="rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-2 py-1.5 text-xs text-[var(--poskoo-ink)] focus:border-[var(--poskoo-violet)] focus:outline-none"
                    >
                      {customDelay && <option value={part.delayMinutes}>{threadDelayLabel(part.delayMinutes)}</option>}
                      {THREAD_DELAY_CHOICES.map((c) => <option key={c.minutes} value={c.minutes}>{c.label}</option>)}
                    </select>
                    <span>after {index === 0 ? "the main post" : `part ${index + 1}`}</span>
                  </label>
                  <p id={`${id}-count`} className={`m-0 text-xs ${over ? "font-semibold text-[var(--poskoo-coral)]" : "text-[var(--poskoo-muted)]"}`} aria-live="polite">
                    {limit ? `${length.toLocaleString("en-US")} / ${limit.max.toLocaleString("en-US")} (${PLATFORMS[limit.platform].label})` : `${length.toLocaleString("en-US")} characters`}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <button
        type="button"
        disabled={disabled || parts.length >= maxParts}
        onClick={() => onChange([...parts, { text: "", media: [], delayMinutes: 0 }])}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--poskoo-line)] px-3 py-2 text-sm font-medium text-[var(--poskoo-violet)] hover:bg-[var(--poskoo-band)] disabled:opacity-60"
      >
        <Plus className="h-4 w-4" aria-hidden /> {parts.length === 0 ? "Add a thread part" : "Add another part"}
      </button>
      {parts.length >= maxParts && threadPlatforms.length > 0 && (
        <p className="mt-1 text-xs text-[var(--poskoo-muted)]">That is the most parts the selected channels take ({maxParts}).</p>
      )}
    </div>
  );
}
