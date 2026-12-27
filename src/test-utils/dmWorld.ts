// Test-only in-memory model of the DM tables (contacts, dm_rules, dm_queue, social_accounts)
// answering the SQL used by comments.ts, messages.ts and sender.ts. Never imported by app code.
import type { FakeHandler } from "./fakePool.ts";

export type WRule = {
  id: string;
  user_id: string;
  social_account_id: string | null;
  status: "active" | "paused";
  keywords: string[];
  match_type: "contains" | "exact";
  dm_text: string;
  link_url: string | null;
  email_gate: boolean;
  follow_gate: boolean;
  triggers: string[];
  media_ids?: string[];
  created_at: number;
};

export type WContact = {
  id: string;
  user_id: string;
  social_account_id: string | null;
  external_id: string;
  username: string | null;
  email: string | null;
  phone: string | null;
  source_rule_id: string | null;
};

export type WQueue = {
  id: string;
  user_id: string;
  social_account_id: string;
  rule_id: string | null;
  contact_id: string | null;
  comment_id: string | null;
  recipient_external_id: string;
  message: string;
  status: string;
  kind: string;
  attempts: number;
  last_error: string | null;
  created_at: number;
  sent_at: number | null;
  next_attempt_at: number;
};

export type WAccount = { id: string; user_id: string; external_id: string; status: string; access_token_enc: string | null; dm_cooldown_until: Date | null; auth_type?: string };

export function rule(overrides: Partial<WRule> & Pick<WRule, "id">): WRule {
  return {
    user_id: "owner",
    social_account_id: null,
    status: "active",
    keywords: ["link"],
    match_type: "contains",
    dm_text: "Hi {{username}}",
    link_url: "https://example.com/" + overrides.id,
    email_gate: false,
    follow_gate: false,
    triggers: ["comment"],
    media_ids: [],
    created_at: 1,
    ...overrides,
  };
}

/** A lead magnet delivered by the rules in `rule_ids` (migration 034). */
export type WMagnet = { id: string; user_id: string; title: string; rule_ids: string[] };
export type WDelivery = { lead_magnet_id: string; rule_id: string; contact_id: string };

/** A STOP opt-out (migration 062): no automated DMs from this account to this person. */
export type WOptOut = { social_account_id: string; recipient_external_id: string; keyword: string | null };

