"use client";

import { useId, useRef, useState } from "react";

/** Pick the frame of the attached video that is shown as its cover (TikTok and Instagram Reels). */
export default function VideoCover({ url, value, onChange, names }: {
  url: string;
  /** Milliseconds from the start; 0 = first frame. */
  value: number;
  onChange: (ms: number) => void;
  /** "TikTok and Instagram": the ticked networks that take a cover. */
  names: string;
}) {
  const id = useId();
  const ref = useRef<HTMLVideoElement>(null);
  const [durationMs, setDurationMs] = useState(0);
  // The very last frame often can't be read, so the slider stops just before it.
  const max = Math.max(0, durationMs - 100);
  const show = (ms: number) => {
    if (ref.current) ref.current.currentTime = ms / 1000;
  };

  return (
    <div className="mt-3 flex items-center gap-3 rounded-xl border border-[var(--poskoo-line)] bg-[var(--poskoo-card)] p-3">
      <video
        ref={ref}
        src={url}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="h-28 w-20 shrink-0 rounded-lg bg-black object-cover"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDurationMs(Number.isFinite(d) ? Math.floor(d * 1000) : 0);
          show(value);
        }}
      />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm font-medium text-[var(--poskoo-ink)]">Cover image</label>
        <input
          id={id}
          type="range"
          min={0}
          max={max}
          step={100}
          value={Math.min(value, max)}
          disabled={max === 0}
          aria-valuetext={`${(value / 1000).toFixed(1)} seconds`}
          onChange={(e) => {
            const ms = Number(e.target.value);
            show(ms);
            onChange(ms);
          }}
          className="mt-2 w-full accent-[var(--poskoo-violet)]"
        />
        <p className="m-0 mt-1 text-xs text-[var(--poskoo-muted)]">
          {value > 0 ? `Frame at ${(value / 1000).toFixed(1)} s.` : "First frame."} Slide to pick the picture people see first on {names}.
        </p>
      </div>
    </div>
  );
}
