// Extra product mock-ups for the feature, audience and AI-assistant pages (WP4), built only from the homepage
// mock classes so they look like the rest of HomeMocks. Sample content only. Requested for HomeMocks.tsx.
import type { ReactNode } from "react";
import { Bot, Check, Clock, KeyRound, Sparkles, User } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import m from "@/components/home/homeMocks.module.css";

function Mock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={m.mock} role="img" aria-label={label}>
      <div className={m.inner} aria-hidden="true">{children}</div>
    </div>
  );
}

const Logo = ({ id }: { id: string }) => <span className={m.logo}><BrandLogo id={id} size={14} /></span>;
const Ok = () => <Check width={11} height={11} strokeWidth={2.4} />;

/** The shared inbox: comments and messages from three networks in one list, one conversation open. */
export function MockInbox() {
  const rows: [string, string, string, boolean][] = [
    ["instagram", "Comment", "In stock in blue?", true],
    ["facebook", "Message", "Open on Sunday?", true],
    ["threads", "Reply", "Link please!", false],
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

/** The API key card: a masked key, copied into the assistant's config, connection confirmed. */
export function MockApiKey() {
  return (
    <Mock label="An example API key card: a masked Poskoo API key with a copy button and a Connected status">
      <div className={`${m.card} ${m.dark}`}>
        <div className={m.rowTight}><span className={m.row}><span className={m.avatar}><KeyRound width={12} height={12} /></span><b>API key</b></span><span className={`${m.pill} ${m.mint}`}><Ok />Connected</span></div>
        <div className={m.field}>psk_live_••••••••••••3f9a</div>
        <div className={m.rowTight}><span className={m.sub}>Created today</span><span className={`${m.pill} ${m.red}`}>Copy</span></div>
      </div>
    </Mock>
  );
}

/** A post written by the assistant waiting in the queue for review before it goes out. */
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
