import Link from "next/link";

import ui from "@/components/ui/ui.module.css";
import { webhookNotices } from "@/lib/metaAccounts";

/** Says why Auto-DM and the inbox can't work for a connected Instagram account (nothing when all is well). */
export default async function AutoDmNotice({ userId }: { userId: string }) {
  const notices = await webhookNotices(userId).catch(() => []);
  return notices.map((n) => (
    <p key={n.id} role="alert" className={`${ui.notice} ${ui.noticeWarn} mb-4`}>
      {n.username ? <b>@{n.username}: </b> : null}
      {n.text} <Link href="/app/settings" className={ui.link}>Open Settings</Link>
    </p>
  ));
}
