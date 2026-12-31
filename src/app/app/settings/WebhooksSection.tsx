import { BtnA } from "@/components/ui/kit";
import SubmitButton from "@/components/ui/SubmitButton";
import ui from "@/components/ui/ui.module.css";
import { isDbConfigured } from "@/lib/db";
import { PLAN_LIMITS, type PlanName } from "@/lib/planLimits";
import { listRecentDeliveries, listWebhookEndpoints } from "@/lib/webhookDelivery";
import { WEBHOOK_EVENTS, WEBHOOK_EVENT_LABEL } from "@/lib/webhooks";
import styles from "../app-page.module.css";
import {
  createWebhookAction,
  deleteWebhookAction,
  rotateWebhookSecretAction,
  testWebhookAction,
  toggleWebhookAction,
  updateWebhookEventsAction,
} from "./actions";
import WebhookSecret from "./WebhookSecret";

const BANNERS: Record<string, { tone: "ok" | "warn"; text: string }> = {
  created: { tone: "ok", text: "Webhook added. Use “Send test” to check it, and copy the signing secret to verify requests." },
  saved: { tone: "ok", text: "Events saved." },
  enabled: { tone: "ok", text: "Webhook switched on." },
  disabled: { tone: "ok", text: "Webhook switched off. Nothing is sent to it until you switch it back on." },
  deleted: { tone: "ok", text: "Webhook deleted." },
  rotated: { tone: "ok", text: "New signing secret made. The old one stops working right away: update your receiver." },
  error: { tone: "warn", text: "We couldn't save that. Please try again." },
};

const code = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" } as const;

function statusPill(status: string, attempts: number) {
  if (status === "succeeded") return <span className={`${ui.pill} ${ui.pillMint}`}>Delivered</span>;
  if (status === "failed") return <span className={`${ui.pill} ${ui.pillPeach}`}>Failed</span>;
  return <span className={ui.pill}>{attempts === 0 ? "Queued" : "Retrying"}</span>;
}

