// Lead export mock-up for the WP4 auto-reply / lead pages, built from the homepage mock classes. Sample data only.
import { Check, Download, Mail } from "lucide-react";
import m from "@/components/home/homeMocks.module.css";

/** Contacts ready to export as CSV, each with the keyword that captured it. */
export function MockExport() {
  const rows: [string, string][] = [["riya@example.com", "GUIDE"], ["sam@example.com", "MENU"]];
  return (
    <div className={m.mock} role="img" aria-label="An example export card: two captured contacts with their keywords and a Download CSV button">
      <div className={m.inner} aria-hidden="true">
        <div className={m.card}>
          <div className={m.rowTight}><p className={m.title}>Export</p><span className={`${m.pill} ${m.mint}`}><Check width={11} height={11} strokeWidth={2.4} />2 contacts</span></div>
          {rows.map(([mail, kw]) => (
            <div className={m.row} key={mail}><span className={m.avatar}><Mail width={11} height={11} /></span><span className={m.grow}>{mail}</span><span className={`${m.pill} ${m.sand}`}>{kw}</span></div>
          ))}
          <span className={`${m.pill} ${m.darkPill} ${m.center}`}><Download width={11} height={11} />Download CSV</span>
        </div>
      </div>
    </div>
  );
}

/** Engagement for one post: likes, comments and saves against reach. Example figures. */
export function MockEngagement() {
  const rows: [string, string][] = [["Likes", "212"], ["Comments", "38"], ["Saves", "54"], ["Reach", "2.4k"]];
  return (
    <div className={m.mock} role="img" aria-label="An example engagement card for one post: 212 likes, 38 comments and 54 saves against a reach of 2.4k, an engagement rate of 12.7%">
      <div className={m.inner} aria-hidden="true">
        <div className={m.card}>
          <div className={m.rowTight}><p className={m.title}>Engagement</p><span className={`${m.pill} ${m.sand}`}>Example</span></div>
          <div className={m.metrics}>{rows.map(([k, v]) => <span key={k}><b>{v}</b>{k}</span>)}</div>
          <div className={m.rowTight}><span className={m.sub}>Engagement rate</span><span className={`${m.pill} ${m.mint}`}>12.7%</span></div>
        </div>
      </div>
    </div>
  );
}
