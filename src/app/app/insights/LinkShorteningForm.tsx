"use client";

import { useActionState } from "react";
import { Btn } from "@/components/ui/kit";
import ui from "@/components/ui/ui.module.css";
import styles from "../app-page.module.css";
import { saveLinkShortening, type LinkShorteningState } from "./linkShorteningActions";

export default function LinkShorteningForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState<LinkShorteningState, FormData>(saveLinkShortening, null);
  return (
    <form action={action} className={styles.voiceForm}>
      <label htmlFor="shorten-links" className={ui.checkRow}>
        <input id="shorten-links" type="checkbox" name="shorten_links" value="on" defaultChecked={enabled} />
        Shorten links in captions and count their clicks
      </label>
      <div>
        <Btn type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save"}</Btn>
      </div>
      {state && (
        <p role={state.ok ? "status" : "alert"} className={state.ok ? ui.notice : `${ui.notice} ${ui.noticeWarn}`}>{state.message}</p>
      )}
    </form>
  );
}
