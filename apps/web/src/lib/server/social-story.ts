import { db, schema } from "@ngomten/database";
import { and, eq } from "drizzle-orm";
import { jsonObject, META_COPY } from "@ngomten/publishing";
import { readStorySettings, storyVideoFits } from "@ngomten/shared/src/story-settings";
import { connectionOf } from "./social-accounts";
import { PostInputError } from "./social-posts";

/** Ubah Story came too late: the post is due within a minute, being processed, or already out. */
export class StoryLockedError extends Error {
  constructor() { super("Post ini sudah diproses; Story tidak bisa diubah lagi."); }
}

const LOCK_MS = 60_000;

/**
 * Ubah Story (Publikasi): a scheduled Instagram or Facebook feed post's Story settings, changed while its
 * target still waits and the post is more than a minute away. Turning Story off keeps the
 * choices (so turning it on again brings them back); turning it on follows createPost's rules.
 */
export async function updateTargetStory(
  input: { postId: string; targetId: string; workspaceId: string; shareToStory: boolean; story?: unknown },
  now = new Date(),
): Promise<{ options: Record<string, unknown> }> {
  const [target] = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.id, input.targetId), eq(schema.publications.postId, input.postId), eq(schema.publications.workspaceId, input.workspaceId))).limit(1);
  const options = jsonObject(target?.options) as Record<string, unknown>;
  if (!target || target.workspaceId !== input.workspaceId || (target.platform !== "instagram" && target.platform !== "facebook") || target.status !== "queued" || options.kind === "story" || options.storyOf) {
    throw new StoryLockedError();
  }
  const [post] = await db.select().from(schema.socialPosts)
    .where(and(eq(schema.socialPosts.id, input.postId), eq(schema.socialPosts.workspaceId, input.workspaceId))).limit(1);
  // A post sent now has no schedule; a target requeued by Coba lagi runs at its own (earlier) time.
  if (!post?.scheduledAt) throw new StoryLockedError();
  const due = Math.min(new Date(post.scheduledAt).getTime(), target.scheduledAt ? new Date(target.scheduledAt).getTime() : Infinity);
  if (due - now.getTime() <= LOCK_MS) throw new StoryLockedError();

  const [account] = target.socialAccountId
    ? await db.select().from(schema.socialAccounts).where(and(eq(schema.socialAccounts.id, target.socialAccountId), eq(schema.socialAccounts.workspaceId, input.workspaceId))).limit(1)
    : [];
  const metadata = jsonObject(account?.metadata) as Record<string, unknown>;
  const viaMeta = connectionOf(account?.metadata) === "meta_token";
  if (input.shareToStory && viaMeta && metadata.storyUnsupported === true) throw new PostInputError(META_COPY.storyBusiness);

  const next: Record<string, unknown> = { ...options };
  delete next.shareToStory;
  if (input.story !== undefined) {
    const file = (jsonObject(post?.media).files || [])[0];
    next.story = readStorySettings(input.story, { connection: viaMeta ? "meta_token" : "session", videoFits: storyVideoFits(String(options.kind || ""), file) });
  }
  if (input.shareToStory) next.shareToStory = true;
  const result: any = await db.update(schema.publications).set({ options: next, updatedAt: new Date() })
    .where(and(eq(schema.publications.id, target.id), eq(schema.publications.status, "queued")));
  // Nothing changed: the worker took the target between the check above and this save.
  if (!Number(result?.[0]?.affectedRows ?? result?.affectedRows ?? 0)) throw new StoryLockedError();
  return { options: next };
}
