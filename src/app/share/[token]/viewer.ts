// Who is looking at a shared post: a signed-in member of the post's workspace, or an outside reviewer.
// Not a "use server" file on purpose: this must never be callable from the browser.
import { getCurrentUser } from "@/lib/auth";
import { cleanDisplayName } from "@/lib/shareAnchors";
import { membershipFor } from "@/lib/workspace";

/** The signed-in person when they belong to the post's workspace (owner, member or agency), else null. */
export async function workspaceMember(ownerId: string): Promise<{ userId: string; name: string } | null> {
  try {
    const user = await getCurrentUser();
    if (!user) return null;
    if (!(await membershipFor(user.id, ownerId))) return null;
    // Never the e-mail address: the name is shown to outside reviewers.
    return { userId: user.id, name: cleanDisplayName(user.name) ?? "Team member" };
  } catch {
    return null;
  }
}
