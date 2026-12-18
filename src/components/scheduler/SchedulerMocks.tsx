// Product mock-ups for the network scheduler pages (WP2, 2026-12-18). Same visual language and CSS as the
// homepage mocks (src/components/home/homeMocks.module.css, imported read-only), but drawn for ONE network,
// so every scheduler page shows its own channel, post type and photo. Sample content only; each mock is
// exposed to assistive tech as one image with a text description.
import Image from "next/image";
import type { ReactNode } from "react";
import { Check, Clock, Image as ImageIcon, Link2, Lock, MapPin, RotateCw, ShieldCheck, Sparkles, Store, Type } from "lucide-react";
import { BrandLogo, hasBrandLogo } from "@/components/BrandLogo";
import m from "@/components/home/homeMocks.module.css";

function Mock({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? `${m.mock} ${m.wide}` : m.mock} role="img" aria-label={label}>
      <div className={m.inner} aria-hidden="true">{children}</div>
    </div>
  );
}

// Networks without a brand mark (Google Business Profile) get a shop icon instead of an empty box.
const Logo = ({ id }: { id: string }) => <span className={m.logo}>{hasBrandLogo(id) ? <BrandLogo id={id} size={14} /> : <Store width={13} height={13} color="#1a73e8" />}</span>;
const Ok = () => <Check width={11} height={11} strokeWidth={2.4} />;
const SAMPLE = ["Spring drop lands Friday at 9 AM.", "Three new colours, same soft cotton."];

export type NetMock = { id: string; name: string; kind: string; photo?: string };

