"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { MockBio, MockChart, MockComposer, MockConnect, MockContact, MockEmailAsk, MockHelp, MockKeyword, MockLeads, MockNetworkPost, MockPickTime, MockQueue, MockThread, MockVersus, MockWeek } from "@/components/home/HomeMocks";

// Animated doodle illustration with a transparent background (Grok video, see public/landing/anim/).
// Safari plays HEVC-with-alpha (.mov); every other browser plays VP9-with-alpha (.webm).
// The video loads only when it scrolls near the viewport, pauses off-screen, and stays on the
// still poster for reduced-motion users.
const ANIM_SIZES = {
  "analytics": [420, 276],
  "card-dm": [480, 480],
  "card-leads": [480, 480],
  "card-schedule": [480, 480],
  "demo-dm": [600, 394],
  "demo-schedule": [600, 394],
  "feat-ai": [360, 360],
  "feat-calendar": [480, 270],
  "feat-dm": [360, 360],
  "feat-leads": [360, 360],
  "feat-linkbio": [360, 360],
  "multichannel": [720, 474],
  "problem": [640, 640],
  "compare": [600, 394],
  "help": [600, 394],
  "features": [600, 394],
  "legal": [600, 394],
  "developers": [600, 394],
  "writing": [480, 480],
  "visual": [480, 480],
  "hashtag": [480, 480],
  "pricing": [600, 394],
} as const;

export type AnimName = keyof typeof ANIM_SIZES;

/** Default descriptions for each illustration, used when a call site has no specific label. */
export const ANIM_LABELS: Record<AnimName, string> = {
  "analytics": "A creator waters a growing bar chart while hearts float up",
  "card-dm": "A relaxed creator on a beanbag while DMs fly out of his phone to followers",
  "card-leads": "Two friends high-five next to a board of contacts with check marks and a rising chart",
  "card-schedule": "A creator pins post cards onto a weekly calendar next to a smiling alarm clock",
  "demo-dm": "A comment sends a paper-plane DM with a link to a happy follower, who is saved as a new lead",
  "demo-schedule": "A creator relaxes in a beanbag with a coffee while a weekly calendar of posts publishes on its own",
  "feat-ai": "An AI helper drafts a caption idea beside a phone",
  "feat-calendar": "A creator plans posts on a weekly calendar",
  "feat-dm": "A creator's phone sends an automatic DM to a follower who commented",
  "feat-leads": "A creator collects new leads in a contact list",
  "feat-linkbio": "A creator's link-in-bio page with click tracking",
  "multichannel": "A creator at a laptop sends one post that splits to several phones and screens",
  "problem": "A tired creator at night buried under phones and chat-bubble notifications",
  "compare": "Someone tips a pile of messy app windows into a recycling bin and holds up one phone that does it all",
  "help": "A creator reads on a giant open book under a lightbulb and a signpost",
  "features": "A creator points at an open toolbox of calendar, chat, mail, chart and link tools",
  "legal": "A calm creator holds a shield with a check mark next to a padlock, a key and a neat document",
  "developers": "A developer types code on a laptop while a plug connects to a socket and gears turn",
  "writing": "A creator writes on a giant phone screen with a big pencil while a puppy watches",
  "visual": "A creator arranges photos and video frames on a phone screen",
  "hashtag": "A creator juggles colourful hashtag balloons above a phone",
  "pricing": "A happy creator in an armchair holds one membership card while app cards and bills fly away",
};

function isSafari() {
  const ua = navigator.userAgent;
  return /safari/i.test(ua) && !/chrome|chromium|crios|fxios|edg|android/i.test(ua);
}

// 2026-12-17 rebrand: public pages no longer show the doodle illustrations. Each illustration name now
// renders a product mock-up (or, for "problem", a real photo) in a soft tinted panel instead. The one
// exception is "card-leads" (the high-five art in the final call-to-action panel), which the owner asked
// to keep; pass `keep` to show any other original.
const SWAP: Partial<Record<AnimName, () => ReactNode>> = {
  "analytics": () => <MockChart />,
  "card-dm": () => <MockThread />,
  "card-schedule": () => <MockWeek />,
  "demo-dm": () => <MockEmailAsk />,
  "demo-schedule": () => <MockWeek />,
  "feat-ai": () => <MockComposer />,
  "feat-calendar": () => <MockPickTime />,
  "feat-dm": () => <MockThread />,
  "feat-leads": () => <MockLeads />,
  "feat-linkbio": () => <MockBio />,
  "multichannel": () => <MockConnect />,
  "compare": () => <MockQueue />,
  "help": () => <MockEmailAsk />,
  "features": () => <MockWeek />,
  "legal": () => <MockConnect />,
  "developers": () => <MockKeyword />,
  "writing": () => <MockComposer />,
  "visual": () => <MockPickTime />,
  "hashtag": () => <MockComposer />,
  "pricing": () => <MockQueue />,
};

