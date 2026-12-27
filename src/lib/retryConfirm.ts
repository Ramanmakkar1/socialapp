// Client-safe: the second step of "Retry" when the post may already be live (src/lib/postRetry.ts).
export type RetryAnswer = { ok: boolean; error?: string; unconfirmed?: string };

/** Retry, and only when the server says the post may be live ask once and retry that exact failure. */
export async function retryWithConfirm(
  retry: (confirm?: string) => Promise<RetryAnswer>,
  ask: (question: string) => boolean = (q) => window.confirm(q),
): Promise<RetryAnswer> {
  const first = await retry();
  if (first.ok || !first.unconfirmed) return first;
  if (!ask(`${first.error}\n\nRetry anyway?`)) return { ok: false, error: "Not retried." };
  return retry(first.unconfirmed);
}
