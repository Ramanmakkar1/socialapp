// Tool-page visuals (QA #61, #63, #64): the hero icon tile, the "How to use" step visuals and the de-duplicated
// "Why use it" bento art. Step visuals are small interface sketches (fields, chips, buttons, meters) drawn in
// HTML/CSS in the homepage mock-up style, picked from what each step actually asks the reader to do. No
// characters, no new copy: every visual is one labelled image whose inner parts are hidden from assistive tech.
import type { ReactNode } from "react";
import {
  Check, CheckCircle2, Copy, ImageUp, MousePointerClick, Sparkles,
} from "lucide-react";
import { AnimArt, ANIM_LABELS, type AnimName } from "@/components/AnimArt";
import { BrandLogo, hasBrandLogo } from "@/components/BrandLogo";
import { MockPickTime, MockThread } from "@/components/home/HomeMocks";
import { toolPlatform, type ToolEntry, type ToolIconName } from "./registry";
import { CategoryIcon, ToolIcon } from "./ToolIcon";
import t from "./tools.module.css";

/* ---------- Which product mock-up each illustration name renders (mirrors AnimArt's SWAP) ---------- */
const MOCK_OF: Partial<Record<AnimName, string>> = {
  "analytics": "chart", "card-dm": "thread", "card-schedule": "week", "demo-dm": "email", "demo-schedule": "week",
  "feat-ai": "composer", "feat-calendar": "picktime", "feat-dm": "thread", "feat-leads": "leads", "feat-linkbio": "bio",
  "multichannel": "connect", "compare": "queue", "help": "email", "features": "week", "legal": "connect",
  "developers": "keyword", "writing": "composer", "visual": "networkpost", "hashtag": "keyword", "pricing": "queue",
};

export type StepKind = "input" | "pick" | "upload" | "generate" | "result" | "copy" | "meter" | "schedule" | "dm";

// Mock-up kinds reuse a homepage mock-up; the bento must not show the same one.
const KIND_MOCK: Partial<Record<StepKind, string>> = { schedule: "picktime", dm: "thread" };

const RULES: [StepKind, RegExp][] = [
  ["schedule", /schedul|publish|calendar|queue|post it\b|plan (the|your) week/],
  ["dm", /\bdms?\b|comment|reply|keyword|giveaway|winner/],
  ["upload", /upload|drop |load (a|an|your)|photo|image|picture|video|file|cover|banner|thumbnail/],
  ["copy", /\bcopy|download|export|save|share/],
  ["generate", /generat|click|press|tap|create|shuffle|get (ideas|hashtags|tags|names)|make/],
  ["meter", /count|measure|calculat|limit|rate|score|length|fit|size/],
  ["pick", /choose|pick|select|platform|niche|tab|set (a|the|your)|tone|style|time ?zone|format/],
  ["input", /paste|type|enter|write|add|describe|topic|fill|name|handle|url|link/],
  ["result", /review|preview|see|compare|result|check|read|look|test|find/],
];
const FALLBACK: StepKind[] = ["input", "result", "copy", "pick", "meter", "generate"];

/** Picks one visual per step: first from the step title, then its text, never the same kind twice. */
export function pickStepKinds(steps: { title: string; text: string }[], usedMocks: Set<string>): StepKind[] {
  const used = new Set<StepKind>();
  const free = (k: StepKind) => !used.has(k) && !(KIND_MOCK[k] && usedMocks.has(KIND_MOCK[k]!));
  return steps.map((st, i) => {
    const match = (s: string) => RULES.filter(([, re]) => re.test(s.toLowerCase())).map(([k]) => k);
    const order = [...match(st.title), ...match(st.text), FALLBACK[i % FALLBACK.length], ...FALLBACK];
    const kind = order.find(free) ?? "result";
    used.add(kind);
    return kind;
  });
}