export default async function WebhooksSection({ ownerId, plan, status, msg, httpStatus }: { ownerId: string; plan: PlanName; status: string | null; msg: string | null; httpStatus: string | null }) {
  const [endpoints, deliveries] = await Promise.all([listWebhookEndpoints(ownerId), listRecentDeliveries(ownerId)]);
  const limit = PLAN_LIMITS[plan].webhookEndpoints;
  const banner = status && Object.hasOwn(BANNERS, status) ? BANNERS[status] : null;
  const atLimit = endpoints.length >= limit;
  return (
    <section className={styles.section} aria-labelledby="webhooks-heading">
      <div className={styles.sectionHeader}>
        <h2 id="webhooks-heading" className={styles.sectionTitle}>Webhooks</h2>
        <BtnA href="/developers#webhooks" size="sm" variant="line">Webhook docs</BtnA>
      </div>
      <p className={ui.hint}>
        Poskoo sends a signed JSON POST to your URL when something happens: a post goes live or fails, an Auto-DM
        captures a contact, or a post waits for approval. Works with Zapier, Make and n8n &ldquo;catch hook&rdquo; URLs.
        {Number.isFinite(limit) ? `The ${plan} plan includes ${limit} endpoint${limit === 1 ? "" : "s"} (${endpoints.length} in use).` : `${endpoints.length} in use, no limit on your account.`}
      </p>
      {banner && <p role={banner.tone === "warn" ? "alert" : "status"} className={`${ui.notice} ${banner.tone === "warn" ? ui.noticeWarn : ""}`}>{banner.text}</p>}
      {status === "invalid" && msg && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>{msg}</p>}
      {status === "test_ok" && <p role="status" className={ui.notice}>Test event delivered{httpStatus ? ` (HTTP ${httpStatus})` : ""}.</p>}
      {status === "test_failed" && <p role="alert" className={`${ui.notice} ${ui.noticeWarn}`}>The test event wasn&apos;t delivered: {msg ?? "unknown error"}</p>}

      {!isDbConfigured() ? (
        <p className={ui.hint}>Webhooks are available once the database is set up on this server.</p>
      ) : atLimit ? (
        <p className={ui.hint}>You are using all {limit} webhook endpoint{limit === 1 ? "" : "s"} on the {plan} plan. Delete one to add another{plan === "Agency" ? "" : ", or upgrade in Plan & billing"}.</p>
      ) : (
        <form action={createWebhookAction} style={{ display: "grid", gap: 10 }}>
          <input name="webhook_url" type="url" required maxLength={2000} className={ui.input} placeholder="https://hooks.zapier.com/hooks/catch/…" aria-label="Webhook endpoint URL" style={{ maxWidth: 520 }} />
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
            <legend className={ui.hint} style={{ marginBottom: 6 }}>Events to send</legend>
            {WEBHOOK_EVENTS.map((e) => (
              <label key={e} className={ui.checkRow} style={{ margin: 0 }} title={WEBHOOK_EVENT_LABEL[e]}>
                <input type="checkbox" name="events" value={e} defaultChecked /> <code style={code}>{e}</code>
              </label>
            ))}
          </fieldset>
          <div><SubmitButton label="Add webhook" pendingLabel="Checking…" size="sm" /></div>
        </form>
      )}

      {endpoints.length > 0 && (
        <ul className={styles.accountList}>
          {endpoints.map((ep) => {
            const recent = deliveries.filter((d) => d.endpoint_id === ep.id);
            return (
              <li key={ep.id} className={styles.accountCard}>
                <div className={styles.accountIdentity}>
                  <code style={{ ...code, overflowWrap: "anywhere" }} className={styles.username}>{ep.url}</code>
                  <span className={ep.enabled ? `${ui.pill} ${ui.pillMint}` : `${ui.pill} ${ui.pillPeach}`}>{ep.enabled ? "On" : "Off"}</span>
                </div>
                <div className={styles.accountActions}>
                  <form action={testWebhookAction}>
                    <input type="hidden" name="endpoint_id" value={ep.id} />
                    <SubmitButton label="Send test" pendingLabel="Sending…" variant="line" size="sm" />
                  </form>
                  <form action={toggleWebhookAction}>
                    <input type="hidden" name="endpoint_id" value={ep.id} />
                    <input type="hidden" name="enable" value={ep.enabled ? "0" : "1"} />
                    <SubmitButton label={ep.enabled ? "Switch off" : "Switch on"} pendingLabel="Saving…" variant="ghost" size="sm" />
                  </form>
                  <form action={deleteWebhookAction}>
                    <input type="hidden" name="endpoint_id" value={ep.id} />
                    <SubmitButton label="Delete" pendingLabel="Deleting…" variant="ghost" size="sm" />
                  </form>
                </div>
                {ep.disabled_reason && <p role="status" className={`${ui.notice} ${ui.noticeWarn} ${styles.accountNote}`}>{ep.disabled_reason}</p>}
                <div className={styles.accountNote} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <WebhookSecret endpointId={ep.id} />
                  <form action={rotateWebhookSecretAction}>
                    <input type="hidden" name="endpoint_id" value={ep.id} />
                    <SubmitButton label="Rotate" pendingLabel="Rotating…" variant="ghost" size="sm" />
                  </form>
                </div>
                <form action={updateWebhookEventsAction} className={styles.accountNote} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 18px" }}>
                  <input type="hidden" name="endpoint_id" value={ep.id} />
                  {WEBHOOK_EVENTS.map((e) => (
                    <label key={e} className={ui.checkRow} style={{ margin: 0 }} title={WEBHOOK_EVENT_LABEL[e]}>
                      <input type="checkbox" name="events" value={e} defaultChecked={ep.events.includes(e)} /> <code style={code}>{e}</code>
                    </label>
                  ))}
                  <SubmitButton label="Save events" pendingLabel="Saving…" variant="line" size="sm" />
                </form>
                <details className={styles.accountNote}>
                  <summary className={ui.hint} style={{ cursor: "pointer" }}>Recent deliveries ({recent.length})</summary>
                  {recent.length === 0 ? (
                    <p className={ui.hint}>Nothing sent yet. Use &ldquo;Send test&rdquo; to try it.</p>
                  ) : (
                    <div className={ui.tableWrap} style={{ marginTop: 8 }}>
                      <table className={ui.table}>
                        <thead>
                          <tr>
                            <th className={ui.th}>Event</th>
                            <th className={ui.th}>Time</th>
                            <th className={ui.th}>Result</th>
                            <th className={ui.th}>HTTP</th>
                            <th className={ui.th}>Attempts</th>
                            <th className={ui.th}>Error</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recent.map((d) => (
                            <tr key={d.id} className={ui.tr}>
                              <td className={ui.td}><code style={code}>{d.type}</code></td>
                              <td className={ui.td}>{new Date(d.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</td>
                              <td className={ui.td}>{statusPill(d.status, d.attempts)}</td>
                              <td className={ui.td}>{d.last_status_code ?? "—"}</td>
                              <td className={ui.td}>{d.attempts}</td>
                              <td className={ui.td} style={{ overflowWrap: "anywhere" }}>{d.last_error ?? ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
