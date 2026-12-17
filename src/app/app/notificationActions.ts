"use server";

import { isDbConfigured } from "@/lib/db";
import { listNotifications, markNotificationsSeen, type NotificationView } from "@/lib/notifications";
import { requireWorkspace } from "@/lib/workspace";

/** Opening the bell: the latest notifications of the current workspace, then everything is marked read. */
export async function openNotificationsAction(): Promise<NotificationView[]> {
  if (!isDbConfigured()) return [];
  const ctx = await requireWorkspace();
  const list = await listNotifications(ctx.ownerId, ctx.user.id);
  await markNotificationsSeen(ctx.ownerId, ctx.user.id);
  return list;
}
