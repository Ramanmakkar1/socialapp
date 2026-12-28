// The frame of an attached video used as its cover, in milliseconds from the start. Stored on the
// media item (scheduled_posts.media[].coverMs) and sent to TikTok (video_cover_timestamp_ms) and
// Instagram Reels (thumb_offset). Pure and client-safe.

const MAX_COVER_MS = 4 * 60 * 60_000;

/** A usable cover time, or undefined for "first frame" (the networks' own default) and bad values. */
export function coverMsOf(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const ms = Math.round(v);
  return ms > 0 && ms <= MAX_COVER_MS ? ms : undefined;
}

/** { url: coverMs } of stored media, the shape savePost takes (like the alt texts). */
export function coversOf(media: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of Array.isArray(media) ? (media as { url?: unknown; coverMs?: unknown }[]) : []) {
    const ms = coverMsOf(item?.coverMs);
    if (typeof item?.url === "string" && ms) out[item.url] = ms;
  }
  return out;
}
