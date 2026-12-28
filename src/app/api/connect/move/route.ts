import { NextResponse } from "next/server";

import { allowMove } from "@/lib/accountMove";
import { BRAND } from "@/lib/brand";
import { PLATFORM_IDS } from "@/lib/platforms";
import { connectHref } from "@/lib/networks/registry";
import { requireWorkspaceUser } from "@/lib/workspace";

// "Connect it here" on the "already connected to another Poskoo account" message: remembers the choice
// for ten minutes and starts the normal sign-in again. The account only moves after that sign-in.
export async function GET(request: Request) {
  const user = await requireWorkspaceUser("admin");
  const params = new URL(request.url).searchParams;
  const net = params.get("net") ?? "";
  if (!(PLATFORM_IDS as readonly string[]).includes(net)) return NextResponse.redirect(new URL("/app/publish#connect", BRAND.url));
  await allowMove(user.id, net);
  const via = params.get("via") === "facebook" ? "facebook" : "instagram";
  return NextResponse.redirect(new URL(net === "instagram" ? `/api/instagram/connect?via=${via}` : connectHref(net), BRAND.url));
}