/* ---------- Small parts ---------- */
const Bar = ({ w = 70, tone }: { w?: number; tone?: "dark" | "light" }) => (
  <i className={`${t.svBar}${tone === "dark" ? ` ${t.svBarDark}` : tone === "light" ? ` ${t.svBarLight}` : ""}`} style={{ width: `${w}%` }} />
);
const IconTile = ({ icon, size = 34 }: { icon: ToolIconName; size?: number }) => (
  <span className={t.svIcon} style={{ width: size, height: size }}><ToolIcon name={icon} size={Math.round(size * 0.5)} /></span>
);
const Head = ({ icon, w = 46 }: { icon: ToolIconName; w?: number }) => (
  <span className={t.svHead}><IconTile icon={icon} /><span className={t.svGrow}><Bar w={w} tone="dark" /><Bar w={w + 22} /></span></span>
);

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={t.svWrap} role="img" aria-label={label}>
      <div className={t.sv} aria-hidden="true">{children}</div>
    </div>
  );
}

const LABELS: Record<StepKind, string> = {
  input: "A text field with a few lines typed in and a blinking cursor",
  pick: "A row of options with the first one selected",
  upload: "A drop zone for an image with one file added and checked",
  generate: "A generate button and the first results appearing below it",
  result: "A list of results, each one with a green check",
  copy: "A finished result with a copy button and a copied confirmation",
  meter: "Three meters filling up against their limits",
  schedule: ANIM_LABELS["feat-calendar"],
  dm: ANIM_LABELS["card-dm"],
};

/** The interface sketch for one "How to use" step. */
export function StepVisual({ kind, tool }: { kind: StepKind; tool?: ToolEntry }) {
  const icon: ToolIconName = tool?.icon ?? "sparkles";
  const platform = tool ? toolPlatform(tool) : "other";
  const logos = [platform !== "other" && hasBrandLogo(platform) ? platform : "instagram", "facebook", "threads"]
    .filter((v, i, a) => a.indexOf(v) === i)
    .concat(["linkedin"])
    .slice(0, 3);
  const label = LABELS[kind];
  switch (kind) {
    case "schedule":
      return <div className="ipArt"><MockPickTime /></div>;
    case "dm":
      return <div className="ipArt"><MockThread /></div>;
    case "input":
      return (
        <Frame label={label}>
          <Head icon={icon} />
          <span className={t.svField}>
            <Bar w={92} tone="dark" /><Bar w={78} tone="dark" /><span className={t.svLine}><Bar w={52} tone="dark" /><i className={t.svCaret} /></span>
          </span>
          <span className={t.svFoot}><Bar w={30} /><span className={t.svCount}><i /><i /><i /></span></span>
        </Frame>
      );
    case "pick":
      return (
        <Frame label={label}>
          <Head icon={icon} w={40} />
          <span className={t.svTabs}>
            {logos.map((id, i) => (
              <span key={id} className={i === 0 ? t.svTabOn : t.svTab}><BrandLogo id={id} size={14} />{i === 0 ? <Check size={12} strokeWidth={3} /> : null}</span>
            ))}
          </span>
          {[64, 48, 56].map((w, i) => (
            <span key={w} className={t.svOption}><i className={i === 0 ? t.svRadioOn : t.svRadio} /><Bar w={w} tone={i === 0 ? "dark" : undefined} /></span>
          ))}
        </Frame>
      );
    case "upload":
      return (
        <Frame label={label}>
          <span className={t.svDrop}><span className={t.svDropIcon}><ImageUp size={20} /></span><Bar w={44} /></span>
          <span className={t.svFile}><i className={t.svThumb} /><span className={t.svGrow}><Bar w={70} tone="dark" /><Bar w={40} /></span><span className={t.svOk}><Check size={12} strokeWidth={3} /></span></span>
        </Frame>
      );
    case "generate":
      return (
        <Frame label={label}>
          <span className={t.svField}><Bar w={58} tone="dark" /></span>
          <span className={t.svBtn}><Sparkles size={14} /><Bar w={40} tone="light" /><MousePointerClick size={16} className={t.svPointer} /></span>
          {[86, 70].map((w, i) => (
            <span key={w} className={`${t.svCard} ${t.svPop}`} style={{ animationDelay: `${i * 0.5}s` }}><Bar w={w} tone="dark" /><Bar w={w - 22} /></span>
          ))}
        </Frame>
      );
    case "result":
      return (
        <Frame label={label}>
          <Head icon={icon} w={52} />
          {[72, 58, 66].map((w, i) => (
            <span key={w} className={`${t.svOption} ${t.svPop}`} style={{ animationDelay: `${i * 0.4}s` }}><span className={t.svOk}><Check size={12} strokeWidth={3} /></span><Bar w={w} tone="dark" /><i className={t.svTag} /></span>
          ))}
        </Frame>
      );
    case "copy":
      return (
        <Frame label={label}>
          <span className={t.svCard}><Bar w={90} tone="dark" /><Bar w={74} tone="dark" /><Bar w={82} tone="dark" /><Bar w={40} /></span>
          <span className={t.svFoot}>
            <span className={t.svCopy}><Copy size={13} /><Bar w={100} tone="light" /></span>
            <span className={`${t.svToast} ${t.svPop}`}><CheckCircle2 size={13} /><i /></span>
          </span>
        </Frame>
      );
    case "meter":
      return (
        <Frame label={label}>
          <Head icon={icon} w={44} />
          {[34, 62, 91].map((v, i) => (
            <span key={v} className={t.svMeter} style={{ ["--d" as string]: `${i * 0.3}s` }}>
              <span className={t.svFoot}><Bar w={36} /><Bar w={12} tone="dark" /></span>
              <span className={t.svTrack}><i className={i === 2 ? t.svFillHot : undefined} style={{ width: `${v}%` }} /></span>
            </span>
          ))}
        </Frame>
      );
  }
}

