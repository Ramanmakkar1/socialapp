// Homepage product visuals (2026-12-17 rebrand): small interface mock-ups built in HTML/CSS for the tinted
// area at the top of the homepage cards. They use the app's own vocabulary (Publish, Calendar, Scheduled,
// Auto-DM, Contacts, Link in bio, Insights) and sample content only. Not illustrations: no characters.
// Each one is exposed to assistive tech as a single image with a text description.
import Image from "next/image";
import type { ReactNode } from "react";
import { ArrowDown, Bot, Check, Clock, Download, FileText, KeyRound, Link2, Mail, Sparkles, Terminal, User } from "lucide-react";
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

/** Step 1: the connect dialog. Two channels connected, a third switching to Connected, two waiting. */
export function MockConnect() {
  const rows: [string, string, "on" | "now" | "off"][] = [["instagram", "Instagram", "on"], ["facebook", "Facebook Pages", "on"], ["threads", "Threads", "now"], ["youtube", "YouTube", "off"], ["linkedin", "LinkedIn", "off"]];
  return (
    <Mock label="The connect screen with five networks: Instagram and Facebook Pages are connected, Threads is being connected, YouTube and LinkedIn are ready to connect">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Connect a channel</p><span className={m.sub}>Official login</span></div>
        {rows.map(([id, name, st]) => (
          <div className={m.row} key={id}>
            <Logo id={id} />
            <span className={m.grow}>{name}</span>
            {st === "on" ? <span className={`${m.pill} ${m.mint}`}><Ok />Connected</span> : st === "off" ? <span className={`${m.pill} ${m.line}`}>Connect</span> : (
              <span className={m.swap}><span className={`${m.pill} ${m.darkPill}`}>Connect</span><span className={`${m.pill} ${m.mint}`}><Ok />Connected</span></span>
            )}
          </div>
        ))}
      </div>
    </Mock>
  );
}

/** Step 2: a week of the calendar with a day picked, two posts and their times. */
export function MockPickTime() {
  const days: [string, string][] = [["S", "7"], ["M", "8"], ["T", "9"], ["W", "10"], ["T", "11"], ["F", "12"], ["S", "13"]];
  const posts: [string, string, string][] = [["Reel", "instagram", "9:00 AM"], ["Carousel", "facebook", "12:00 PM"]];
  return (
    <Mock label="A week of the calendar with Thursday picked, a Reel scheduled for 9:00 AM and a carousel for 12:00 PM">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>June 2026</p><span className={m.tabs}><i>List</i><i className={m.tabOn}>Calendar</i><i>Grid</i></span></div>
        <div className={m.week}>
          {days.map(([d, n], i) => <span key={i} className={i === 4 ? m.dayOn : m.day}><i>{d}</i>{n}</span>)}
        </div>
        {posts.map(([kind, id, time]) => (
          <div className={m.row} key={kind}>
            <Logo id={id} />
            <span className={m.grow}><b>{kind}</b></span>
            <span className={`${m.pill} ${m.line}`}><Clock width={11} height={11} />{time}</span>
            <span className={`${m.pill} ${m.mint}`}><Ok />Scheduled</span>
          </div>
        ))}
      </div>
    </Mock>
  );
}

/** Step 3: a keyword comment, the automatic DM it triggers, and the link inside it, in order. */
export function MockCommentToDm() {
  return (
    <Mock label="A comment with the keyword GUIDE turns into an automatic DM that carries the link">
      <div className={`${m.stack} ${m.seq}`}>
        <div className={`${m.card} ${m.slim}`}>
          <div className={m.row}><span className={m.avatar}><User width={12} height={12} /></span><span className={m.grow}><span className={m.sub}>New comment</span><b>GUIDE please</b></span><span className={`${m.pill} ${m.sand}`}>Keyword</span></div>
        </div>
        <span className={m.arrow}><ArrowDown width={13} height={13} /></span>
        <div className={`${m.card} ${m.slim} ${m.dark}`}>
          <div className={m.row}><span className={m.grow}><span className={m.sub}>Auto-DM</span><b>Here is your link</b></span><span className={`${m.pill} ${m.red}`}><Link2 width={11} height={11} />Open</span></div>
        </div>
        <span className={`${m.pill} ${m.mint} ${m.center}`}><Ok />Auto-DM sent</span>
      </div>
    </Mock>
  );
}

