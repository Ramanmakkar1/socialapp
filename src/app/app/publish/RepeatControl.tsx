"use client";

import { useId, useState } from "react";
import { describeRepeatRule, MAX_REPEAT_COUNT, MAX_REPEAT_INTERVAL, nextOccurrenceAt, type RepeatEvery, type RepeatRule } from "@/lib/repeatPosts";

const FIELD = "rounded-lg border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] px-2.5 py-2 text-sm text-[var(--poskoo-ink)] focus:border-[var(--poskoo-violet)] focus:outline-none";

/**
 * Repeat rule of a post: every N days / weeks / months, until a date or for a number of times.
 * `firstAt` = the time picked for the first post (null = none yet), used to show the next date.
 */
export default function RepeatControl({ value, onChange, firstAt, timeZone, disabled = false }: {
  value: RepeatRule | null;
  onChange: (next: RepeatRule | null) => void;
  firstAt: Date | null;
  timeZone?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const ends = value?.count ? "count" : value?.until ? "until" : "never";
  const next = value && firstAt && !Number.isNaN(firstAt.getTime()) ? nextOccurrenceAt(value, firstAt, { timeZone: timeZone || undefined, done: 1 }) : null;
  const unit = value ? (value.interval === 1 ? value.every : `${value.every}s`) : "";

  function setEvery(every: string) {
    if (every === "none") return onChange(null);
    onChange({ every: every as RepeatEvery, interval: value?.interval ?? 1, until: value?.until ?? null, count: value?.count ?? null });
  }
  function setEnds(kind: string) {
    if (!value) return;
    if (kind === "count") return onChange({ ...value, until: null, count: value.count ?? 5 });
    if (kind === "until") {
      const base = firstAt && !Number.isNaN(firstAt.getTime()) ? firstAt : new Date();
      const d = new Date(base.getTime() + 30 * 86_400_000);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return onChange({ ...value, count: null, until: value.until ?? iso });
    }
    onChange({ ...value, until: null, count: null });
  }

  const [countText, setCountText] = useState<string | null>(null);

  return (
    <div data-repeat-control>
      <label htmlFor={`${id}-every`} className="text-sm font-medium text-[var(--poskoo-ink)]">Repeat (optional)</label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select id={`${id}-every`} value={value?.every ?? "none"} disabled={disabled} onChange={(e) => setEvery(e.target.value)} className={FIELD}>
          <option value="none">Does not repeat</option>
          <option value="day">Daily</option>
          <option value="week">Weekly</option>
          <option value="month">Monthly</option>
        </select>
        {value && (
          <label className="flex items-center gap-2 text-sm text-[var(--poskoo-ink)]">
            <span>every</span>
            <input
              type="number"
              min={1}
              max={MAX_REPEAT_INTERVAL}
              value={value.interval}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, interval: Math.min(Math.max(Math.round(Number(e.target.value) || 1), 1), MAX_REPEAT_INTERVAL) })}
              aria-label={`Repeat every how many ${value.every}s`}
              className={`w-16 ${FIELD}`}
            />
            <span>{unit}</span>
          </label>
        )}
      </div>
      {value && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`${id}-ends`} className="text-sm text-[var(--poskoo-ink)]">Ends</label>
          <select id={`${id}-ends`} value={ends} disabled={disabled} onChange={(e) => setEnds(e.target.value)} className={FIELD}>
            <option value="never">Never</option>
            <option value="until">On a date</option>
            <option value="count">After a number of posts</option>
          </select>
          {ends === "until" && (
            <input
              type="date"
              value={value.until ?? ""}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, until: e.target.value || null })}
              aria-label="Last day of the repeat"
              className={FIELD}
            />
          )}
          {ends === "count" && (
            <label className="flex items-center gap-2 text-sm text-[var(--poskoo-ink)]">
              <input
                type="number"
                min={2}
                max={MAX_REPEAT_COUNT}
                value={countText ?? String(value.count ?? 2)}
                disabled={disabled}
                onChange={(e) => {
                  // Shown as typed ("1" on the way to "12"); the rule itself always holds an allowed number.
                  setCountText(e.target.value);
                  onChange({ ...value, count: Math.min(Math.max(Math.round(Number(e.target.value) || 2), 2), MAX_REPEAT_COUNT) });
                }}
                onBlur={() => setCountText(null)}
                aria-label="Number of posts in the repeat, the first one included"
                className={`w-20 ${FIELD}`}
              />
              <span>posts in total</span>
            </label>
          )}
        </div>
      )}
      <p className="mt-1 text-xs text-[var(--poskoo-muted)]" aria-live="polite">
        {!value
          ? "Post this again on a schedule: same caption, media and channels."
          : !firstAt
            ? `${describeRepeatRule(value)}. Pick a time for the first post.`
            : next
              ? `${describeRepeatRule(value)}. After the first post, the next one is ${next.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. Each next post appears on the calendar when the one before it has gone out; delete it there to stop the repeat.`
              : `${describeRepeatRule(value)}. With this end, only the first post goes out.`}
      </p>
    </div>
  );
}
