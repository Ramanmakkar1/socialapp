// Tool-page visuals (2026-12-18 redesign): small interface mock-ups in the homepage mock-up style (they reuse
// homeMocks.module.css), filled with sample content for the kind of tool on the page (a size frame for size
// checkers, a counter for counters, a hashtag cloud for hashtag tools...). No grey skeleton bars, no
// characters. Each visual is one labelled image whose inner parts are hidden from assistive tech.
import type { CSSProperties, ReactNode } from "react";
import { Check, Clock, Copy, Heart, ImageUp, Link2, MessageCircle, MousePointerClick, Send, Sparkles, User } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { MockPickTime, MockThread } from "@/components/home/HomeMocks";
import m from "@/components/home/homeMocks.module.css";
import { type ToolIconName } from "./registry";
import { ToolIcon } from "./ToolIcon";
import { NET_LABEL, netLimit, netLogo, netSize, sampleFor, type Sample, type ToolKind, type ToolNet } from "./toolKind";
import t from "./tools.module.css";

export type StepKind = "input" | "pick" | "upload" | "generate" | "result" | "copy" | "meter" | "schedule" | "dm";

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
export function pickStepKinds(steps: { title: string; text: string }[]): StepKind[] {
  const used = new Set<StepKind>();
  return steps.map((st, i) => {
    const match = (s: string) => RULES.filter(([, re]) => re.test(s.toLowerCase())).map(([k]) => k);
    const order = [...match(st.title), ...match(st.text), FALLBACK[i % FALLBACK.length], ...FALLBACK];
    const kind = order.find((k) => !used.has(k)) ?? "result";
    used.add(kind);
    return kind;
  });
}

/** Visual kinds not used by the steps, for the bento tiles and guide rows (no mock-up twice on a page). */
export function spareKinds(used: StepKind[]): StepKind[] {
  const order: StepKind[] = ["result", "copy", "meter", "generate", "pick", "input", "upload", "schedule", "dm"];
  return order.filter((k) => !used.includes(k));
}

/* ---------- Parts ---------- */
export type VisualCtx = { kind: ToolKind; net: ToolNet; icon: ToolIconName; name: string };

function Mock({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? `${m.mock} ${m.wide}` : m.mock} role="img" aria-label={label}>
      <div className={m.inner} aria-hidden="true">{children}</div>
    </div>
  );
}
const Logo = ({ net }: { net: ToolNet }) => <span className={m.logo}><BrandLogo id={netLogo(net)} size={14} /></span>;
const Ok = () => <Check width={11} height={11} strokeWidth={2.4} />;
const Head = ({ ctx, right }: { ctx: VisualCtx; right?: ReactNode }) => (
  <div className={m.rowTight}>
    <span className={m.row}><span className={t.tmIcon}><ToolIcon name={ctx.icon} size={13} /></span><b className={t.tmName}>{ctx.name}</b></span>
    {right ?? <Logo net={ctx.net} />}
  </div>
);
const fmt = (n: number) => n.toLocaleString("en-US");
const PHOTO: Record<ToolNet, string> = {
  instagram: "photo-creator", facebook: "photo-shop-owner", threads: "photo-agency", tiktok: "net-tiktok", x: "photo-agency", youtube: "net-youtube",
  linkedin: "photo-agency", pinterest: "net-pinterest", bluesky: "photo-online-shop", mastodon: "photo-online-shop", other: "photo-creator",
};
const photoStyle = (net: ToolNet): CSSProperties => ({ backgroundImage: `url(/landing/photos/${PHOTO[net]}.webp)` });
const RATIO: Record<ToolNet, string> = {
  instagram: "4 / 5", facebook: "1.91 / 1", threads: "4 / 5", tiktok: "9 / 16", x: "16 / 9", youtube: "16 / 9", linkedin: "1.91 / 1",
  pinterest: "2 / 3", bluesky: "16 / 9", mastodon: "16 / 9", other: "4 / 5",
};

