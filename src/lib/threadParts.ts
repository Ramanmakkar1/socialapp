// Shared (client + server): the extra parts of a post ("thread"): clean-up and per-network limits.
// The composer's ThreadEditor and savePost both use these, so the editor shows the same problem the
// server would refuse. The worker that sends the parts is src/lib/postChain.ts (server only).
import { capabilitiesOf } from "@/lib/networks/capabilities";
import { checkCaption, PLATFORMS, type PlatformId } from "@/lib/platforms";

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export type ThreadPart = { text: string; media: string[]; delayMinutes: number };

export const MAX_THREAD_PARTS = 25;
/** Follow-ups that go out as comments can have a shorter limit than the post itself (LinkedIn comments: 1,250). */
const FOLLOWUP_MAX: Partial<Record<PlatformId, number>> = { linkedin: 1250 };

export const MAX_PART_DELAY_MINUTES = 7 * 24 * 60;

/** Composer / API input -> clean parts (empty parts dropped, delay clamped to 0..7 days). */
export function parseThread(raw: unknown): ThreadPart[] {
  if (!Array.isArray(raw)) return [];
  const out: ThreadPart[] = [];
  for (const item of raw) {
    const row = typeof item === "string" ? { text: item } : obj(item);
    const text = typeof row.text === "string" ? row.text.trim() : "";
    const media = Array.isArray(row.media) ? row.media.filter((u): u is string => typeof u === "string" && u.trim() !== "").map((u) => u.trim()).slice(0, 4) : [];
    if (!text && media.length === 0) continue;
    const delay = Math.round(Number(row.delayMinutes ?? row.delay_minutes ?? 0));
    out.push({ text, media, delayMinutes: Number.isFinite(delay) ? Math.min(Math.max(delay, 0), MAX_PART_DELAY_MINUTES) : 0 });
  }
  return out;
}

/**
 * Per-network limits for the parts: number of parts and each part's length (same counter as the
 * main caption). `platforms` = only the selected networks that take follow-ups; the others ignore
 * the thread.
 */
export function threadPartsError(platforms: PlatformId[], parts: ThreadPart[], maxOverride: Partial<Record<string, number | null>> = {}): string | null {
  if (parts.length === 0) return null;
  if (parts.length > MAX_THREAD_PARTS) return `A thread can have up to ${MAX_THREAD_PARTS} extra parts.`;
  for (const platform of platforms) {
    const cap = capabilitiesOf(platform);
    const label = PLATFORMS[platform]?.label ?? platform;
    if (parts.length > cap.maxFollowups) {
      return `${label} takes up to ${cap.maxFollowups} ${cap.comment ? "follow-up comments" : "thread parts"} after the post. Remove some parts or untick ${label}.`;
    }
    for (let i = 0; i < parts.length; i += 1) {
      if (!parts[i].text) return `Part ${i + 2} of the thread needs text for ${label}.`;
      const check = checkCaption(platform, parts[i].text, FOLLOWUP_MAX[platform] ?? maxOverride[platform] ?? null);
      if (check.errors.length > 0) return `Part ${i + 2} of the thread: ${check.errors[0]}`;
    }
  }
  return null;
}

/** The tightest character limit among the networks a part goes to (for the per-part counter). */
export function threadPartLimit(platforms: PlatformId[], maxOverride: Partial<Record<string, number | null>> = {}): { max: number; platform: PlatformId } | null {
  let best: { max: number; platform: PlatformId } | null = null;
  for (const platform of platforms) {
    const over = FOLLOWUP_MAX[platform] ?? maxOverride[platform];
    const max = typeof over === "number" && over > 0 ? over : PLATFORMS[platform].captionMax;
    if (!best || max < best.max) best = { max, platform };
  }
  return best;
}

export const THREAD_DELAY_CHOICES: { minutes: number; label: string }[] = [
  { minutes: 0, label: "Right away" },
  { minutes: 1, label: "1 minute later" },
  { minutes: 5, label: "5 minutes later" },
  { minutes: 15, label: "15 minutes later" },
  { minutes: 30, label: "30 minutes later" },
  { minutes: 60, label: "1 hour later" },
  { minutes: 180, label: "3 hours later" },
  { minutes: 720, label: "12 hours later" },
  { minutes: 1440, label: "1 day later" },
  { minutes: 4320, label: "3 days later" },
  { minutes: 10080, label: "1 week later" },
];

export function threadDelayLabel(minutes: number): string {
  const known = THREAD_DELAY_CHOICES.find((c) => c.minutes === minutes);
  if (known) return known.label;
  if (minutes % 1440 === 0) return `${minutes / 1440} days later`;
  if (minutes % 60 === 0) return `${minutes / 60} hours later`;
  return `${minutes} minutes later`;
}

/**
 * Strict check for API callers (REST v1, MCP): unlike parseThread, which quietly cleans composer
 * input, this names the first thing that is wrong. null = fine. `null` / [] mean "no thread".
 */
export function threadInputError(raw: unknown): string | null {
  if (raw === null) return null;
  if (!Array.isArray(raw)) return "thread must be a list of parts: text, or { text, delayMinutes }.";
  if (raw.length > MAX_THREAD_PARTS) return `thread can have up to ${MAX_THREAD_PARTS} parts after the main post.`;
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    const row = typeof item === "string" ? { text: item } : obj(item);
    if (typeof row.text !== "string" || row.text.trim() === "") return `thread[${i}].text is required.`;
    const delay = row.delayMinutes;
    if (delay !== undefined && (typeof delay !== "number" || !Number.isInteger(delay) || delay < 0 || delay > MAX_PART_DELAY_MINUTES)) {
      return `thread[${i}].delayMinutes must be a whole number from 0 to ${MAX_PART_DELAY_MINUTES} (7 days).`;
    }
    if (row.media !== undefined && (!Array.isArray(row.media) || row.media.length > 4 || row.media.some((u) => typeof u !== "string"))) {
      return `thread[${i}].media must be a list of up to 4 public https links.`;
    }
  }
  return null;
}
