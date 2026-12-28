"use client";

// Dashboard charts: posts per day (stacked bars), posts per network (ring) and the small line in a number tile.
import { useState } from "react";
import { NetworkLogo } from "@/components/NetworkLogo";
import { ringParts, type DayBar, type NetworkShare } from "@/lib/homeChartsShared";
import { PLATFORM_LABEL } from "./publish/calendarUtils";
import styles from "./homeCharts.module.css";

const fmt = (n: number) => n.toLocaleString("en-US");
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const nameOf = (platform: string | null) => (platform === null ? "Other" : (PLATFORM_LABEL[platform] ?? platform));

/** Whole-number axis: 2 or 3 clean steps up to at least `max`. */
function axisTicks(max: number): number[] {
  const raw = Math.max(1, max / 3);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, ([1, 2, 5, 10].find((f) => f * pow >= raw) ?? 10) * pow);
  const ticks = [0];
  while (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

export function PostBars({ bars }: { bars: DayBar[] }) {
  const ticks = axisTicks(Math.max(...bars.map((b) => b.published + b.failed), 1));
  const top = ticks[ticks.length - 1];
  const anyFailed = bars.some((b) => b.failed > 0);
  return (
    <figure className={styles.bars} aria-label="Posts per day, last 30 days">
      {anyFailed && (
        <div className={styles.legend}>
          <span><i className={styles.published} aria-hidden="true" /> Published</span>
          <span><i className={styles.failed} aria-hidden="true" /> Failed</span>
        </div>
      )}
      <div className={styles.plot}>
        {ticks.map((t) => (
          <span key={t} className={styles.grid} style={{ bottom: `${(t / top) * 100}%` }} aria-hidden="true"><b>{fmt(t)}</b></span>
        ))}
        <div className={styles.cols}>
          {bars.map((b, i) => {
            const text = `${shortDay(b.day)}: ${fmt(b.published)} published${b.failed ? `, ${fmt(b.failed)} failed` : ""}`;
            const busy = b.published + b.failed > 0;
            return (
              <div key={b.day} className={styles.col} tabIndex={busy ? 0 : -1} aria-label={text}>
                {b.failed > 0 && <span className={`${styles.bar} ${styles.failed}`} style={{ height: `${(b.failed / top) * 100}%` }} />}
                {b.published > 0 && <span className={`${styles.bar} ${styles.published}`} style={{ height: `${(b.published / top) * 100}%` }} />}
                <span className={`${styles.tip} ${i > bars.length * 0.65 ? styles.tipLeft : ""}`} aria-hidden="true">
                  <strong>{fmt(b.published)} published</strong>
                  {b.failed > 0 && <strong>{fmt(b.failed)} failed</strong>}
                  <span>{shortDay(b.day)}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className={styles.days} aria-hidden="true">
        {[0, Math.floor((bars.length - 1) / 2), bars.length - 1].map((i) => <span key={i}>{shortDay(bars[i].day)}</span>)}
      </div>
      <table className="sr-only">
        <caption>Posts per day</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Published</th><th scope="col">Failed</th></tr></thead>
        <tbody>{bars.map((b) => <tr key={b.day}><th scope="row">{shortDay(b.day)}</th><td>{b.published}</td><td>{b.failed}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export function NetworkRing({ networks }: { networks: NetworkShare[] }) {
  const [active, setActive] = useState<number | null>(null);
  const parts = ringParts(networks);
  const rest = networks.slice(parts.filter((p) => p.platform !== null).length);
  const total = networks.reduce((s, n) => s + n.count, 0);
  const shown = active === null ? null : parts[active];
  // The circle is 100 units around; a small gap keeps neighbours apart (none when there is one part).
  const gap = parts.length > 1 ? 1.2 : 0;
  return (
    <div className={styles.ringWrap} onPointerLeave={() => setActive(null)}>
      <div className={styles.ring}>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          {parts.map((p, i) => (
            <circle
              key={p.platform ?? "other"}
              cx="20" cy="20" r="15.9155"
              pathLength={100}
              className={styles.arc}
              data-slot={p.platform === null ? "other" : i + 1}
              data-dim={active !== null && active !== i ? "" : undefined}
              strokeDasharray={`${Math.max(0.5, p.share * 100 - gap)} 100`}
              strokeDashoffset={-(p.start * 100 + gap / 2)}
              onPointerEnter={() => setActive(i)}
            />
          ))}
        </svg>
        <p className={styles.ringText} aria-hidden="true">
          <strong>{fmt(shown ? shown.count : total)}</strong>
          <span>{shown ? nameOf(shown.platform) : total === 1 ? "post" : "posts"}</span>
        </p>
      </div>
      <ul className={styles.shares} aria-label={`${fmt(total)} posts by network`}>
        {parts.map((p, i) => (
          <li key={p.platform ?? "other"} data-on={active === i ? "" : undefined} onPointerEnter={() => setActive(i)}>
            <i className={styles.key} data-slot={p.platform === null ? "other" : i + 1} aria-hidden="true" />
            {p.platform !== null && <NetworkLogo id={p.platform} size={22} />}
            <span className={styles.shareName}>
              {nameOf(p.platform)}
              {p.platform === null && (
                <span className={styles.restLogos}>
                  {rest.slice(0, 5).map((r) => <NetworkLogo key={r.platform} id={r.platform} size={18} />)}
                  <span className="sr-only">{rest.map((r) => nameOf(r.platform)).join(", ")}</span>
                </span>
              )}
            </span>
            <b>{fmt(p.count)}</b>
            <span className={styles.sharePct}>{Math.round(p.share * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The last 14 days as a small line under a tile's number. */
export function TileLine({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1);
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 94 - (v / max) * 84;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const quiet = values.every((v) => v === 0);
  return (
    <span className={styles.line} role="img" aria-label={`${label}, last ${values.length} days: ${values.join(", ")}`} data-quiet={quiet ? "" : undefined}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {!quiet && <path d={`${line} L100,100 L0,100 Z`} className={styles.lineArea} />}
        <path d={line} className={styles.linePath} vectorEffect="non-scaling-stroke" />
      </svg>
      {!quiet && <i style={{ top: `${y(values[values.length - 1])}%` }} aria-hidden="true" />}
    </span>
  );
}
