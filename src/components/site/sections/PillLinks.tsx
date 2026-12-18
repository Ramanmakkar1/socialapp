import type { ReactNode } from "react";
import { PillLink, type SectionLink } from "./parts";

/**
 * Turns a list of links into one tidy row of pill links (wraps on desktop, scrolls sideways on phones when
 * `scroll` is set). Anchor text and targets are rendered exactly as given; the arrow is drawn by CSS so it is
 * not part of the link text. `title` adds a small label before the row ("Keep exploring", "Related").
 */
export function PillLinks({ links, title, label, center, scroll, className }: {
  links: SectionLink[]; title?: ReactNode; label?: string; center?: boolean; scroll?: boolean; className?: string;
}) {
  const cls = ["chLinks", "secPills", center ? "secCenter" : "", scroll ? "secScroll" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <nav className={cls} aria-label={label ?? (typeof title === "string" ? title : "Related pages")}>
      {title ? <span className="secPillsTitle">{title}</span> : null}
      {links.map((l) => <PillLink key={l.href + String(l.label)} {...l} />)}
    </nav>
  );
}