/** "Why use it" art: the configured mock-up, unless it already appears on the page (or is a cartoon). */
export function bentoVisuals(features: { art: AnimName; artLabel?: string }[], tool: ToolEntry | undefined, stepKinds: StepKind[]): ReactNode[] {
  const usedMocks = new Set<string>();
  const usedKinds = new Set<StepKind>(stepKinds);
  const spare: StepKind[] = ["meter", "result", "copy", "pick", "input", "generate", "upload"];
  return features.map((f, i) => {
    const mock = MOCK_OF[f.art];
    if (mock && !usedMocks.has(mock)) {
      usedMocks.add(mock);
      return <AnimArt key={i} name={f.art} label={f.artLabel ?? ANIM_LABELS[f.art]} />;
    }
    const kind = spare.find((k) => !usedKinds.has(k)) ?? "result";
    usedKinds.add(kind);
    return <StepVisual key={i} kind={kind} tool={tool} />;
  });
}

/** Mock-ups the bento will show (so the steps can avoid them). */
export function bentoMocks(features: { art: AnimName }[]): Set<string> {
  return new Set(features.map((f) => MOCK_OF[f.art]).filter((m): m is string => Boolean(m)));
}

/** Tool hero: the tool's own icon on a large tinted tile, with its network and category. */
export function ToolHeroTile({ tool, label }: { tool: ToolEntry; label: string }) {
  const platform = toolPlatform(tool);
  const logo = platform !== "other" && hasBrandLogo(platform) ? platform : null;
  return (
    <div className={t.heroTile} role="img" aria-label={label}>
      <div className={t.heroTileInner} aria-hidden="true">
        <span className={t.heroTileCard}>
          <span className={t.heroTileIcon}><ToolIcon name={tool.icon} size={64} /></span>
          <span className={t.heroTileBars}><Bar w={78} tone="dark" /><Bar w={56} /></span>
        </span>
        {logo ? <span className={`${t.heroBadge} ${t.heroBadgeA}`}><BrandLogo id={logo} size={26} /></span> : null}
        <span className={`${t.heroBadge} ${t.heroBadgeB}`}><CategoryIcon category={tool.category} size={22} /></span>
        <span className={`${t.heroBadge} ${t.heroBadgeC}`}><Check size={22} strokeWidth={3} /></span>
      </div>
    </div>
  );
}