export function createDmWorld(init: { accounts: WAccount[]; rules?: WRule[]; contacts?: WContact[]; queue?: WQueue[]; missingMediaColumn?: boolean; magnets?: WMagnet[]; optOuts?: WOptOut[] }) {
  const accounts = init.accounts;
  const optOuts = init.optOuts ?? [];
  const optedOut = (accountId: unknown, recipient: unknown) =>
    optOuts.findIndex((o) => o.social_account_id === accountId && o.recipient_external_id === recipient);
  const magnets = init.magnets ?? [];
  const deliveries: WDelivery[] = [];
  const contactTags = new Map<string, string[]>();
  const rules = init.rules ?? [];
  const contacts = init.contacts ?? [];
  const queue = init.queue ?? [];
  let seq = 0;
  /** Set to make the gated-link duplicate check wait until N callers have read it (concurrency tests). */
  const barrier = { waiting: 0, size: 0, release: [] as (() => void)[] };

  const ruleOk = (r: WRule | undefined, q: WQueue) =>
    !!r && r.user_id === q.user_id && r.status === "active" &&
    (r.social_account_id === null || r.social_account_id === q.social_account_id);
  // Mirrors linkAnswers in messages.ts: a waiting link, or one that (maybe) went out after the prompt.
  const unlocked = (contactId: string | null, ruleId: string | null, promptAt: number) =>
    queue.some((g) => g.contact_id === contactId && g.rule_id === ruleId && ["gated_link", "follow_check"].includes(g.kind) &&
      (g.status === "pending" || (g.created_at >= promptAt && (g.status === "sent" ||
        (g.kind === "gated_link" && ((g.status === "skipped" && g.attempts > 0) || (g.status === "failed" && g.attempts > 1)))))));

  const handlers: FakeHandler[] = [
    // STOP / START (dmOptOut.ts)
    {
      match: /^select 1 as opted_out from socialapp\.dm_opt_outs/,
      reply: (p) => (optedOut(p[0], p[1]) >= 0 ? [{ opted_out: 1 }] : []),
    },
    {
      match: /^insert into socialapp\.dm_opt_outs/,
      reply: (p) => {
        if (optedOut(p[0], p[1]) >= 0) return [];
        optOuts.push({ social_account_id: String(p[0]), recipient_external_id: String(p[1]), keyword: (p[2] as string | null) ?? null });
        return [{ social_account_id: p[0] }];
      },
    },
    {
      match: /^delete from socialapp\.dm_opt_outs/,
      reply: (p) => {
        const i = optedOut(p[0], p[1]);
        if (i < 0) return [];
        optOuts.splice(i, 1);
        return [{ social_account_id: p[0] }];
      },
    },
    {
      match: /^update socialapp\.dm_queue set status='skipped', last_error=\$3 where social_account_id=\$1 and recipient_external_id=\$2/,
      reply: (p) => {
        for (const q of queue) {
          if (q.social_account_id === p[0] && q.recipient_external_id === p[1] && q.status === "pending" &&
              q.kind !== "manual_reply" && q.kind !== "opt_out_confirm") {
            q.status = "skipped";
            q.last_error = String(p[2]);
          }
        }
        return [];
      },
    },
    {
      match: /^insert into socialapp\.contacts \(user_id, social_account_id, platform, external_id\) values/,
      reply: (p) => {
        let c = contacts.find((x) => x.user_id === p[0] && x.external_id === p[2]);
        if (!c) {
          c = { id: `contact-${++seq}`, user_id: String(p[0]), social_account_id: String(p[1]), external_id: String(p[2]), username: null, email: null, phone: null, source_rule_id: null };
          contacts.push(c);
        }
        return [{ id: c.id }];
      },
    },
    {
      match: /^insert into socialapp\.dm_queue .* 'opt_out_confirm', now\(\)\)/,
      reply: (p) => {
        const row: WQueue = {
          id: `q-${++seq}`, user_id: String(p[0]), social_account_id: String(p[1]), rule_id: null, contact_id: (p[2] as string | null) ?? null,
          comment_id: null, recipient_external_id: String(p[3]), message: String(p[4]), status: "pending", kind: "opt_out_confirm",
          attempts: 0, last_error: null, created_at: Date.now(), sent_at: null, next_attempt_at: Date.now(),
        };
        queue.push(row);
        return [];
      },
    },
    {
      match: /^select id, user_id from socialapp\.social_accounts where platform='instagram' and external_id=\$1/,
      reply: (p) => accounts.filter((a) => a.external_id === p[0] && a.status === "active").map((a) => ({ id: a.id, user_id: a.user_id })),
    },
    {
      match: /^select access_token_enc, auth_type from socialapp\.social_accounts where id=\$1/,
      reply: (p) => accounts.filter((a) => a.id === p[0]).map((a) => ({ access_token_enc: a.access_token_enc, auth_type: a.auth_type ?? "instagram_login" })),
    },
    {
      match: /^select id, email, phone from socialapp\.contacts/,
      reply: (p) => contacts.filter((c) => c.user_id === p[0] && c.external_id === p[1]).map((c) => ({ id: c.id, email: c.email, phone: c.phone })),
    },
    {
      match: /from socialapp\.dm_queue q join socialapp\.dm_rules r/,
      reply: (p) => {
        const hits = queue
          .filter((q) => q.contact_id === p[0] && q.social_account_id === p[1] && q.recipient_external_id === p[2] &&
            ["comment_reply", "story_reply", "dm_keyword"].includes(q.kind) && q.status === "sent")
          .filter((q) => {
            const r = rules.find((x) => x.id === q.rule_id);
            return ruleOk(r, q) && (r!.email_gate || r!.follow_gate) && !!r!.link_url && !unlocked(q.contact_id, q.rule_id, q.created_at) && !q.message.includes("/l/code");
          })
          .sort((a, b) => (b.sent_at ?? 0) - (a.sent_at ?? 0) || b.created_at - a.created_at);
        return hits.slice(0, 1).map((q) => {
          const r = rules.find((x) => x.id === q.rule_id)!;
          return { prompt_id: q.id, rule_id: r.id, link_url: r.link_url, email_gate: r.email_gate, follow_gate: r.follow_gate };
        });
      },
    },
    {
      match: /^insert into socialapp\.contacts \(user_id, social_account_id, platform, external_id, email, phone\)/,
      reply: (p) => {
        let c = contacts.find((x) => x.user_id === p[0] && x.external_id === p[1]);
        if (!c) {
          c = { id: `contact-${++seq}`, user_id: String(p[0]), social_account_id: String(p[4]), external_id: String(p[1]), username: null, email: null, phone: null, source_rule_id: null };
          contacts.push(c);
        }
        c.email = (p[2] as string | null) ?? c.email;
        c.phone = (p[3] as string | null) ?? c.phone;
        return [{ id: c.id }];
      },
    },
    {
      match: /^insert into socialapp\.contacts\(user_id, social_account_id, platform, external_id, username, source_rule_id(?:, email, phone)?\)/,
      reply: (p) => {
        let c = contacts.find((x) => x.user_id === p[0] && x.external_id === p[2]);
        if (!c) {
          c = { id: `contact-${++seq}`, user_id: String(p[0]), social_account_id: String(p[1]), external_id: String(p[2]), username: (p[3] as string | null), email: null, phone: null, source_rule_id: String(p[4]) };
          contacts.push(c);
        }
        c.email = (p[5] as string | null | undefined) ?? c.email;
        c.phone = (p[6] as string | null | undefined) ?? c.phone;
        return [{ id: c.id, email: c.email }];
      },
    },
    {
      match: /^select id, keywords, match_type, status, dm_text, link_url, email_gate, follow_gate(?:, media_ids)? from socialapp\.dm_rules/,
      reply: (p, sql) => {
        if (init.missingMediaColumn && sql.includes(", media_ids from socialapp.dm_rules")) {
          throw Object.assign(new Error('column "media_ids" does not exist'), { code: "42703" });
        }
        return rules
          .filter((r) => r.user_id === p[0] && r.status === "active" && (r.social_account_id === null || r.social_account_id === p[1]))
          .filter((r) => r.triggers.includes(sql.includes("'story_reply' = any(triggers)") ? "story_reply" : sql.includes("'dm' = any(triggers)") ? "dm" : "comment"))
          .filter((r) => p[2] === undefined || r.id === p[2])
          .sort((a, b) => a.created_at - b.created_at)
          .map((r) => sql.includes(", media_ids from socialapp.dm_rules") ? r : { ...r, media_ids: undefined });
      },
    },
    {
      // recordLeadMagnetDelivery (leadMagnets.ts): delivery once per lead + magnet, tag the contact.
      match: /^with m as \( select lm\.id, lm\.title from socialapp\.dm_rules r join socialapp\.lead_magnets lm/,
      reply: (p) => {
        const m = magnets.find((x) => x.user_id === p[0] && x.rule_ids.includes(String(p[1])));
        if (!m) return [{ delivered: 0 }];
        const tags = contactTags.get(String(p[2])) ?? [];
        if (!tags.includes(`lead-magnet:${m.title}`)) contactTags.set(String(p[2]), [...tags, `lead-magnet:${m.title}`]);
        if (deliveries.some((d) => d.lead_magnet_id === m.id && d.contact_id === p[2])) return [{ delivered: 0 }];
        deliveries.push({ lead_magnet_id: m.id, rule_id: String(p[1]), contact_id: String(p[2]) });
        return [{ delivered: 1 }];
      },
    },
    { match: /^insert into socialapp\.short_links/, reply: (p) => [{ code: `code${String(p[2]).replace(/\W/g, "")}` }] },
    { match: /pg_advisory_xact_lock/, reply: () => [] },
    {
      match: /^select 1 as recent from socialapp\.dm_queue where \(kind=\$3/,
      reply: (p) => queue.filter((q) => (q.kind === p[2] || (p[3] === true && q.kind === "gated_link")) && q.contact_id === p[0] && q.rule_id === p[1] && q.created_at > Date.now() - 86_400_000).map(() => ({ recent: 1 })),
    },
    {
      match: /^select 1 as ok from socialapp\.dm_queue g where g\.contact_id=\$1 and g\.rule_id=\$2/,
      reply: async (p) => {
        const result = unlocked(String(p[0]), String(p[1]), queue.find((q) => q.id === p[2])?.created_at ?? 0) ? [{ ok: 1 }] : [];
        if (barrier.size > 0) {
          barrier.waiting += 1;
          if (barrier.waiting >= barrier.size) barrier.release.splice(0).forEach((r) => r());
          else await new Promise<void>((r) => barrier.release.push(r));
        }
        return result;
      },
    },
    {
      match: /^update socialapp\.dm_queue set kind='gated_link_previous' where contact_id=\$1 and rule_id=\$2/,
      reply: (p) => {
        for (const q of queue) if (q.contact_id === p[0] && q.rule_id === p[1] && q.kind === "gated_link") q.kind = "gated_link_previous";
        return [];
      },
    },
    {
      match: /^select count\(\*\)::int as n from socialapp\.dm_queue where contact_id=\$1 and rule_id=\$2 and kind='follow_nudge'/,
      reply: (p) => [{ n: queue.filter((q) => q.contact_id === p[0] && q.rule_id === p[1] && q.kind === "follow_nudge").length }],
    },
    {
      // gated / follow-check / nudge / story-reply enqueue (messages.ts)
      match: /^insert into socialapp\.dm_queue \(user_id, social_account_id, rule_id, contact_id, comment_id, recipient_external_id, message, kind, next_attempt_at\)/,
      reply: (p, sql) => {
        const kind = String(p[6]);
        if (kind === "gated_link" && /on conflict do nothing/.test(sql) &&
            queue.some((q) => q.contact_id === p[3] && q.rule_id === p[2] && q.kind === "gated_link")) return [];
        const row: WQueue = {
          id: `q-${++seq}`, user_id: String(p[0]), social_account_id: String(p[1]), rule_id: String(p[2]), contact_id: String(p[3]),
          comment_id: null, recipient_external_id: String(p[4]), message: String(p[5]), status: "pending", kind,
          attempts: 0, last_error: null, created_at: Date.now(), sent_at: null, next_attempt_at: Date.now() + Number(p[7] ?? 0),
        };
        queue.push(row);
        return [{ id: row.id }];
      },
    },
    {
      // comment reply enqueue (comments.ts)
      match: /^insert into socialapp\.dm_queue \(user_id, social_account_id, rule_id, contact_id, comment_id, recipient_external_id, message, created_at, kind\)/,
      reply: (p) => {
        if (queue.some((q) => q.comment_id === p[4])) return [];
        const created = p[7] ? new Date(String(p[7])).getTime() : Date.now();
        const row: WQueue = {
          id: `q-${++seq}`, user_id: String(p[0]), social_account_id: String(p[1]), rule_id: String(p[2]), contact_id: String(p[3]),
          comment_id: String(p[4]), recipient_external_id: String(p[5]), message: String(p[6]), status: "pending", kind: String(p[8] ?? "comment_reply"),
          attempts: 0, last_error: null, created_at: created, sent_at: null, next_attempt_at: Date.now(),
        };
        queue.push(row);
        return [{ id: row.id }];
      },
    },
  ];

  return { accounts, rules, contacts, queue, handlers, barrier, magnets, deliveries, contactTags, optOuts };
}

/** A gate prompt that was delivered to `recipient` for `ruleId`. */
export function sentPrompt(id: string, contactId: string, ruleId: string, sentAt: number, extra: Partial<WQueue> = {}): WQueue {
  return {
    id, user_id: "owner", social_account_id: "account-1", rule_id: ruleId, contact_id: contactId, comment_id: `c-${id}`,
    recipient_external_id: "lead", message: "prompt", status: "sent", kind: "comment_reply", attempts: 1, last_error: null,
    created_at: sentAt, sent_at: sentAt, next_attempt_at: 0, ...extra,
  };
}