/** A working week on the Publish calendar with three scheduled posts. */
export function MockWeek({ wide, lead = "instagram", only }: { wide?: boolean; lead?: string; /** Every post on the `lead` network (network pages). */ only?: boolean }) {
  const cols = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const posts: Record<number, [string, string, string]> = { 0: [lead, "9:00 AM", m.mintBg], 2: [only ? lead : lead === "facebook" ? "instagram" : "facebook", "12:00 PM", m.sandBg], 3: [only ? lead : lead === "youtube" ? "instagram" : "youtube", "3:00 PM", m.redBg] };
  return (
    <Mock wide={wide} label={only ? "The Publish calendar for one week with three posts scheduled" : "The Publish calendar for one week with three posts scheduled on different channels"}>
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

/** Comment, then the automatic DM, then the link: the whole flow in one card. */
export function MockThread() {
  return (
    <Mock label="A comment with the keyword GUIDE, the automatic Instagram DM it triggers, and the link button inside that DM">
      <div className={`${m.card} ${m.dmCard}`}>
        <div className={m.rowTight}><span className={m.row}><Logo id="instagram" /><b>Comment to DM</b></span><span className={`${m.pill} ${m.mint}`}><Ok />Auto-DM sent</span></div>
        <div className={m.thread}>
          <span className={m.metaL}>Comment on your post</span>
          <span className={m.in}>GUIDE</span>
          <span className={m.meta}>Auto-DM</span>
          <span className={m.out}>Here is the guide you asked for</span>
          <span className={`${m.out} ${m.linkBtn}`}><Link2 width={12} height={12} />Open link</span>
        </div>
      </div>
    </Mock>
  );
}

/** The caption field of the post editor with an example caption, tone chips and a character counter. */
export function MockComposer() {
  const lines = ["Spring drop lands Friday at 9 AM.", "Three new colours, same soft cotton.", "Comment LINK for early access."];
  return (
    <Mock label="The caption field of the post editor with an example caption, tone chips for Friendly, Professional and Playful, a Write with AI button and a character counter">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Caption</p><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        <div className={`${m.textarea} ${m.typed}`}>{lines.map((t) => <span key={t}>{t}</span>)}</div>
        <div className={m.chips}><span className={`${m.pill} ${m.darkPill}`}>Friendly</span><span className={`${m.pill} ${m.line}`}>Professional</span><span className={`${m.pill} ${m.line}`}>Playful</span></div>
        <div className={m.rowTight}><span className={`${m.pill} ${m.red}`}><Sparkles width={11} height={11} />Write with AI</span><span className={m.sub}>101 / 2,200</span></div>
      </div>
    </Mock>
  );
}

/** Asking for an e-mail in the DM and saving it. */
export function MockEmailAsk({ wide }: { wide?: boolean }) {
  return (
    <Mock wide={wide} label="An example Instagram DM thread: the automatic message asks for an e-mail address, the follower replies, and the address is saved to Contacts">
      <div className={`${m.card} ${m.dmCard}`}>
        <div className={m.rowTight}><span className={m.row}><Logo id="instagram" /><b>Direct message</b></span><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        <div className={m.thread}>
          <span className={m.out}>What is your e-mail? I will send the link there too.</span>
          <span className={m.in}>riya@example.com</span>
          <span className={`${m.pill} ${m.mint} ${m.center}`}><Ok />Saved to Contacts</span>
        </div>
      </div>
    </Mock>
  );
}

/** A link-in-bio page inside a phone frame, with three links. Example data. */
export function MockBio() {
  return (
    <Mock label="An example link-in-bio page in a phone frame: an avatar, a handle and three link buttons, the first one highlighted">
      <div className={m.phone}>
        <span className={`${m.pill} ${m.sand} ${m.center}`}>Example</span>
        <span className={m.avatarLg}><User width={16} height={16} /></span>
        <b className={m.handle}>@your.shop</b>
        {["Free guide", "Shop", "Book a call"].map((t, i) => <span key={t} className={i === 0 ? `${m.bioLink} ${m.bioOn}` : m.bioLink}>{t}{i === 0 ? <em>128 clicks</em> : null}</span>)}
      </div>
    </Mock>
  );
}

/** Insights: one bar pair per day with grid lines, a legend and three example figures. */
export function MockChart() {
  const bars = [38, 56, 44, 72, 60, 88];
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <Mock label="An example Insights chart: reach and leads for six days, with example totals for reach, link clicks and leads">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Insights</p><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        <span className={m.legend}><i className={m.k1} />Reach<i className={m.k2} />Leads</span>
        <div className={m.chart}>{bars.map((h, i) => <span key={i}><i style={{ height: `${h}%` }} /><i className={m.b2} style={{ height: `${Math.round(h * 0.45)}%` }} /></span>)}</div>
        <div className={m.ticks}>{days.map((d) => <span key={d}>{d}</span>)}</div>
        <div className={m.metrics}><span><b>2.4k</b>Reach</span><span><b>312</b>Link clicks</span><span><b>48</b>Leads</span></div>
      </div>
    </Mock>
  );
}

/** A scheduled post for one network, with real content: a photo for image and video posts (video gets a
 *  play mark), a short example text for text posts. Used as the hero card of each scheduler page. */
export function MockNetworkPost({ id, network, kind }: { id: string; network: string; kind: string }) {
  const text = /^(Post|Thread)$/.test(kind);
  const video = /^(Video|Short|Reel)$/.test(kind);
  const photo = id === "pinterest" ? "net-pinterest" : id === "youtube" ? "net-youtube" : id === "tiktok" ? "net-tiktok" : "photo-creator";
  return (
    <Mock label={`The post editor with an example ${kind.toLowerCase()} for ${network}, scheduled for Thursday at 9:00 AM`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={id} /><b>{network}</b></span><span className={`${m.pill} ${m.sand}`}>{kind}</span></div>
        {text ? (
          <div className={`${m.textarea} ${m.postText}`}><span>Spring drop lands Friday at 9 AM.</span><span>Three new colours, same soft cotton.</span></div>
        ) : (
          <>
            <div className={m.media}>
              <Image src={`/landing/photos/${photo}.webp`} width={560} height={420} sizes="320px" alt="" />
              {video ? <span className={m.play} /> : null}
            </div>
            <span className={m.capLine}>Spring drop lands Friday at 9 AM.</span>
          </>
        )}
        <div className={m.rowTight}><span className={`${m.pill} ${m.line}`}><Clock width={11} height={11} />Thu 9:00 AM</span><span className={`${m.pill} ${m.mint}`}><Ok />Scheduled</span></div>
      </div>
    </Mock>
  );
}

/** "Poskoo vs <tool>": what Poskoo does in one plan. Only Poskoo's own features are stated. */
export function MockVersus({ other }: { other: string }) {
  const rows = ["Scheduling calendar", "Comment to DM", "Lead capture", "Link in bio"];
  return (
    <Mock label={`A card titled Poskoo vs ${other} listing what one Poskoo plan includes: scheduling calendar, comment to DM, lead capture and link in bio`}>
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Poskoo vs {other}</p><span className={`${m.pill} ${m.darkPill}`}>One plan</span></div>
        {rows.map((r) => (
          <div className={m.row} key={r}><span className={`${m.pill} ${m.mint} ${m.tick}`}><Ok /></span><span className={m.grow}>{r}</span><span className={m.sub}>Poskoo</span></div>
        ))}
      </div>
    </Mock>
  );
}

/** Help centre card: a search field and the help page's own category names. */
export function MockHelp() {
  const cats = ["Start here", "Troubleshooting", "Auto-DM", "Scheduling", "Link in bio", "Contact"];
  return (
    <Mock label="A help card with a search field and the categories Start here, Troubleshooting, Auto-DM, Scheduling, Link in bio and Contact">
      <div className={m.card}>
        <p className={m.title}>Help center</p>
        <div className={m.field}>Search the guides</div>
        <div className={m.chips}>{cats.map((c, i) => <span key={c} className={`${m.pill} ${i === 0 ? m.darkPill : m.line}`}>{c}</span>)}</div>
      </div>
    </Mock>
  );
}

/** Contact: the DM thread with the page's own reply-time line. */
export function MockContact() {
  return (
    <Mock label="A message thread with the note: We reply within one business day">
      <div className={`${m.card} ${m.dmCard}`}>
        <div className={m.rowTight}><p className={m.title}>Support</p><span className={`${m.pill} ${m.mint}`}><Clock width={11} height={11} />We reply within one business day</span></div>
        <div className={m.thread}>
          <span className={m.in}>Need a hand with scheduling or auto-DM?</span>
          <span className={m.out}>We are on it.</span>
        </div>
      </div>
    </Mock>
  );
}

/* 2026-12-18: mock-ups for the inbox, AI-assistant, developer and tool pages (MockInbox, MockInboxReply,
   MockChatToQueue, MockApiKey and MockDraftReview first built by WP4 in src/components/product/ProductMocks.tsx). */

/** The shared inbox: comments and messages from three networks in one list, one conversation open. */
export function MockInbox() {
  const rows: [string, string, string, boolean][] = [
    ["instagram", "Comment", "Is this in stock in blue?", true],
    ["facebook", "Message", "What time do you open Sunday?", true],
    ["threads", "Reply", "Love this, link please", false],
  ];
  return (
    <Mock label="An example shared inbox with an Instagram comment, a Facebook message and a Threads reply in one list, two of them unread">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Inbox</p><span className={`${m.pill} ${m.red}`}>2 unread</span></div>
        {rows.map(([id, kind, text, unread]) => (
          <div className={m.row} key={id}>
            <Logo id={id} />
            <span className={m.grow}><span className={m.sub}>{kind}</span><b>{text}</b></span>
            {unread ? <span className={`${m.pill} ${m.sand}`}>New</span> : <span className={`${m.pill} ${m.mint}`}><Ok />Replied</span>}
          </div>
        ))}
      </div>
    </Mock>
  );
}

/** One inbox conversation with a drafted reply waiting to be sent. */
export function MockInboxReply() {
  return (
    <Mock label="An example inbox conversation: a customer asks if an item is in stock and a drafted reply waits to be sent">
      <div className={`${m.card} ${m.dmCard}`}>
        <div className={m.rowTight}><span className={m.row}><Logo id="instagram" /><b>@riya.makes</b></span><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        <div className={m.thread}>
          <span className={m.in}>Is this in stock in blue?</span>
          <span className={m.out}>Yes! Blue ships Friday. Want the link?</span>
          <span className={`${m.pill} ${m.red} ${m.center}`}><Sparkles width={11} height={11} />Suggested reply</span>
        </div>
      </div>
    </Mock>
  );
}

/** An AI assistant chat that turns into scheduled posts on the Publish list. */
export function MockChatToQueue({ assistant = "AI assistant" }: { assistant?: string }) {
  return (
    <Mock label={`An example chat with ${assistant}: the request to schedule two posts for Thursday becomes two scheduled posts in Poskoo`}>
      <div className={`${m.stack} ${m.seq}`}>
        <div className={`${m.card} ${m.dmCard}`}>
          <div className={m.rowTight}><span className={m.row}><span className={m.avatar}><Bot width={12} height={12} /></span><b>{assistant}</b></span><span className={`${m.pill} ${m.sand}`}>Example</span></div>
          <div className={m.thread}>
            <span className={m.in}>Schedule the launch post for Thursday 9 AM on Instagram and Threads</span>
            <span className={m.out}>Done. 2 posts scheduled in Poskoo.</span>
          </div>
        </div>
        <div className={`${m.card} ${m.slim}`}>
          {([["instagram", "Thu 9:00 AM"], ["threads", "Thu 9:00 AM"]] as const).map(([id, when]) => (
            <div className={m.row} key={id}><Logo id={id} /><span className={m.grow}><span className={m.bar} /><span className={m.sub}>{when}</span></span><span className={`${m.pill} ${m.mint}`}><Ok />Scheduled</span></div>
          ))}
        </div>
      </div>
    </Mock>
  );
}

/** The API key card: a masked key with a copy button, connection confirmed. */
export function MockApiKey() {
  return (
    <Mock label="An example API key card: a masked Poskoo API key with a copy button and a Connected status">
      <div className={`${m.card} ${m.dark}`}>
        <div className={m.rowTight}><span className={m.row}><span className={m.avatar}><KeyRound width={12} height={12} /></span><b>API key</b></span><span className={`${m.pill} ${m.mint}`}><Ok />Connected</span></div>
        <div className={`${m.field} ${m.mono}`}>psk_live_••••••••••••3f9a</div>
        <div className={m.rowTight}><span className={m.sub}>Created today</span><span className={`${m.pill} ${m.red}`}>Copy</span></div>
      </div>
    </Mock>
  );
}

/** A post written by an assistant waiting in the queue for review before it goes out. */
export function MockDraftReview() {
  return (
    <Mock label="An example draft post written by an assistant, waiting for review, with a time and an Approve button">
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id="linkedin" /><b>Draft</b></span><span className={`${m.pill} ${m.sand}`}>Needs review</span></div>
        <div className={`${m.textarea} ${m.postText}`}><span>Three lessons from our first 100 customers.</span><span>Thread below.</span></div>
        <div className={m.rowTight}><span className={`${m.pill} ${m.line}`}><Clock width={11} height={11} />Tue 8:30 AM</span><span className={`${m.pill} ${m.darkPill}`}><User width={11} height={11} />Approve</span></div>
      </div>
    </Mock>
  );
}

/** A terminal: one API request that schedules a post, and the JSON reply. `lines` replaces the example. */
export function MockTerminal({ title = "Terminal", lines }: { title?: string; lines?: [kind: "cmd" | "out" | "ok", text: string][] }) {
  const rows = lines ?? [
    ["cmd", "curl -X POST /api/v1/posts"],
    ["out", '  -H "Authorization: Bearer psk_••••"'],
    ["out", '  -d \'{"network":"instagram","at":"Thu 09:00"}\''],
    ["ok", '{ "status": "scheduled" }'],
  ];
  return (
    <Mock label={`An example ${title.toLowerCase()} window: an API request that schedules an Instagram post for Thursday at 9:00 and the reply with status scheduled`}>
      <div className={`${m.card} ${m.dark} ${m.term}`}>
        <div className={m.rowTight}><span className={m.dots}><i /><i /><i /></span><span className={m.sub}><Terminal width={11} height={11} /> {title}</span></div>
        <div className={m.code}>
          {rows.map(([k, t], i) => <span key={i} className={k === "cmd" ? m.cmd : k === "ok" ? m.okLine : undefined}>{t}</span>)}
        </div>
      </div>
    </Mock>
  );
}

/** Exporting a report: file rows with a CSV badge and a download button. Example data. */
export function MockExport() {
  const rows: [string, string][] = [["Post", "Reach"], ["Spring drop Reel", "2,410"], ["Behind the scenes", "1,180"], ["Weekend offer", "964"]];
  return (
    <Mock label="An example export card: a table of posts and their reach, with a CSV file badge and a Download button">
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><span className={m.thumb}><FileText width={13} height={13} /></span><b>insights-june.csv</b></span><span className={`${m.pill} ${m.sand}`}>CSV</span></div>
        <div className={m.sheet}>
          {rows.map(([a, b], i) => <span key={a} className={i === 0 ? m.sheetHead : undefined}><i>{a}</i><i>{b}</i></span>)}
        </div>
        <div className={m.rowTight}><span className={m.sub}>4 columns · 30 days</span><span className={`${m.pill} ${m.darkPill}`}><Download width={11} height={11} />Download</span></div>
      </div>
    </Mock>
  );
}

/** A ready-made template card: name, what it sends, and a Use template button. */
export function MockTemplate({ name = "Free guide", keyword = "GUIDE", text = "Here is the guide you asked for" }: { name?: string; keyword?: string; text?: string }) {
  return (
    <Mock label={`An example template card named ${name}: when someone comments ${keyword}, send a DM with the text ${text}, with a Use template button`}>
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>{name}</p><span className={`${m.pill} ${m.mint}`}>Template</span></div>
        <span className={m.sub}>When a comment contains</span>
        <div className={m.chips}><span className={`${m.pill} ${m.sand}`}>{keyword}</span></div>
        <span className={m.sub}>Send a DM</span>
        <span className={`${m.out} ${m.self}`}>{text}</span>
        <span className={`${m.pill} ${m.red} ${m.center}`}>Use template</span>
      </div>
    </Mock>
  );
}

/** An image in a size frame: the ratio box with a photo, its pixel size and a fit check. */
export function MockSizeFrame({ ratio = [4, 5], size = "1080 × 1350", label = "Portrait post", photo = "photo-creator" }: { ratio?: [number, number]; size?: string; label?: string; photo?: string }) {
  return (
    <Mock label={`An example size check: a ${label.toLowerCase()} frame of ${size} pixels with a photo inside, marked as a good fit`}>
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>{label}</p><span className={`${m.pill} ${m.line}`}>{ratio[0]}:{ratio[1]}</span></div>
        <div className={m.frameBox}>
          <div className={m.frame} style={{ aspectRatio: `${ratio[0]} / ${ratio[1]}` }}>
            <Image src={`/landing/photos/${photo}.webp`} width={320} height={400} sizes="200px" alt="" />
            <span className={m.frameDim}>{size}</span>
          </div>
        </div>
        <span className={`${m.pill} ${m.mint} ${m.center}`}><Ok />Fits without cropping</span>
      </div>
    </Mock>
  );
}

/** A character counter under a caption: count, limit and a filling bar. */
export function MockCounter({ network = "instagram", count = 1240, limit = 2200, label = "Caption" }: { network?: string; count?: number; limit?: number; label?: string }) {
  const pct = Math.min(100, Math.round((count / limit) * 100));
  return (
    <Mock label={`An example character counter for a ${label.toLowerCase()}: ${count.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")} characters used`}>
      <div className={m.card}>
        <div className={m.rowTight}><span className={m.row}><Logo id={network} /><b>{label}</b></span><span className={`${m.pill} ${m.mint}`}><Ok />Under the limit</span></div>
        <div className={`${m.textarea} ${m.postText}`}><span>Spring drop lands Friday at 9 AM.</span><span>Three new colours, same soft cotton.</span></div>
        <div className={m.meter}><i style={{ width: `${pct}%` }} /></div>
        <div className={m.rowTight}><span className={m.sub}>{count.toLocaleString("en-US")} / {limit.toLocaleString("en-US")}</span><span className={m.sub}>{(limit - count).toLocaleString("en-US")} left</span></div>
      </div>
    </Mock>
  );
}

/** Engagement for one post: likes, comments and saves against reach (from WP4's LeadMocks). Example figures. */
export function MockEngagement() {
  const rows: [string, string][] = [["Likes", "212"], ["Comments", "38"], ["Saves", "54"], ["Reach", "2.4k"]];
  return (
    <Mock label="An example engagement card for one post: 212 likes, 38 comments and 54 saves against a reach of 2.4k, an engagement rate of 12.7%">
      <div className={m.card}>
        <div className={m.rowTight}><p className={m.title}>Engagement</p><span className={`${m.pill} ${m.sand}`}>Example</span></div>
        <div className={m.metrics}>{rows.map(([k, v]) => <span key={k}><b>{v}</b>{k}</span>)}</div>
        <div className={m.rowTight}><span className={m.sub}>Engagement rate</span><span className={`${m.pill} ${m.mint}`}>12.7%</span></div>
      </div>
    </Mock>
  );
}