/** Hero card: a scheduled post for this network, with a photo (or video still) or example text. */
export function NetPost({ net }: { net: NetMock }) {
  const video = /^(Video|Short|Reel)$/.test(net.kind);
  return (
    <Mock label={`The post editor with an example ${net.kind.toLowerCase()} for ${net.name}, scheduled for Thursday at 9:00 AM`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>{net.name}</b></span><span className={`${m.pill} ${m.sand}`}>{net.kind}</span></div>
        {net.photo ? (
          <>
            <div className={m.media}>
              <Image src={`/landing/photos/${net.photo}.webp`} width={560} height={420} sizes="320px" alt="" />
              {video ? <span className={m.play} /> : null}
            </div>
            <span className={m.capLine}>{SAMPLE[0]}</span>
          </>
        ) : (
          <div className={`${m.textarea} ${m.postText}`}>{SAMPLE.map((t) => <span key={t}>{t}</span>)}</div>
        )}
        <div className={m.rowTight}><span className={`${m.pill} ${m.line}`}><Clock width={11} height={11} />Thu 9:00 AM</span><span className={`${m.pill} ${m.mint}`}><Ok />Scheduled</span></div>
      </div>
    </Mock>
  );
}

/** Step 1: the network's own sign-in screen. */
export function NetSignIn({ net, method = "Official login" }: { net: NetMock; method?: string }) {
  return (
    <Mock label={`Connecting ${net.name} through its ${method.toLowerCase()}: publishing access allowed, password never shared`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>{net.name}</b></span><span className={`${m.pill} ${m.line}`}><Lock width={10} height={10} />{method}</span></div>
        <div className={m.row}><span className={`${m.pill} ${m.mint} ${m.tick}`}><Ok /></span><span className={m.grow}>Allow publishing</span></div>
        <div className={m.row}><span className={`${m.pill} ${m.mint} ${m.tick}`}><Ok /></span><span className={m.grow}>Password never shared</span></div>
        <span className={`${m.pill} ${m.darkPill} ${m.center}`}><ShieldCheck width={11} height={11} />Connected</span>
      </div>
    </Mock>
  );
}

/** Step 2: a week with a day picked and two posts of this network's types. */
export function NetPickTime({ net, kinds }: { net: NetMock; kinds: [string, string] }) {
  const days: [string, string][] = [["S", "7"], ["M", "8"], ["T", "9"], ["W", "10"], ["T", "11"], ["F", "12"], ["S", "13"]];
  const posts: [string, string][] = [[kinds[0], "9:00 AM"], [kinds[1], "12:00 PM"]];
  return (
    <Mock label={`A week of the calendar with Thursday picked and two ${net.name} posts scheduled for 9:00 AM and 12:00 PM`}>
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>June 2026</p><span className={m.tabs}><i>List</i><i className={m.tabOn}>Calendar</i></span></div>
        <div className={m.week}>{days.map(([d, n], i) => <span key={i} className={i === 4 ? m.dayOn : m.day}><i>{d}</i>{n}</span>)}</div>
        {posts.map(([kind, time]) => (
          <div className={m.row} key={kind + time}>
            <Logo id={net.id} />
            <span className={m.grow}><b>{kind}</b></span>
            <span className={`${m.pill} ${m.line}`}><Clock width={11} height={11} />{time}</span>
          </div>
        ))}
      </div>
    </Mock>
  );
}

/** Step 3 ("published") or a status feature ("retry"): the queue with this network's post statuses. */
export function NetStatus({ net, variant = "published" }: { net: NetMock; variant?: "published" | "retry" }) {
  if (variant === "retry") {
    return (
      <Mock label={`A failed ${net.name} post with its error and a Retry button, and the same post published after the retry`}>
        <div className={m.card}>
          <div className={m.rowTight}><p className={m.title}>Queue</p><span className={`${m.pill} ${m.line}`}>{net.name}</span></div>
          <div className={m.row}><Logo id={net.id} /><span className={m.grow}><b>{net.kind}</b><span className={m.sub}>Failed · fix and retry</span></span><span className={`${m.pill} ${m.red}`}><RotateCw width={10} height={10} />Retry</span></div>
          <div className={m.row}><Logo id={net.id} /><span className={m.grow}><b>{net.kind}</b><span className={m.sub}>Thu 9:00 AM</span></span><span className={`${m.pill} ${m.mint}`}><Ok />Published</span></div>
        </div>
      </Mock>
    );
  }
  const rows: [string, string, boolean][] = [["Mon 9:00 AM", net.kind, true], ["Wed 12:00 PM", net.kind, true], ["Fri 6:30 PM", net.kind, false]];
  return (
    <Mock label={`The publishing queue for ${net.name}: two posts published and one scheduled for Friday`}>
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Publishing queue</p><span className={`${m.pill} ${m.line}`}>{net.name}</span></div>
        {rows.map(([when, kind, done]) => (
          <div className={m.row} key={when}><Logo id={net.id} /><span className={m.grow}><b>{kind}</b><span className={m.sub}>{when}</span></span><span className={`${m.pill} ${done ? m.mint : m.sand}`}>{done ? <><Ok />Published</> : "Scheduled"}</span></div>
        ))}
      </div>
    </Mock>
  );
}

/** One composer, several channels: this network ticked beside others, a caption per channel. */
export function NetChannels({ net, others }: { net: NetMock; others: [string, string][] }) {
  const list: [string, string][] = [[net.id, net.name], ...others];
  return (
    <Mock label={`The composer with ${list.map((l) => l[1]).join(", ")} selected and a caption for each channel`}>
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Post to</p><span className={`${m.pill} ${m.sand}`}>{list.length} channels</span></div>
        {list.map(([id, name], i) => (
          <div className={m.row} key={id}><Logo id={id} /><span className={m.grow}>{name}<span className={m.sub}>{i === 0 ? "Caption for this channel" : "Same caption, edited"}</span></span><span className={`${m.pill} ${m.mint} ${m.tick}`}><Ok /></span></div>
        ))}
      </div>
    </Mock>
  );
}

/** The post types this network takes, one row each, the first selected. */
export function NetFormats({ net, formats }: { net: NetMock; formats: [string, string][] }) {
  return (
    <Mock label={`The ${net.name} post type picker: ${formats.map((f) => f[0]).join(", ")}`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>Post type</b></span><span className={`${m.pill} ${m.line}`}>{net.name}</span></div>
        {formats.map(([name, note], i) => (
          <div className={m.row} key={name}>
            <span className={m.thumb}>{i === 0 ? <Type width={13} height={13} /> : <ImageIcon width={13} height={13} />}</span>
            <span className={m.grow}><b>{name}</b><span className={m.sub}>{note}</span></span>
            {i === 0 ? <span className={`${m.pill} ${m.darkPill}`}>Selected</span> : null}
          </div>
        ))}
      </div>
    </Mock>
  );
}

/** The text field with this network's character limit. */
export function NetLimit({ net, used, limit }: { net: NetMock; used: string; limit: string }) {
  return (
    <Mock label={`The ${net.name} text field with a counter showing ${used} of ${limit} characters used`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>Text</b></span><span className={`${m.pill} ${m.mint}`}><Ok />Within limit</span></div>
        <div className={`${m.textarea} ${m.typed}`}>{[...SAMPLE, "Comment LINK for early access."].map((t) => <span key={t}>{t}</span>)}</div>
        <div className={m.rowTight}><span className={m.sub}>Character limit</span><b>{used} / {limit}</b></div>
      </div>
    </Mock>
  );
}

/** Attached media: a strip of photos with a counter. */
export function NetMedia({ net, photos, count }: { net: NetMock; photos: string[]; count: string }) {
  return (
    <Mock label={`${photos.length} photos attached to a ${net.name} post, ${count}`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>Media</b></span><span className={`${m.pill} ${m.sand}`}>{count}</span></div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${photos.length}, 1fr)`, gap: 5 }}>
          {photos.map((p) => (
            <span key={p} style={{ position: "relative", aspectRatio: "1", borderRadius: 9, overflow: "hidden", background: "var(--ip-beige)" }}>
              <Image src={`/landing/photos/${p}.webp`} width={160} height={160} sizes="80px" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            </span>
          ))}
        </div>
        <span className={`${m.pill} ${m.mint} ${m.self}`}><Ok />Ready to publish</span>
      </div>
    </Mock>
  );
}

/** A link inside the post, shown as a preview card with its web address. */
export function NetLink({ net, photo, url }: { net: NetMock; photo: string; url: string }) {
  return (
    <Mock label={`A ${net.name} post with a link preview card for ${url}`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>Link preview</b></span><span className={`${m.pill} ${m.mint}`}><Ok />Valid link</span></div>
        <div className={m.media}><Image src={`/landing/photos/${photo}.webp`} width={560} height={420} sizes="320px" alt="" /></div>
        <div className={m.field}><Link2 width={12} height={12} />{url}</div>
      </div>
    </Mock>
  );
}

/** Per-post settings for this network (who can see it, buttons, toggles), as a settings list. */
export function NetOptions({ net, title, rows }: { net: NetMock; title: string; rows: [string, string][] }) {
  return (
    <Mock label={`${net.name} post settings: ${rows.map((r) => `${r[0]} ${r[1]}`).join(", ")}`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>{title}</b></span><span className={`${m.pill} ${m.line}`}>{net.name}</span></div>
        {rows.map(([label, value], i) => (
          <div className={m.rowTight} key={label}><span className={m.grow}>{label}</span>{value === "on" ? <span className={m.toggle}><i /></span> : <span className={`${m.pill} ${i === 0 ? m.darkPill : m.line}`}>{value}</span>}</div>
        ))}
      </div>
    </Mock>
  );
}

/** Pick where the post goes: boards, servers or business locations. */
export function NetPlaces({ net, title, places }: { net: NetMock; title: string; places: string[] }) {
  return (
    <Mock label={`Choosing where the ${net.name} post goes: ${places.join(", ")}; the first one is selected`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>{title}</b></span><span className={`${m.pill} ${m.sand}`}>{places.length}</span></div>
        {places.map((p, i) => (
          <div className={m.row} key={p}><span className={m.avatar}><MapPin width={11} height={11} /></span><span className={m.grow}>{p}</span>{i === 0 ? <span className={`${m.pill} ${m.mint}`}><Ok />Selected</span> : <span className={`${m.pill} ${m.line}`}>Pick</span>}</div>
        ))}
      </div>
    </Mock>
  );
}

/** Title, description and tags filled in before an upload (video networks and Pins). */
export function NetDetails({ net, fields }: { net: NetMock; fields: [string, string][] }) {
  return (
    <Mock label={`The ${net.name} details form with ${fields.map((f) => f[0]).join(", ")} filled in`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={net.id} /><b>Details</b></span><span className={`${m.pill} ${m.red}`}><Sparkles width={10} height={10} />Example</span></div>
        {fields.map(([label, value]) => (
          <div key={label} style={{ display: "grid", gap: 3 }}><span className={m.sub}>{label}</span><div className={m.field} style={{ color: "var(--ink)" }}>{value}</div></div>
        ))}
      </div>
    </Mock>
  );
}

/** Sign-up card: an e-mail field, the Free plan picked, no card asked for. */
export function NetSignup() {
  return (
    <Mock label="The sign-up card with an e-mail field and the Free plan selected, with no credit card needed">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Create your account</p><span className={`${m.pill} ${m.mint}`}><Ok />Free plan</span></div>
        <div className={m.field}>you@example.com</div>
        <div className={m.rowTight}><span className={m.sub}>Credit card</span><span className={`${m.pill} ${m.line}`}>Not needed</span></div>
        <span className={`${m.pill} ${m.red} ${m.center}`}>Start free</span>
      </div>
    </Mock>
  );
}

/** A week of the plan: one row per day with the format booked for it. */
export function NetWeekPlan({ days }: { days: [string, string][] }) {
  const tone: Record<string, string> = { Reel: m.red, Carousel: m.sand, Stories: m.mint };
  return (
    <Mock label={`A weekly plan: ${days.map(([d, f]) => `${d} ${f}`).join(", ")}`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id="instagram" /><b>This week</b></span><span className={`${m.pill} ${m.line}`}>{days.length} posts</span></div>
        {days.map(([d, f]) => (
          <div className={m.rowTight} key={d}><span className={m.sub}>{d}</span><span className={`${m.pill} ${tone[f] ?? m.darkPill}`}>{f}</span></div>
        ))}
      </div>
    </Mock>
  );
}
