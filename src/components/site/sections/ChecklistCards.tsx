import type { ReactNode } from "react";
import { CheckIcon } from "./parts";

/**
 * Checklist lines as small white cards with a red check tile (the inner-page `.ipChecks` style), in an
 * auto-fit grid. `cross` shows a muted cross instead (for "without" lists). `title` adds an h3 above.
 */
export function ChecklistCards({ items, title, cross, label }: { items: ReactNode[]; title?: ReactNode; cross?: boolean; label?: string }) {
  const list = (
    <ul className={cross ? "ipChecks secChecks secCross" : "ipChecks secChecks"} aria-label={label}>
      {items.map((it, i) => (
        <li key={i}>
          {cross ? (
            <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden="true"><path d="M5 5l8 8M13 5l-8 8" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" /></svg>
          ) : <CheckIcon />}
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
  if (!title) return list;
  return <div className="secCheckBlock"><h3>{title}</h3>{list}</div>;
}