/* ---------- Hero mock-up: the tool's own output ---------- */
export function HeroMock({ ctx }: { ctx: VisualCtx }) {
  const s = sampleFor(ctx.kind, ctx.net);
  const net = NET_LABEL[ctx.net];
  switch (ctx.kind) {
    case "size": {
      const [w, h] = netSize(ctx.net).split(" × ");
      return (
        <Mock label={`A ${net} image inside a size frame marked ${w} by ${h} pixels, with a check that it fits`}>
          <div className={m.card}>
            <Head ctx={ctx} right={<span className={`${m.pill} ${m.mint}`}><Ok />Fits</span>} />
            <div className={t.tmFrameWrap}>
              <span className={t.tmFrame} style={{ aspectRatio: RATIO[ctx.net], ...photoStyle(ctx.net) }}>
                <i className={t.tmDimW}>{w} px</i><i className={t.tmDimH}>{h} px</i>
              </span>
            </div>
            <div className={m.rowTight}><span className={m.sub}>Ratio {RATIO[ctx.net].replace(/ /g, "")}</span><span className={`${m.pill} ${m.line}`}>{netSize(ctx.net)}</span></div>
          </div>
        </Mock>
      );
    }
    case "safe":
      return (
        <Mock label={`A vertical ${net} video frame with the safe zone marked by a dashed box, clear of the caption and buttons`}>
          <div className={m.card}>
            <Head ctx={ctx} right={<span className={`${m.pill} ${m.mint}`}><Ok />In the safe zone</span>} />
            <div className={t.tmFrameWrap}>
              <span className={`${t.tmFrame} ${t.tmPhone}`} style={photoStyle(ctx.net)}>
                <i className={t.tmSafe} /><i className={t.tmUiTop} /><i className={t.tmUiSide} /><i className={t.tmUiBottom} />
              </span>
            </div>
            <div className={m.rowTight}><span className={m.sub}>9:16 · 1080 × 1920</span><span className={`${m.pill} ${m.line}`}>Captions clear</span></div>
          </div>
        </Mock>
      );
    case "counter": {
      const limit = netLimit(ctx.net);
      return (
        <Mock label={`A ${net} post being counted: 128 of ${fmt(limit)} characters used, with 3 hashtags and a check that it fits`}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <div className={`${m.textarea} ${m.typed}`}>{sampleFor("caption", ctx.net).results.map((l) => <span key={l}>{l}</span>)}</div>
            <div className={t.tmMeter}><span><b>128</b> / {fmt(limit)} characters</span><span className={t.tmTrack}><i style={{ width: `${Math.max(6, Math.min(100, (128 / limit) * 100))}%` }} /></span></div>
            <div className={m.chips}><span className={`${m.pill} ${m.mint}`}><Ok />Fits the limit</span><span className={`${m.pill} ${m.line}`}>3 hashtags</span><span className={`${m.pill} ${m.line}`}>22 words</span></div>
          </div>
        </Mock>
      );
    }
    case "hashtag": {
      const tags = ["#homebaking", "#sourdough", "#breadlover", "#bakingfromscratch", "#weekendbake", "#realbread", "#bakersofinstagram", "#crumbshot", "#slowfood", "#homemade", "#breadmaking", "#bakeclub"];
      return (
        <Mock label={`A cloud of twelve ${net} hashtags for home baking, mixed broad to niche, with a copy button`}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <div className={t.tmCloud}>{tags.map((tg, i) => <span key={tg} className={i % 4 === 0 ? `${m.pill} ${m.darkPill}` : i % 3 === 0 ? `${m.pill} ${m.mint}` : `${m.pill} ${m.line}`}>{tg}</span>)}</div>
            <div className={m.rowTight}><span className={m.sub}>12 hashtags · broad to niche</span><span className={`${m.pill} ${m.darkPill}`}><Copy width={11} height={11} />Copy all</span></div>
          </div>
        </Mock>
      );
    }
    case "font":
      return (
        <Mock label="The words Grow your page in bold, italic, script and monospace Unicode styles, each with a copy button">
          <div className={m.card}>
            <Head ctx={ctx} />
            {[...s.results, "𝙶𝚛𝚘𝚠 𝚢𝚘𝚞𝚛 𝚙𝚊𝚐𝚎"].map((r, i) => (
              <div key={r} className={`${m.row} ${t.tmLine}`}><span className={`${m.grow} ${t.tmStyled}`}>{r}</span><span className={`${m.pill} ${i === 0 ? m.darkPill : m.line}`}>{i === 0 ? <><Ok />Copied</> : "Copy"}</span></div>
            ))}
          </div>
        </Mock>
      );
    case "time": {
      const heat = [1, 2, 3, 2, 1, 1, 0, 2, 3, 4, 3, 2, 1, 1, 1, 3, 4, 3, 2, 2, 1, 2, 2, 3, 4, 2, 1, 1, 0, 1, 2, 2, 1, 2, 1];
      return (
        <Mock label={`A week heatmap of good times to post on ${net}, with Tuesday at 9:00 AM marked as a time to test`}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <div className={t.tmHeatDays}>{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
            <div className={t.tmHeat}>{heat.map((v, i) => <i key={i} data-v={v} className={i === 8 ? t.tmHeatOn : undefined} />)}</div>
            <div className={m.rowTight}><span className={`${m.pill} ${m.red}`}><Clock width={11} height={11} />Tue · 9:00 AM</span><span className={m.sub}>Your time zone</span></div>
          </div>
        </Mock>
      );
    }
    case "plan":
      return (
        <Mock label="A week plan with a Reel on Monday, a carousel on Wednesday and a Story on Friday, each marked planned">
          <div className={m.card}>
            <Head ctx={ctx} right={<span className={`${m.pill} ${m.sand}`}>This week</span>} />
            {s.results.map((r, i) => (
              <div key={r} className={m.row}><Logo net={i === 1 ? "facebook" : ctx.net} /><span className={m.grow}><b>{r.split(" · ")[0]} · {r.split(" · ")[1]}</b><span className={m.sub}>{r.split(" · ")[2]}</span></span><span className={`${m.pill} ${m.mint}`}><Ok />Planned</span></div>
            ))}
            <div className={t.tmMeter}><span><b>5</b> of 7 days planned</span><span className={t.tmTrack}><i style={{ width: "71%" }} /></span></div>
          </div>
        </Mock>
      );
    case "calc":
      return (
        <Mock label={`A ${net} engagement result card showing an example rate of 4.2 percent, above average, with a small bar chart`}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <div className={t.tmBig}><b>4.2%</b><span className={`${m.pill} ${m.mint}`}><Ok />Above average</span></div>
            <div className={t.tmBars}>{[34, 52, 41, 66, 58, 80, 72].map((h, i) => <i key={i} style={{ height: `${h}%` }} className={i === 5 ? t.tmBarOn : undefined} />)}</div>
            <div className={m.metrics}><span><b>380</b>Likes</span><span><b>41</b>Comments</span><span><b>12.4k</b>Followers</span></div>
          </div>
        </Mock>
      );
    case "preview":
      return (
        <Mock label={`A ${net} post preview: a profile name, a photo and the caption cut off after the first line with a more link`}>
          <div className={m.card}>
            <div className={m.row}><span className={m.avatar}><User width={12} height={12} /></span><span className={m.grow}><b>your.shop</b><span className={m.sub}>Sponsored · now</span></span><Logo net={ctx.net} /></div>
            <span className={t.tmPhoto} style={{ aspectRatio: ctx.net === "x" || ctx.net === "linkedin" || ctx.net === "facebook" ? "16 / 10" : "1 / 1", ...photoStyle(ctx.net) }} />
            <div className={m.row}><Heart width={14} height={14} /><MessageCircle width={14} height={14} /><Send width={14} height={14} /></div>
            <span className={t.tmCap}><b>your.shop</b> Spring drop lands Friday at 9 AM… <em>more</em></span>
          </div>
        </Mock>
      );
    case "dm":
      return (
        <Mock label="Three example comments tested against the keyword GUIDE: two match and one does not">
          <div className={m.card}>
            <Head ctx={ctx} right={<span className={`${m.pill} ${m.sand}`}>Keyword: GUIDE</span>} />
            {s.results.map((r) => {
              const [text, res] = r.split(" · ");
              return (
                <div key={r} className={m.row}><span className={m.avatar}><User width={12} height={12} /></span><span className={m.grow}>{text}</span><span className={`${m.pill} ${res === "match" ? m.mint : m.line}`}>{res === "match" ? <><Ok />Match</> : "No match"}</span></div>
              );
            })}
            <span className={`${m.pill} ${m.red} ${m.self}`}><Send width={11} height={11} />DM sent to 31 people</span>
          </div>
        </Mock>
      );
    case "link":
      return (
        <Mock label="A link builder: a shop link with source, medium and campaign tags added, and a copy button for the finished link">
          <div className={m.card}>
            <Head ctx={ctx} />
            {[["Source", "instagram"], ["Medium", "bio"], ["Campaign", "spring"]].map(([k, v]) => (
              <div key={k} className={m.field}><span className={t.tmKey}>{k}</span><b>{v}</b></div>
            ))}
            <div className={t.tmUrl}><Link2 width={12} height={12} /><span>yourshop.com/spring?utm_source=instagram&amp;utm_medium=bio</span></div>
            <span className={`${m.pill} ${m.darkPill} ${m.self}`}><Copy width={11} height={11} />Copy link</span>
          </div>
        </Mock>
      );
    case "bio":
      return (
        <Mock label={`A ${net} profile preview with a picture, a name, a three-line bio and a link, and a character count that fits`}>
          <div className={m.card}>
            <div className={m.row}><span className={m.avatarLg}><User width={16} height={16} /></span><span className={m.grow}><b>Clay &amp; Co.</b><span className={m.sub}>@clayandco</span></span><Logo net={ctx.net} /></div>
            <div className={t.tmBio}>{s.results.map((r) => <span key={r}>{r}</span>)}<span className={t.tmBioLink}><Link2 width={11} height={11} />clayandco.shop</span></div>
            <div className={m.rowTight}><span className={`${m.pill} ${m.mint}`}><Ok />Fits</span><span className={m.sub}>96 / {ctx.net === "tiktok" ? 80 : 150} characters</span></div>
          </div>
        </Mock>
      );
    case "ideas":
      return (
        <Mock label="A numbered list of three example hooks for a video about morning routines, each with a copy button">
          <div className={m.card}>
            <Head ctx={ctx} />
            {s.results.map((r, i) => (
              <div key={r} className={`${m.row} ${t.tmLine}`}><span className={t.tmNum}>{i + 1}</span><span className={m.grow}>{r}</span><span className={`${m.pill} ${i === 0 ? m.darkPill : m.line}`}><Copy width={10} height={10} /></span></div>
            ))}
            <div className={m.chips}>{s.options.map((o, i) => <span key={o} className={`${m.pill} ${i === 0 ? m.sand : m.line}`}>{o}</span>)}</div>
          </div>
        </Mock>
      );
    default:
      return (
        <Mock label={`A ${net} caption draft with a hook, a line about the product and a call to action, tone chips and a character count`}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <div className={`${m.textarea} ${m.typed}`}>{s.results.map((l) => <span key={l}>{l}</span>)}</div>
            <div className={m.chips}>{s.options.map((o, i) => <span key={o} className={`${m.pill} ${i === 0 ? m.darkPill : m.line}`}>{o}</span>)}</div>
            <div className={m.rowTight}><span className={`${m.pill} ${m.red}`}><Sparkles width={11} height={11} />{s.action}</span><span className={m.sub}>101 / {fmt(netLimit(ctx.net))}</span></div>
          </div>
        </Mock>
      );
  }
}

/* ---------- Step visuals: the tool's UI in the state each step describes ---------- */
function stepLabel(kind: StepKind, s: Sample, net: string): string {
  switch (kind) {
    case "input": return `The ${s.field.toLowerCase()} field with “${s.typed}” typed in`;
    case "pick": return `Options for ${net}: ${s.options.join(", ")}, with ${s.options[0]} selected`;
    case "upload": return `A drop zone with the file ${s.file[0]} added, ${s.file[1]} pixels, and a check`;
    case "generate": return `The ${s.action} button pressed and the first results appearing below it`;
    case "result": return `Results, each with a green check: ${s.results.join("; ")}`;
    case "copy": return "A finished result with a copy button and a copied confirmation";
    case "meter": return `Meters for ${s.meters.map(([l]) => l.toLowerCase()).join(", ")}, filling up against their limits`;
    case "schedule": return "A week of the calendar with Thursday picked, a Reel scheduled for 9:00 AM and a carousel for 12:00 PM";
    case "dm": return "A comment with the keyword GUIDE, the automatic Instagram DM it triggers, and the link button inside that DM";
  }
}

export function StepVisual({ kind, ctx }: { kind: StepKind; ctx: VisualCtx }) {
  const s = sampleFor(ctx.kind, ctx.net);
  const label = stepLabel(kind, s, NET_LABEL[ctx.net]);
  switch (kind) {
    case "schedule":
      return <MockPickTime />;
    case "dm":
      return <MockThread />;
    case "input":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <span className={m.sub}>{s.field}</span>
            <div className={`${m.field} ${t.tmInput}`}><b>{s.typed}</b><i className={t.tmCaret} /></div>
            <div className={m.rowTight}><span className={m.chips}>{s.options.slice(0, 2).map((o, i) => <span key={o} className={`${m.pill} ${i === 0 ? m.darkPill : m.line}`}>{o}</span>)}</span><span className={`${m.pill} ${m.red}`}><Sparkles width={11} height={11} />{s.action}</span></div>
          </div>
        </Mock>
      );
    case "pick":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <Head ctx={ctx} />
            <span className={m.tabs}>{[ctx.net, ...(["instagram", "facebook", "threads"] as ToolNet[]).filter((n) => n !== ctx.net && !(ctx.net === "other" && n === "instagram"))].slice(0, 3).map((n, i) => <i key={n} className={i === 0 ? m.tabOn : undefined}>{NET_LABEL[n]}</i>)}</span>
            {s.options.map((o, i) => (
              <div key={o} className={`${m.row} ${t.tmOption}${i === 0 ? ` ${t.tmOptionOn}` : ""}`}><i className={t.tmRadio} /><span className={m.grow}>{o}</span>{i === 0 ? <span className={`${m.pill} ${m.mint}`}><Ok />Selected</span> : null}</div>
            ))}
          </div>
        </Mock>
      );
    case "upload":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <div className={t.tmDrop}><span className={t.tmDropIcon}><ImageUp width={18} height={18} /></span><span className={m.sub}>Drop an image or click to choose</span></div>
            <div className={m.row}><span className={t.tmThumb} style={photoStyle(ctx.net)} /><span className={m.grow}><b>{s.file[0]}</b><span className={m.sub}>{s.file[1]} px · 2.1 MB</span></span><span className={`${m.pill} ${m.mint}`}><Ok />Fits</span></div>
          </div>
        </Mock>
      );
    case "generate":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <div className={`${m.field} ${t.tmInput}`}><b>{s.typed}</b></div>
            <span className={`${m.pill} ${m.red} ${t.tmBtn}`}><Sparkles width={12} height={12} />{s.action}<MousePointerClick width={15} height={15} className={t.tmPointer} /></span>
            {s.results.slice(0, 2).map((r, i) => <div key={r} className={`${t.tmResult} ${t.tmPop}`} style={{ animationDelay: `${i * 0.5}s` }}>{r}</div>)}
          </div>
        </Mock>
      );
    case "result":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <Head ctx={ctx} right={<span className={`${m.pill} ${m.sand}`}>{s.results.length} results</span>} />
            {s.results.map((r) => <div key={r} className={`${m.row} ${t.tmLine}`}><span className={t.tmOk}><Ok /></span><span className={m.grow}>{r}</span></div>)}
          </div>
        </Mock>
      );
    case "copy":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <div className={`${m.textarea} ${m.typed}`}>{s.results.map((r) => <span key={r}>{r}</span>)}</div>
            <div className={m.rowTight}><span className={`${m.pill} ${m.darkPill}`}><Copy width={11} height={11} />Copy</span><span className={`${m.pill} ${m.mint} ${t.tmPop}`}><Ok />Copied</span></div>
          </div>
        </Mock>
      );
    case "meter":
      return (
        <Mock label={label}>
          <div className={m.card}>
            <Head ctx={ctx} />
            {s.meters.map(([l, v, max], i) => (
              <div key={l} className={t.tmMeter}><span>{l} <b>{fmt(v)}</b> / {fmt(max)}</span><span className={t.tmTrack}><i style={{ width: `${Math.max(6, Math.min(100, (v / max) * 100))}%`, animationDelay: `${i * 0.3}s` }} /></span></div>
            ))}
          </div>
        </Mock>
      );
  }
}
