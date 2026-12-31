import type { CSSProperties, ReactNode } from "react";
import { lexend, outfit } from "@/lib/fonts";
import landing from "@/app/landing.module.css";
import s from "./site.module.css";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import Breadcrumbs from "./Breadcrumbs";
import { StackTables } from "./site/StackTables";
import { PillLinks } from "./site/sections/PillLinks";
import { relatedPagesFor } from "./site/relatedPages";

// Existing components style themselves with the generic token names
// (--surface, --brand, …). Inside the landing wrapper we bridge those names to
// the Poskoo palette so every child inherits the brand colours. No new colours —
// same values as globals.css maps them to in .app-theme.
const tokenBridge = {
  "--bg": "var(--poskoo-paper)",
  "--surface": "var(--poskoo-card)",
  "--surface-2": "var(--poskoo-band)",
  "--ink-2": "var(--poskoo-muted)",
  "--brand": "var(--poskoo-violet)",
  "--brand-2": "var(--poskoo-coral)",
  "--ok": "var(--poskoo-green)",
  "--warn": "var(--poskoo-coral)",
} as CSSProperties;

/**
 * Shared chrome for every public page: the landing's header and footer, the
 * landing wrapper (paper background, Instrument fonts, pill buttons) and a
 * centered main column. Pages render their sections inside.
 */
export default function PublicShell({
  children,
  breadcrumbs,
  className,
}: {
  children: ReactNode;
  /** Extra class on the root, e.g. s.sched for the platform scheduler pages. */
  className?: string;
  breadcrumbs?: { name: string; path: string }[];
}) {
  // Home is always first; the prop never includes it.
  const crumbs =
    breadcrumbs && breadcrumbs.length > 0 ? [{ name: "Home", path: "/" }, ...breadcrumbs] : null;
  const related = relatedPagesFor(breadcrumbs?.at(-1)?.path);
  return (
    <div
      className={`${landing.landing} ipSite ${s.shell} ${outfit.variable} ${lexend.variable}${className ? ` ${className}` : ""}`}
      style={tokenBridge}
    >
      <div className="wrap ipNav">
        <SiteHeader />
      </div>
      <main className={`wrap ${s.main}`}>
        {crumbs && (
          <Breadcrumbs items={crumbs.map((c) => ({ name: c.name, href: c.path }))} />
        )}
        {children}
        {related.length > 0 && <PillLinks title="Related" links={related} center />}
        <StackTables />
      </main>
      <div className="wrap">
        <SiteFooter />
      </div>
    </div>
  );
}
