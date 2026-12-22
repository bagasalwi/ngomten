import { db, schema } from "@ngomten/database";
import { and, eq } from "drizzle-orm";
import { getStorageProvider } from "@ngomten/storage";
import { contentEngine } from "@ngomten/content-engine";
import { jsonObject } from "@ngomten/publishing";
import { validateSocialMedia, type SocialKind } from "@ngomten/shared/src/social-limits";
import { SOCIAL_PLATFORM_NAME } from "@ngomten/publishing/src/rules";
import { resendRefusal, sharedByInstagram, type ResendPlatform } from "./resend-rules";
import { accountRow, connectionOf } from "./social-accounts";
import { JOB_FOR, newTargetId, PostInputError, type StoredMedia } from "./social-posts";

/**
 * Kirim ke Instagram / Kirim ke Facebook (Publikasi): a post that is already out elsewhere goes to
 * this platform too, now, with the same files and caption and nothing else (no Story, collaborators
 * or music). One target per platform and post: a failed one has Coba lagi, only a cancelled one
 * makes room for another.
 */
export async function addTarget(workspaceId: string, postId: string, platform: ResendPlatform): Promise<{ id: string }> {
  const name = SOCIAL_PLATFORM_NAME[platform], what = platform === "facebook" ? "Halaman Facebook" : "Akun Instagram";
  const account = await accountRow(workspaceId, platform);
  if (!account?.secretData || account.status === "disconnected") throw new PostInputError(`${what} belum dihubungkan.`);
  if (account.status === "needs_login") throw new PostInputError(`${what} perlu dihubungkan ulang di halaman Akun publikasi.`);

  const id = newTargetId(platform);
  await db.transaction(async (tx) => {
    // The post's row is held while its targets are read, so two clicks make one target.
    const [post] = await tx.select().from(schema.socialPosts)
      .where(and(eq(schema.socialPosts.id, postId), eq(schema.socialPosts.workspaceId, workspaceId))).limit(1).for("update");
    if (!post) throw new PostInputError("Post tidak ditemukan.");
    const targets = await tx.select().from(schema.publications)
      .where(and(eq(schema.publications.postId, postId), eq(schema.publications.workspaceId, workspaceId)));
    const refusal = resendRefusal(platform, post.media, targets);
    if (refusal) throw new PostInputError(refusal);
    const media = jsonObject(post.media);
    const live = targets.find((target) => target.status === "published" && !jsonObject(target.options).storyOf)!;
    const kind = String(media.kind || jsonObject(live.options).kind || "photo") as SocialKind;

    const files = (Array.isArray(media.files) ? media.files : []) as StoredMedia[];
    const problems = validateSocialMedia(platform, kind, files, post.caption, { connection: connectionOf(account.metadata) });
    if (problems.length) throw new PostInputError(`Media belum sesuai syarat ${name}.`, problems);
    // A render can be cleaned up or made again under the same name since the post went out.
    for (const file of files) {
      const bytes = await getStorageProvider().getSize(file.storageKey).catch(() => null);
      if (bytes === null) throw new PostInputError("File post ini sudah tidak ada di server. Render ulang, lalu pakai Buat post.");
      if (bytes !== file.bytes) throw new PostInputError("Hasil render konten ini sudah berubah sejak post tayang. Pakai Buat post untuk mengirim versi yang baru.");
    }
    const now = new Date();
    // A failed Instagram target tried again later must not share to Facebook a second time.
    for (const target of platform === "facebook" ? targets.filter((item) => item.status === "failed" && sharedByInstagram(item)) : []) {
      await tx.update(schema.publications).set({ options: { ...jsonObject(target.options), shareToFacebook: false }, updatedAt: now }).where(eq(schema.publications.id, target.id));
    }
    await tx.insert(schema.publications).values({
      id, workspaceId, postId, contentId: live.contentId, outputId: live.outputId, socialAccountId: account.id, platform,
      status: "queued", attempts: 0, scheduledAt: null, options: { kind }, createdAt: now, updatedAt: now,
    });
  });
  await contentEngine.enqueueJob(JOB_FOR[platform] as any, { publicationId: id, workspaceId }, new Date());
  return { id };
}
