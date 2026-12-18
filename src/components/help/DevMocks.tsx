import { Check, KeyRound } from "lucide-react";
import h from "./help.module.css";

// Product mock for /developers (local until a shared MockTerminal exists in HomeMocks): a terminal that adds the
// Poskoo MCP server, and an API-key row from Settings. Sample content only; one image for assistive tech.
export function MockTerminal({ url }: { url: string }) {
  return (
    <div className={h.term} role="img" aria-label="A terminal adding the Poskoo MCP server with an API key, and the reply: connected, 11 tools">
      <div aria-hidden="true">
        <div className={h.termBar}><span className={h.codeDots}><i /><i /><i /></span><span>terminal</span></div>
        <div className={h.termBody}>
          <p><b>$</b> claude mcp add --transport http poskoo {url}</p>
          <p className={h.termDim}>--header &quot;Authorization: Bearer poskoo_••••3f9a&quot;</p>
          <p className={h.termOk}><Check width={13} height={13} strokeWidth={2.6} /> poskoo connected · 11 tools</p>
          <p><b>&gt;</b> draft a post for Instagram tomorrow at 9am</p>
          <p className={h.termOk}><Check width={13} height={13} strokeWidth={2.6} /> create_post · draft saved</p>
        </div>
        <div className={h.termKey}>
          <span className={h.termKeyIcon}><KeyRound width={14} height={14} /></span>
          <span className={h.termKeyName}>Claude<small>poskoo_••••3f9a</small></span>
          <span className={h.termKeyPill}>Draft-only</span>
        </div>
      </div>
    </div>
  );
}
