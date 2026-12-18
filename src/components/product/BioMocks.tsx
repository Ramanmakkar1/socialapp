// Link-in-bio editor mock-ups for /instagram-link-in-bio (WP4), built from the homepage mock classes.
// Sample content only; each is one image for assistive tech.
import type { ReactNode } from "react";
import { Check, Link2, MousePointerClick, User } from "lucide-react";
import m from "@/components/home/homeMocks.module.css";

function Mock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={m.mock} role="img" aria-label={label}>
      <div className={m.inner} aria-hidden="true">{children}</div>
    </div>
  );
}
const Ok = () => <Check width={11} height={11} strokeWidth={2.4} />;

/** Step 1: claiming the page handle. */
export function MockBioHandle() {
  return (
    <Mock label="The Link in bio screen with the handle field set to poskoo.com/@yourname and marked available">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Link in bio</p><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        <span className={m.sub}>Your page address</span>
        <div className={m.field}><User width={12} height={12} />poskoo.com/@yourname</div>
        <div className={m.rowTight}><span className={m.sub}>Handle</span><span className={`${m.pill} ${m.mint}`}><Ok />Available</span></div>
      </div>
    </Mock>
  );
}

/** Step 2: labels and links in the editor. */
export function MockBioLinks() {
  const rows: [string, string][] = [["Shop the collection", "https://your.shop/new"], ["Book a call", "https://cal.com/you"]];
  return (
    <Mock label="The link editor with two links, Shop the collection and Book a call, each with a full https address">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Links</p><span className={`${m.pill} ${m.darkPill}`}>+ Add link</span></div>
        {rows.map(([label, url]) => (
          <div className={m.row} key={label}><span className={m.avatar}><Link2 width={11} height={11} /></span><span className={m.grow}><b>{label}</b><span className={m.sub}>{url}</span></span></div>
        ))}
      </div>
    </Mock>
  );
}

/** Step 3: theme and publish. */
export function MockBioTheme() {
  return (
    <Mock label="Theme choices Sunrise, Mint, Lilac and Ink with Mint picked, and the Publish my page switch turned on">
      <div className={m.card}>
        <p className={m.title}>Theme</p>
        <div className={m.chips}>{["Sunrise", "Mint", "Lilac", "Ink"].map((t) => <span key={t} className={`${m.pill} ${t === "Mint" ? m.darkPill : m.line}`}>{t}</span>)}</div>
        <div className={m.rowTight}><span className={m.grow}><b>Publish my page</b></span><span className={m.toggle}><i /></span></div>
        <span className={`${m.pill} ${m.mint} ${m.center}`}><Ok />Page is live</span>
      </div>
    </Mock>
  );
}

/** Clicks per link and the page total. */
export function MockBioClicks() {
  const rows: [string, string][] = [["Free guide", "128"], ["Shop", "86"], ["Book a call", "41"]];
  return (
    <Mock label="Example click counts per link: Free guide 128, Shop 86, Book a call 41, and 255 tracked clicks in total">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Clicks</p><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        {rows.map(([label, n]) => (
          <div className={m.row} key={label}><span className={m.avatar}><MousePointerClick width={11} height={11} /></span><span className={m.grow}>{label}</span><b>{n}</b></div>
        ))}
        <div className={m.rowTight}><span className={m.sub}>Total tracked clicks</span><span className={`${m.pill} ${m.mint}`}>255</span></div>
      </div>
    </Mock>
  );
}
