import type { CSSProperties } from "react";

/** Columns for a group of `n` cards when at most `max` fit: never leave one card alone on the last row
 *  (a short last row is centred by the grid, so it sits balanced under the full ones). */
export function hubColumns(n: number, max: number): number {
  for (let c = max; c >= Math.max(2, max - 2); c--) if (n <= c || n % c !== 1) return c;
  return max;
}

/** Inline custom properties read by `.grid` in tools.module.css at each breakpoint. */
export const hubGridStyle = (n: number) =>
  ({ "--c6": hubColumns(n, 6), "--c5": hubColumns(n, 5), "--c4": hubColumns(n, 4), "--c3": hubColumns(n, 3) }) as CSSProperties;
