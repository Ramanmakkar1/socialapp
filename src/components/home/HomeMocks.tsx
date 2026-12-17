// Homepage product visuals (2026-12-17 rebrand): small interface mock-ups built in HTML/CSS for the tinted
// area at the top of the homepage cards. They use the app's own vocabulary (Publish, Calendar, Scheduled,
// Auto-DM, Contacts, Link in bio, Insights) and sample content only. Not illustrations: no characters.
// Each one is exposed to assistive tech as a single image with a text description.
import type { ReactNode } from "react";
import { ArrowDown, Check, Clock, Image as ImageIcon, Link2, Mail, Sparkles, User } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import m from "./homeMocks.module.css";

function Mock({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? `${m.mock} ${m.wide}` : m.mock} role="img" aria-label={label}>
      <div className={m.inner} aria-hidden="true">{children}</div>
    </div>
  );
}

const Logo = ({ id }: { id: string }) => <span className={m.logo}><BrandLogo id={id} size={14} /></span>;
const Ok = () => <Check width={11} height={11} strokeWidth={2.4} />;

/** Step 1: the connect dialog, two channels connected and one waiting. */
export function MockConnect() {
  return (
    <Mock label="The connect screen: Instagram and Facebook Pages are connected, Threads is ready to connect">
      <div className={m.card}>
        <p className={m.title}>Connect a channel</p>
        {[["instagram", "Instagram", true], ["facebook", "Facebook Pages", true], ["threads", "Threads", false]].map(([id, name, on]) => (
          <div className={m.row} key={id as string}>
            <Logo id={id as string} />
            <span className={m.grow}>{name}</span>
            {on ? <span className={`${m.pill} ${m.mint}`}><Ok />Connected</span> : <span className={`${m.pill} ${m.line}`}>Connect</span>}
          </div>
        ))}
      </div>
    </Mock>
  );
}

/** Step 2: a week strip with one day picked and a time. */
export function MockPickTime() {
  const days: [string, string][] = [["S", "7"], ["M", "8"], ["T", "9"], ["W", "10"], ["T", "11"], ["F", "12"], ["S", "13"]];
  return (
    <Mock label="A week of the calendar with Thursday picked and a post scheduled for 9:00 AM">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>June 2026</p><span className={`${m.pill} ${m.sand}`}>Week</span></div>
        <div className={m.week}>
          {days.map(([d, n], i) => <span key={i} className={i === 4 ? m.dayOn : m.day}><i>{d}</i>{n}</span>)}
        </div>
        <div className={m.row}>
          <span className={m.thumb}><ImageIcon width={13} height={13} /></span>
          <span className={m.grow}><b>Reel</b><span className={m.sub}>Instagram</span></span>
          <span className={`${m.pill} ${m.line}`}><Clock width={11} height={11} />9:00 AM</span>
        </div>
        <span className={`${m.pill} ${m.mint} ${m.self}`}><Ok />Scheduled</span>
      </div>
    </Mock>
  );
}

/** Step 3: a keyword comment turns into an automatic DM. */
export function MockCommentToDm() {
  return (
    <Mock label="A comment with the keyword GUIDE turns into an automatic DM that carries the link">
      <div className={m.stack}>
        <div className={`${m.card} ${m.slim}`}>
          <div className={m.row}><span className={m.avatar}><User width={12} height={12} /></span><span className={m.grow}><span className={m.sub}>New comment</span><b>GUIDE please</b></span><span className={`${m.pill} ${m.sand}`}>Keyword</span></div>
        </div>
        <span className={m.arrow}><ArrowDown width={13} height={13} /></span>
        <div className={`${m.card} ${m.slim} ${m.dark}`}>
          <div className={m.row}><span className={m.grow}><span className={m.sub}>Auto-DM</span><b>Here is your link</b></span><span className={`${m.pill} ${m.red}`}><Link2 width={11} height={11} />Open</span></div>
        </div>
      </div>
    </Mock>
  );
}

/** A working week on the Publish calendar with three scheduled posts. */
export function MockWeek({ wide }: { wide?: boolean }) {
  const cols = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const posts: Record<number, [string, string, string]> = { 0: ["instagram", "9:00 AM", m.mintBg], 2: ["facebook", "12:00 PM", m.sandBg], 3: ["youtube", "3:00 PM", m.redBg] };
  return (
    <Mock wide={wide} label="The Publish calendar for one week with three posts scheduled on different channels">
      <div className={`${m.card} ${m.full}`}>
        <div className={m.rowTight}><p className={m.title}>Publish</p><span className={m.tabs}><i>List</i><i className={m.tabOn}>Calendar</i><i>Grid</i></span></div>
        <div className={m.cal}>
          {cols.map((c, i) => (
            <div key={c} className={m.calCol}>
              <span className={m.calHead}>{c}</span>
              {posts[i] ? <span className={`${m.post} ${posts[i][2]}`} style={{ marginTop: i * 7 }}><Logo id={posts[i][0]} /><em>{posts[i][1]}</em></span> : null}
            </div>
          ))}
        </div>
      </div>
    </Mock>
  );
}

