"use client";

import { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import SubmitButton from "@/components/ui/SubmitButton";
import { BtnLink } from "@/components/ui/kit";
import { ALL_DAYS, DAY_LABELS, DEFAULT_SCHEDULE_DAYS, DEFAULT_SCHEDULE_TIMES, TIMEZONES } from "@/lib/postingSchedule";
import { renameChannelAction, saveChannelSlotsAction, setCustomerAction, toggleChannelAction, type PrefsState } from "../actions";
import ConfirmAction from "../../settings/ConfirmAction";
import { deleteChannelAction } from "../../settings/actions";
import p from "../channelPrefs.module.css";
import s from "../../settings/settings.module.css";

export type ChannelPrefsProps = {
  /** Sidebar channel id: social_accounts uuid or "yt-" + youtube_channels uuid. */
  channelId: string;
  platform: string;
  leadsHref?: string;
  /** The network's own name (placeholder for the custom name). */
  originalName: string;
  displayName: string | null;
  disabled: boolean;
  connected: boolean;
  canEdit: boolean;
  customers: { id: string; name: string }[];
  customerId: string | null;
  /** Own time slots (null = follows the platform schedule); only social accounts with a schedulable platform. */
  slots: { timezone: string; days: number[]; times: string[] } | null;
  slotsSupported: boolean;
  platformSchedule: { timezone: string; days: number[]; times: string[] } | null;
};

function Status({ state }: { state: PrefsState }) {
  if (!state) return null;
  return state.error ? <p role="alert" className={p.error}>{state.error}</p> : <p role="status" className={p.notice}>{state.ok}</p>;
}

function summary(s: { days: number[]; times: string[] } | null): string {
  if (!s || s.days.length === 0 || s.times.length === 0) return "No platform schedule yet.";
  return `${s.days.map((d) => DAY_LABELS[d]).join(", ")} at ${s.times.join(", ")}`;
}

function SlotsForm({ props }: { props: ChannelPrefsProps }) {
  const [state, action] = useActionState(saveChannelSlotsAction, null);
  const base = props.slots ?? props.platformSchedule;
  const [timezone, setTimezone] = useState(base?.timezone || "UTC");
  const [days, setDays] = useState<Set<number>>(() => new Set(base?.days.length ? base.days : DEFAULT_SCHEDULE_DAYS));
  const [times, setTimes] = useState<string[]>(() => (base?.times.length ? [...base.times] : [...DEFAULT_SCHEDULE_TIMES]));
  const zones = (TIMEZONES as readonly string[]).includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];
  const toggle = (d: number) => setDays((cur) => { const n = new Set(cur); if (n.has(d)) n.delete(d); else n.add(d); return n; });
  return (
    <form action={action} className={p.slotForm}>
      <input type="hidden" name="channelId" value={props.channelId} />
      <input type="hidden" name="platform" value={props.platform} />
      <p className={p.rowHint}>
        {props.slots ? "This channel uses its own time slots." : `Follows the platform schedule: ${summary(props.platformSchedule)}`}
      </p>
      <label className={p.inline}>
        <span className={p.rowHint}>Time zone</span>
        <select name="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} className={p.select} disabled={!props.canEdit}>
          {zones.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
        </select>
      </label>
      <fieldset className={s.dayChips} disabled={!props.canEdit}>
        <legend className={p.rowHint}>Days</legend>
        {ALL_DAYS.map((d) => (
          <label key={d} className={s.dayChip}>
            <input type="checkbox" name="days" value={d} checked={days.has(d)} onChange={() => toggle(d)} />
            <span>{DAY_LABELS[d]}</span>
          </label>
        ))}
      </fieldset>
      <div className={s.timeChips}>
        {times.map((t, i) => (
          <span key={i} className={s.timeChip}>
            <input type="time" name="times" value={t} disabled={!props.canEdit} aria-label={`Time slot ${i + 1}`} onChange={(e) => setTimes((cur) => cur.map((v, j) => (j === i ? e.target.value : v)))} />
            {props.canEdit && (
              <button type="button" className={s.timeRemove} aria-label={`Remove ${t}`} onClick={() => setTimes((cur) => cur.filter((_, j) => j !== i))}>
                <X width={14} height={14} aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {props.canEdit && times.length < 12 && (
          <button type="button" className={s.addTime} onClick={() => setTimes((cur) => [...cur, "12:00"])}>
            <Plus width={14} height={14} aria-hidden="true" /> Add time
          </button>
        )}
      </div>
      {props.canEdit && (
        <div className={p.inline}>
          <SubmitButton label="Save time slots" size="sm" />
          {props.slots && (
            <button type="submit" name="clear" value="1" className={p.btnGhost}>Use the platform schedule</button>
          )}
        </div>
      )}
      <Status state={state} />
    </form>
  );
}

// Channel page → Preferences: custom name, customer, on / off, own posting time slots.
export default function ChannelPreferences(props: ChannelPrefsProps) {
  const [renameState, renameAction] = useActionState(renameChannelAction, null);
  const [customerState, customerAction] = useActionState(setCustomerAction, null);
  const [toggleState, toggleAction] = useActionState(toggleChannelAction, null);
  const [customer, setCustomer] = useState(props.customerId ?? "");
  // After a save the server sends the new customer: show it instead of "+ New customer…".
  const [savedCustomer, setSavedCustomer] = useState(props.customerId);
  if (savedCustomer !== props.customerId) {
    setSavedCustomer(props.customerId);
    setCustomer(props.customerId ?? "");
  }
  const isSocial = !props.channelId.startsWith("yt-");
  const ro = !props.canEdit;

  return (
    <section id="preferences" className={p.panel} aria-labelledby="channel-prefs-title">
      <div className={p.panelHead}>
        <div>
          <h2 id="channel-prefs-title" className={p.panelTitle}>Channel preferences</h2>
          <p className={p.panelSub}>{ro ? "Only workspace owners and admins can change these." : "Name, customer, time slots, and whether Poskoo posts here."}</p>
        </div>
      </div>
      <div className={p.rows}>
        <div className={p.row}>
          <p className={p.rowLabel}>Name<span className={p.rowHint}><br />Shown in the sidebar and composer.</span></p>
          <form action={renameAction} className={p.inline}>
            <input type="hidden" name="channelId" value={props.channelId} />
            <input name="name" defaultValue={props.displayName ?? ""} placeholder={props.originalName} maxLength={80} aria-label="Channel name" className={p.input} disabled={ro} />
            {!ro && <SubmitButton label="Save name" size="sm" variant="line" />}
            <Status state={renameState} />
          </form>
        </div>

        {isSocial && (
          <div className={p.row}>
            <p className={p.rowLabel}>Customer<span className={p.rowHint}><br />Group channels per client; filter the calendar by customer.</span></p>
            <form action={customerAction} className={p.inline}>
              <input type="hidden" name="channelId" value={props.channelId} />
              <select name="customer" value={customer} onChange={(e) => setCustomer(e.target.value)} className={p.select} aria-label="Customer" disabled={ro}>
                <option value="">No customer</option>
                {props.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="new">+ New customer…</option>
              </select>
              {customer === "new" && <input name="newCustomer" placeholder="Customer name" maxLength={80} required aria-label="New customer name" className={p.input} />}
              {!ro && <SubmitButton label="Save customer" size="sm" variant="line" />}
              <Status state={customerState} />
            </form>
          </div>
        )}

        {isSocial && props.slotsSupported && (
          <div className={p.row}>
            <p className={p.rowLabel}>Time slots<span className={p.rowHint}><br />“Add to queue” uses these for this channel.</span></p>
            <SlotsForm props={props} />
          </div>
        )}

        <div className={p.row}>
          <p className={p.rowLabel}>Status<span className={p.rowHint}><br />{props.disabled ? "Off: not offered in the composer and never posted to." : "On: Poskoo can post here."}</span></p>
          <div className={p.inline}>
            <form action={toggleAction} className={p.inline}>
              <input type="hidden" name="channelId" value={props.channelId} />
              <input type="hidden" name="disable" value={props.disabled ? "0" : "1"} />
              {!ro && (props.disabled ? <SubmitButton label="Turn channel on" size="sm" /> : <SubmitButton label="Turn channel off" size="sm" variant="line" />)}
              <Status state={toggleState} />
            </form>
            {props.leadsHref && <BtnLink href={props.leadsHref} variant="line" size="sm">Leads</BtnLink>}
            {!ro && isSocial && props.connected && (
              <ConfirmAction action={deleteChannelAction} accountId={props.channelId} label="Delete" pendingLabel="Deleting…" title={`Delete ${props.displayName ?? props.originalName}?`} text="This removes the channel from Poskoo along with its scheduled posts, history and contacts. It can't be undone. Posts already published stay on the network." />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
