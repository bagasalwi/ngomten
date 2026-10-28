import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { JobType } from "@mokusocial/shared";
import {
  accountNeedsLoginEvent, contentProcessedEvent, notifyPush, publicationEvent, pushEnabled, renderEvent,
  type ContentRef, type PushEvent,
} from "@mokusocial/content-engine/src/push";

/**
 * Push notifications for the worker's jobs: "Konten siap" after CONTENT_PROCESS (Bedah hands over
 * to it), "Render selesai/gagal" after a server render, and the publishing outcomes of social.ts.
 * Everything here is fire and forget: a job never waits for it and never fails because of it.
 */

const READY_STATUSES = new Set(["editing", "caption_ready", "caption_failed", "ready_for_render"]);

export interface JobPushDeps {
  content(id: string): Promise<(ContentRef & { contentStatus?: string | null }) | null>;
  output(id: string): Promise<{ id: string; name?: string | null; type?: string | null; status?: string | null; contentId: string } | null>;
}

export const databaseJobPushDeps: JobPushDeps = {
  async content(id) {
    const [row] = await db.select({ id: schema.contents.id, title: schema.contents.title, workspaceId: schema.contents.workspaceId, createdBy: schema.contents.createdBy, contentStatus: schema.contents.contentStatus })
      .from(schema.contents).where(eq(schema.contents.id, id)).limit(1);
    return row ?? null;
  },
  async output(id) {
    const [row] = await db.select({ id: schema.contentOutputs.id, name: schema.contentOutputs.name, type: schema.contentOutputs.type, status: schema.contentOutputs.status, contentId: schema.contentOutputs.contentId })
      .from(schema.contentOutputs).where(eq(schema.contentOutputs.id, id)).limit(1);
    return row ?? null;
  },
};

/**
 * The notification a finished job stands for. `ok: false` only when the job gave up (no retry
 * left), so a render that works on its second try sends one "Render selesai" and nothing else.
 */
export async function jobPushEvent(type: string, payload: Record<string, any>, ok: boolean, deps: JobPushDeps): Promise<PushEvent | null> {
  if (type === JobType.CONTENT_PROCESS) {
    const content = typeof payload?.contentId === "string" ? await deps.content(payload.contentId) : null;
    if (!content) return null;
    if (!ok) return contentProcessedEvent(content, "Buka konten untuk melihat alasannya, lalu coba lagi.");
    return READY_STATUSES.has(String(content.contentStatus)) ? contentProcessedEvent(content) : null;
  }
  if (type === JobType.VIDEO_RENDER || type === JobType.CAROUSEL_RENDER) {
    const output = typeof payload?.outputId === "string" ? await deps.output(payload.outputId) : null;
    if (!output || (ok && output.status !== "rendered")) return null;
    const content = await deps.content(output.contentId);
    if (!content) return null;
    return renderEvent({ content, output, requestedBy: typeof payload.requestedBy === "string" ? payload.requestedBy : null, ok });
  }
  return null;
}

/** After a job: send its notification in the background (nothing at all while push is off). */
export function notifyAfterJob(type: string, payload: unknown, ok: boolean, deps: JobPushDeps = databaseJobPushDeps, send: (event: PushEvent) => unknown = notifyPush): void {
  if (send === notifyPush && !pushEnabled()) return;
  void jobPushEvent(type, (payload || {}) as Record<string, any>, ok, deps)
    .then((event) => { if (event) void send(event); })
    .catch((error) => console.warn(`[Push] ${type} notification skipped:`, error?.message || error));
}

// --- publishing (social.ts) ----------------------------------------------------------------------

export type SocialPushEvent =
  | {
    kind: "published" | "failed"; publicationId: string; postId: string; workspaceId: string; platform: string; username: string | null;
    options: Record<string, any> | null; message?: string;
    /** It may be online already ("Perlu dicek"): a person looks before trying again. */
    needsCheck?: boolean;
  }
  | { kind: "account_needs_login"; account: { id: string; workspaceId: string; platform: string; username: string | null } };

export interface SocialPushDeps {
  /** The post's creator, and the content (title, creator) the target came from. */
  details(publicationId: string, postId: string): Promise<{ postCreatedBy: string | null; contentTitle: string | null; contentCreatedBy: string | null }>;
}

export const databaseSocialPushDeps: SocialPushDeps = {
  async details(publicationId, postId) {
    const [post] = await db.select({ createdBy: schema.socialPosts.createdBy }).from(schema.socialPosts).where(eq(schema.socialPosts.id, postId)).limit(1);
    const [target] = await db.select({ contentId: schema.publications.contentId }).from(schema.publications).where(eq(schema.publications.id, publicationId)).limit(1);
    const [content] = target?.contentId
      ? await db.select({ title: schema.contents.title, createdBy: schema.contents.createdBy }).from(schema.contents).where(eq(schema.contents.id, target.contentId)).limit(1)
      : [];
    return { postCreatedBy: post?.createdBy ?? null, contentTitle: content?.title ?? null, contentCreatedBy: content?.createdBy ?? null };
  },
};

export async function socialPushEvent(event: SocialPushEvent, deps: SocialPushDeps): Promise<PushEvent | null> {
  if (event.kind === "account_needs_login") return accountNeedsLoginEvent(event.account);
  const story = event.options?.kind === "story";
  // The automatic Story after a feed post: only its failure is news.
  if (event.kind === "published" && story && event.options?.storyOf) return null;
  const details = await deps.details(event.publicationId, event.postId);
  return publicationEvent({
    publicationId: event.publicationId, workspaceId: event.workspaceId, platform: event.platform, username: event.username, story,
    ok: event.kind === "published", needsCheck: event.needsCheck, error: event.message, ...details,
  });
}

/** SocialDeps.events for the worker: notifications for publishing outcomes, in the background. */
export function notifySocialEvent(event: SocialPushEvent, deps: SocialPushDeps = databaseSocialPushDeps, send: (event: PushEvent) => unknown = notifyPush): void {
  if (send === notifyPush && !pushEnabled()) return;
  void socialPushEvent(event, deps)
    .then((push) => { if (push) void send(push); })
    .catch((error) => console.warn("[Push] Publishing notification skipped:", error?.message || error));
}