// Page-specific hero visuals (the `hero` flag is set where an illustration sits in a page hero).
const NETWORKS: Record<string, [string, string, string]> = {
  instagram: ["instagram", "Instagram", "Reel"], facebook: ["facebook", "Facebook Pages", "Post"], threads: ["threads", "Threads", "Thread"],
  tiktok: ["tiktok", "TikTok", "Video"], youtube: ["youtube", "YouTube", "Short"], linkedin: ["linkedin", "LinkedIn", "Post"],
  pinterest: ["pinterest", "Pinterest", "Pin"], x: ["x", "X", "Post"], bluesky: ["bluesky", "Bluesky", "Post"], mastodon: ["mastodon", "Mastodon", "Post"],
};
const AUDIENCE: Record<string, [string, string]> = {
  creators: ["photo-creator", "A content creator adjusting her phone on a tripod next to a ring light"],
  coaches: ["photo-coach", "A personal trainer guiding a client on a rowing machine in a gym"],
  "small-business": ["photo-shop-owner", "A florist in an apron laughing on the phone in her flower shop"],
  agencies: ["photo-agency", "A young professional talking with a colleague at a laptop in a creative office"],
  restaurants: ["photo-restaurant", "Someone in a cafe taking an order on the phone while holding a tablet"],
  ecommerce: ["photo-online-shop", "Someone sorting clothes at a desk with a laptop, boxes and a clothes rail behind them"],
  "real-estate": ["photo-real-estate", "An estate agent showing a bright empty room to a couple"],
};
const NAME_CASE: Record<string, string> = { manychat: "ManyChat", socialbee: "SocialBee", linktree: "Linktree" };
const titleCase = (slug: string) => NAME_CASE[slug] ?? slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

function heroVisual(path: string, name: AnimName): ReactNode | null | undefined {
  const sched = path.match(/^\/([a-z]+)-scheduler(?:\/|$)/);
  if (sched && NETWORKS[sched[1]]) { const [id, network, kind] = NETWORKS[sched[1]]; return <MockNetworkPost id={id} network={network} kind={kind} />; }
  const aud = path.match(/^\/social-media-scheduler-for-([a-z-]+)/);
  if (aud && AUDIENCE[aud[1]]) {
    const [img, alt] = AUDIENCE[aud[1]];
    return <Image className="ipArtImg" src={`/landing/photos/${img}.webp`} width={1120} height={1400} sizes="(max-width: 960px) 94vw, 520px" priority alt={alt} />;
  }
  const alt = path.match(/^\/([a-z-]+)-alternative(?:\/|$)/);
  if (alt) return <MockVersus other={titleCase(alt[1])} />;
  if (/^\/(ai-|chatgpt|claude|gemini)/.test(path)) return <MockComposer />;
  if (path === "/about") return <Image className="ipArtImg" src="/landing/photos/team-at-laptop.webp" width={1600} height={1053} sizes="(max-width: 960px) 94vw, 560px" priority alt="A small team working around a laptop at a meeting table" />;
  if (path === "/contact") return <MockContact />;
  if (path === "/help") return <MockHelp />;
  if (path === "/features") return <div className="ipArtQuad"><MockComposer /><MockEmailAsk /><MockBio /><MockChart /></div>;
  if (name === "legal") return null; // legal pages: no visual
  return undefined;
}

export function AnimArt(props: { name: AnimName; label?: string; className?: string; keep?: boolean; hero?: boolean }) {
  const path = usePathname() ?? "";
  const cls = (extra: string) => (props.className ? `ipArt ${extra}${props.className}` : `ipArt ${extra}`.trim());
  if (props.hero && !props.keep) {
    const v = heroVisual(path, props.name);
    if (v === null) return null;
    if (v !== undefined) return <div className={cls(/^\/(social-media-scheduler-for-|about$)/.test(path) ? (path === "/about" ? "ipArtPhoto ipArtWide " : "ipArtPhoto ") : "")}>{v}</div>;
  }
  if (!props.keep && props.name === "problem") {
    return (
      <div className={cls("ipArtPhoto ")}>
        <Image src="/landing/photos/replying-at-desk.webp" width={1800} height={1200} sizes="(max-width: 960px) 94vw, 50vw" loading="lazy" alt="Someone at a desk with an open notebook and a laptop, typing on a phone" />
      </div>
    );
  }
  const swap = props.keep ? undefined : SWAP[props.name];
  if (swap) return <div className={cls("")}>{swap()}</div>;
  return <AnimVideo {...props} />;
}

function AnimVideo({ name, label, className }: { name: AnimName; label?: string; className?: string; keep?: boolean; hero?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [width, height] = ANIM_SIZES[name];
  const base = `/landing/anim/${name}`;

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (!video.getAttribute("src")) video.src = `${base}${isSafari() ? ".mov" : ".webm"}`;
          video.play().catch(() => {});
        } else if (video.getAttribute("src")) {
          video.pause();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [base]);

  // The video itself stays out of the accessibility tree (role="img" is not valid on <video>);
  // the description is read from a visually hidden span next to it.
  return (
    <>
    <video
      ref={ref}
      className={className ? `animArt ${className}` : "animArt"}
      poster={`${base}.webp`}
      width={width}
      height={height}
      muted
      loop
      playsInline
      preload="none"
      tabIndex={-1}
      aria-hidden="true"
    />
    {label ? <span className="sr-only">{label}</span> : null}
    </>
  );
}
