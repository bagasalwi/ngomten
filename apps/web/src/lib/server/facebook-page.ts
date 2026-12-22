import { db, schema } from "@ngomten/database";
import { and, eq, inArray } from "drizzle-orm";
import { accountRow, disconnectAccount } from "./social-accounts";
import { heldTargets } from "./social-posts";

/**
 * The workspace moved to another Instagram account, so its old Page is let go: the token is
 * deleted, and posts still waiting for that Page (queued, or held for its token) are cancelled so
 * they never end up on another Page.
 */
export async function dropFacebookPage(accountId: string, workspaceId: string): Promise<void> {
  const held = await heldTargets(accountId, workspaceId);
  await disconnectAccount(accountId);
  const change = { status: "cancelled", error: "Halaman Facebook diputus karena akun Instagram-nya diganti.", updatedAt: new Date() };
  await db.update(schema.publications).set(change).where(and(eq(schema.publications.socialAccountId, accountId), eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "queued")));
  if (held.length) await db.update(schema.publications).set(change).where(inArray(schema.publications.id, held.map((target) => target.id)));
}

/**
 * After an Instagram login by session: the Page belongs to the account it was connected with, so
 * another username lets it go. Returns whether it did. (Ids can't be compared: Meta's API and the
 * session name the same account by different ones.)
 */
export async function dropPageOfOtherAccount(workspaceId: string, previous: string | null | undefined, username: string): Promise<boolean> {
  if (!previous || previous.toLowerCase() === username.toLowerCase()) return false;
  const page = await accountRow(workspaceId, "facebook");
  if (!page || page.status === "disconnected") return false;
  await dropFacebookPage(page.id, workspaceId);
  return true;
}
