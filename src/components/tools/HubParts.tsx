// Shared pieces of the free-tool hubs (/tools and /tools/<network>-tools), 2026-12-18 redesign: a real photo
// with a mock-up of the hub's tools in the hero, icon-tile tool cards, and each task group as a row with a
// photo beside its cards (the homepage's photo-and-text rhythm).
import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import m from "@/components/home/homeMocks.module.css";
import { MediaBlock } from "@/components/site/MediaBlock";
import { pickFrom, type Media } from "@/components/site/media";
import { hubColumns, hubGridStyle } from "./hubGrid";
import { toolByHref, type ToolCategory, type ToolIconName } from "./registry";
import { ToolIcon } from "./ToolIcon";
import { ROW_PHOTOS } from "./toolKind";
import t from "./tools.module.css";

type HubTool = { href: string; name: string; text: string };

const iconOf = (href: string): { icon: ToolIconName; category: ToolCategory } => {
  const tool = toolByHref(href);
  return { icon: tool?.icon ?? "sparkles", category: tool?.category ?? "create" };
};

/** Hero mock-up: the first tools of the hub as a short list, each opened and checked. */
function HubMock({ logo, title, tools }: { logo?: string; title: string; tools: HubTool[] }) {
  const shown = tools.slice(0, 4);
  return (
    <div className={m.mock} role="img" aria-label={`${title}: ${shown.map((x) => x.name).join(", ")}`}>
      <div className={m.inner} aria-hidden="true">
        <div className={m.card}>
          <div className={m.rowTight}>
            <span className={m.row}>{logo ? <span className={m.logo}><BrandLogo id={logo} size={14} /></span> : null}<b>{title}</b></span>
            <span className={`${m.pill} ${m.sand}`}>Free</span>
          </div>
          {shown.map((x) => {
            const { icon } = iconOf(x.href);
            return (
              <div key={`${x.href}-${x.name}`} className={m.row}>
                <span className={t.tmIcon}><ToolIcon name={icon} size={13} /></span>
                <span className={m.grow}>{x.name}</span>
                <span className={`${m.pill} ${m.mint}`}><Check width={11} height={11} strokeWidth={2.4} />Open</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function HubHeroArt({ media, logo, title, tools }: { media: Media; logo?: string; title: string; tools: HubTool[] }) {
  return (
    <div className="hero-art">
      <MediaBlock media={media} priority ratio="4 / 3" mock={<HubMock logo={logo} title={title} tools={tools} />} />
    </div>
  );
}

/** One tool card: icon tile, name, one line, the open link. */
export function HubToolCard({ tool, go = "Open the free tool" }: { tool: HubTool; go?: ReactNode }) {
  const { icon, category } = iconOf(tool.href);
  return (
    <Link className={`${t.card} ${t[`acc_${category}`]}`} href={tool.href}>
      <span className={t.cardTop}>
        <span className={`${t.cardIcon} ${t[`cat_${category}`]}`} aria-hidden="true"><ToolIcon name={icon} /></span>
        <b>{tool.name}</b>
      </span>
      <p>{tool.text}</p>
      <span className={t.go}>
        {go} <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}

export function HubGrid({ tools }: { tools: HubTool[] }) {
  return (
    <ul className={`${t.grid} ${t.hubCards}`} style={hubGridStyle(tools.length)}>
      {tools.map((tool) => (
        <li key={`${tool.href}-${tool.name}`}>
          <HubToolCard tool={tool} />
        </li>
      ))}
    </ul>
  );
}

/** A task group as a row: photo and the group's title beside its cards (photos alternate sides). */
export function HubGroup({ id, title, intro, tools, index, seed, hero }: { id: string; title: string; intro: string; tools: HubTool[]; index: number; seed: string; hero: Media }) {
  const pool = ROW_PHOTOS.filter((p) => p.name.replace(/-card$/, "") !== hero.name.replace(/-card$/, ""));
  const media = pickFrom(pool.slice(index % pool.length).concat(pool.slice(0, index % pool.length)), `${seed}`);
  return (
    <div id={id} className={`${t.hubGroup}${index % 2 ? ` ${t.hubGroupRev}` : ""}`}>
      <div className={t.hubAside}>
        <MediaBlock media={media} ratio="4 / 3" />
        <div className="head">
          <h3>{title}</h3>
          <p>{intro}</p>
        </div>
      </div>
      <ul className={t.hubList} style={{ ["--hc4" as string]: hubColumns(tools.length, 4), ["--hc3" as string]: hubColumns(tools.length, 3) }}>
        {tools.map((tool) => (
          <li key={`${tool.href}-${tool.name}`}>
            <HubToolCard tool={tool} />
          </li>
        ))}
      </ul>
    </div>
  );
}
