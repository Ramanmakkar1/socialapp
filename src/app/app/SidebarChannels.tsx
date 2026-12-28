"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BarChart3, CalendarDays, ChevronRight, Settings2 } from "lucide-react";
import { NetworkLogo } from "@/components/NetworkLogo";
import { channelHref, groupChannelsByCustomer, type SidebarChannel } from "@/lib/sidebarChannelsShared";
import styles from "./shell.module.css";
import prefStyles from "./channels/channelPrefs.module.css";

/** The network's own logo: with many channels under the same name, that is what tells them apart. */
function Avatar({ c }: { c: SidebarChannel }) {
  return <NetworkLogo id={c.platform} size={28} />;
}

// "Channels · N": one row per connected account (network logo, name, scheduled count).
// A row opens to that channel's Publish (queue / drafts / sent) and Insights; the open row follows the route.
export default function SidebarChannels({
  channels,
  reconnectHrefs,
  connect,
}: {
  channels: SidebarChannel[];
  /** platform -> one-click reconnect URL, for rows that are not active. */
  reconnectHrefs: Record<string, string>;
  /** The "Connect a channel" dialog trigger (server-rendered). */
  connect: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  return (
    <section className={styles.channels} aria-labelledby="sidebar-channels">
      <p id="sidebar-channels" className={styles.channelsTitle}>
        <span>Channels</span>
        {channels.length > 0 && <span className={styles.channelsCount}>· {channels.length}</span>}
      </p>
      <ul className={styles.channelList}>
        {groupChannelsByCustomer(channels).flatMap((group) => [
          ...(group.customer ? [<li key={`customer-${group.customer}`} className={prefStyles.customerHead} title={group.customer}>{group.customer}</li>] : []),
          ...group.channels.map((c, i) => {
          const ok = c.status === "active";
          const key = c.id ?? `${c.platform}-${i}`;
          if (!ok) {
            return (
              <li key={key}>
                {/* Reconnect = the same one-click connect as the Connect dialog (full navigation). */}
                <a href={reconnectHrefs[c.platform] ?? "/app/settings"} className={styles.channel} title={`${c.name} needs to be reconnected`}>
                  <Avatar c={c} />
                  <span className={styles.channelName}>{c.name}</span>
                  <span className={styles.channelWarn}>Reconnect</span>
                </a>
              </li>
            );
          }
          const href = channelHref(c);
          // Insights splits posts and growth per connected account (?account=<social_accounts id>).
          const insightsHref = c.id && !c.id.startsWith("yt-") ? `/app/insights?account=${encodeURIComponent(c.id)}` : "/app/insights";
          const here = Boolean(c.slug) && pathname === href;
          return (
            <li key={key}>
              <details className={`${styles.channelItem} ${c.disabled ? prefStyles.disabled : ""}`} open={here || undefined}>
                <summary className={`${styles.channel} ${here ? styles.channelActive : ""}`} title={`${c.name} · ${c.platform}${c.disabled ? " · turned off" : ""}`}>
                  <Avatar c={c} />
                  <span className={styles.channelName}>{c.name}</span>
                  {c.disabled ? <span className={prefStyles.offTag}>Off</span> : c.scheduled > 0 && <span className={styles.channelCount} aria-label={`${c.scheduled} scheduled`}>{c.scheduled}</span>}
                  <ChevronRight width={14} height={14} aria-hidden="true" className={styles.channelChevron} />
                </summary>
                <div className={styles.channelSub}>
                  <Link href={href} className={styles.channelSubItem} aria-current={here ? "page" : undefined}>
                    <CalendarDays width={15} height={15} aria-hidden="true" />
                    <span className={styles.navLabel}>Publish</span>
                    {c.scheduled > 0 && <span className={styles.channelCount}>{c.scheduled}</span>}
                  </Link>
                  <Link href={insightsHref} className={styles.channelSubItem}>
                    <BarChart3 width={15} height={15} aria-hidden="true" />
                    <span className={styles.navLabel}>Insights</span>
                  </Link>
                  {c.slug && (
                    <Link href={`${href}#preferences`} className={styles.channelSubItem}>
                      <Settings2 width={15} height={15} aria-hidden="true" />
                      <span className={styles.navLabel}>Preferences</span>
                    </Link>
                  )}
                </div>
              </details>
            </li>
          );
          }),
        ])}
        <li className={styles.channelConnect}>{connect}</li>
      </ul>
    </section>
  );
}
