"use server";

// Share-preview link of one post (migration 059, src/lib/postShare.ts): any workspace member may
// create / copy it; turning it off needs an owner, an admin or the post's creator.
import { disableShareLink, ensureShareLink, getShareState, type ShareState } from "@/lib/postShare";
import { requireWorkspace } from "@/lib/workspace";

export async function loadShareState(postId: string): Promise<ShareState> {
  const ctx = await requireWorkspace();
  return getShareState(ctx.ownerId, postId, { userId: ctx.user.id, role: ctx.role });
}

export async function createShareLink(postId: string): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const ctx = await requireWorkspace();
  const res = await ensureShareLink(ctx.ownerId, postId, ctx.user.id);
  return res.ok ? { ok: true, path: res.path } : res;
}

export async function turnOffShareLink(postId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireWorkspace();
  return disableShareLink(ctx.ownerId, postId, { userId: ctx.user.id, role: ctx.role });
}