/** An Auto-DM automation: keywords, the reply, switched on. */
export function MockKeyword() {
  return (
    <Mock label="An Auto-DM automation with the keywords LINK and PRICE, set to send a DM with the link, switched on">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Auto-DM</p><span className={m.toggle}><i /></span></div>
        <span className={m.sub}>When a comment contains</span>
        <div className={m.chips}><span className={`${m.pill} ${m.sand}`}>LINK</span><span className={`${m.pill} ${m.sand}`}>PRICE</span></div>
        <span className={m.sub}>Send a DM with</span>
        <div className={m.field}><Link2 width={12} height={12} />Your link</div>
      </div>
    </Mock>
  );
}

/** The Contacts list filling with e-mails captured in DMs. */
export function MockLeads() {
  const rows: [string, string][] = [["riya@example.com", "Reel"], ["sam@example.com", "Carousel"], ["lee@example.com", "Post"]];
  return (
    <Mock label="The Contacts list with three e-mail addresses captured from DMs, each tagged with the post it came from">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Contacts</p><span className={`${m.pill} ${m.mint}`}>New leads</span></div>
        {rows.map(([mail, src]) => (
          <div className={m.row} key={mail}><span className={m.avatar}><Mail width={11} height={11} /></span><span className={m.grow}>{mail}</span><span className={m.sub}>{src}</span></div>
        ))}
      </div>
    </Mock>
  );
}

/** The Publish list view: what goes out next. */
export function MockQueue() {
  const rows: [string, string][] = [["instagram", "Mon 9:00 AM"], ["facebook", "Wed 12:00 PM"], ["threads", "Fri 6:30 PM"]];
  return (
    <Mock label="The Publish list with three scheduled posts for Instagram, Facebook and Threads">
      <div className={m.card}>
        {rows.map(([id, when]) => (
          <div className={m.row} key={id}><Logo id={id} /><span className={m.grow}><span className={m.bar} /><span className={m.sub}>{when}</span></span><span className={`${m.pill} ${m.mint}`}>Scheduled</span></div>
        ))}
      </div>
    </Mock>
  );
}

/** A DM thread: the keyword in, the link out. */
export function MockThread() {
  return (
    <Mock label="An Instagram DM thread: the follower's keyword GUIDE, then the automatic reply with a link button">
      <div className={m.thread}>
        <span className={m.in}>GUIDE</span>
        <span className={m.out}>Here is the guide you asked for</span>
        <span className={`${m.out} ${m.linkBtn}`}><Link2 width={12} height={12} />Open link</span>
        <span className={m.meta}>Auto-DM sent</span>
      </div>
    </Mock>
  );
}

/** A caption draft in the post editor. */
export function MockCaption() {
  return (
    <Mock label="The post editor with a caption draft and a button to rewrite it">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Caption</p><span className={`${m.pill} ${m.sand}`}>Draft</span></div>
        <div className={m.textarea}><span className={m.bar} /><span className={m.bar} /><span className={`${m.bar} ${m.short}`} /></div>
        <span className={`${m.pill} ${m.darkPill} ${m.self}`}><Sparkles width={11} height={11} />Rewrite</span>
      </div>
    </Mock>
  );
}

/** Asking for an e-mail in the DM and saving it. */
export function MockEmailAsk({ wide }: { wide?: boolean }) {
  return (
    <Mock wide={wide} label="A DM asks for an e-mail address, the follower replies, and the address is saved to Contacts">
      <div className={m.thread}>
        <span className={m.out}>What is your e-mail? I will send the link there too.</span>
        <span className={m.in}>riya@example.com</span>
        <span className={`${m.pill} ${m.mint} ${m.center}`}><Ok />Saved to Contacts</span>
      </div>
    </Mock>
  );
}

/** A link-in-bio page with three links. */
export function MockBio() {
  return (
    <Mock label="A link-in-bio page with three link buttons">
      <div className={`${m.card} ${m.bio}`}>
        <span className={m.avatarLg}><User width={16} height={16} /></span>
        {["Free guide", "Shop", "Book a call"].map((t, i) => <span key={t} className={i === 0 ? `${m.bioLink} ${m.bioOn}` : m.bioLink}>{t}</span>)}
      </div>
    </Mock>
  );
}

/** Insights: one bar per post, reach against leads. */
export function MockChart() {
  const bars = [38, 56, 44, 72, 60, 88];
  return (
    <Mock label="The Insights chart with one bar per post for reach and a second for leads">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Insights</p><span className={m.legend}><i className={m.k1} />Reach<i className={m.k2} />Leads</span></div>
        <div className={m.chart}>{bars.map((h, i) => <span key={i}><i style={{ height: `${h}%` }} /><i className={m.b2} style={{ height: `${Math.round(h * 0.45)}%` }} /></span>)}</div>
      </div>
    </Mock>
  );
}
