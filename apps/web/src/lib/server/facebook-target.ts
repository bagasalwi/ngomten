import { db, schema } from "@ngomten/database";
import { and, eq } from "drizzle-orm";
import { getStorageProvider } from "@ngomten/storage";
import { contentEngine } from "@ngomten/content-engine";
import { jsonObject } from "@ngomten/publishing";
import { validateSocialMedia, type SocialKind } from "@ngomten/shared/src/social-limits";
import { accountRow } from "./social-accounts";
import { JOB_FOR, newTargetId, PostInputError, targetOptions, type StoredMedia } from "./social-posts";

/**
 * Kirim ke Facebook (Publikasi): a post that is already out elsewhere goes to the workspace's
 * Facebook Page too, now, with the same files and caption and without a Story. One Facebook target
 * per post: a failed one has Coba lagi, only a cancelled one makes room for another.
 */
export async function addFacebookTarget(workspaceId: string, postId: string): Promise<{ id: string }> {
  const account = await accountRow(workspaceId, "facebook");
  if (!account?.secretData || account.status === "disconnected") throw new PostInputError("Halaman Facebook belum dihubungkan.");
  if (account.status === "needs_login") throw new PostInputError("Halaman Facebook perlu dihubungkan ulang di halaman Akun publikasi.");

  const id = newTargetId("facebook");
  await db.transaction(async (tx) => {
    // The post's row is held while its targets are read, so two clicks make one target.
    const [post] = await tx.select().from(schema.socialPosts)
      .where(and(eq(schema.socialPosts.id, postId), eq(schema.socialPosts.workspaceId, workspaceId))).limit(1).for("update");
    if (!post) throw new PostInputError("Post tidak ditemukan.");
    const targets = (await tx.select().from(schema.publications)
      .where(and(eq(schema.publications.postId, postId), eq(schema.publications.workspaceId, workspaceId)))).filter((target) => !jsonObject(target.options).storyOf);
    const media = jsonObject(post.media);
    if (media.manual === true || targets.some((target) => jsonObject(target.settings).manual === true)) throw new PostInputError("Post ini diposting manual, jadi filenya tidak tersimpan di sini. Pakai Buat post.");
    const live = targets.find((target) => target.status === "published" && target.platform !== "facebook");
    const kind = String(media.kind || jsonObject(live?.options).kind || "photo") as SocialKind;
    if (kind === "story") throw new PostInputError("Story tidak bisa dikirim ulang ke Facebook. Pakai Buat post.");
    if (targets.some((target) => target.platform === "facebook" && target.status !== "cancelled")) throw new PostInputError("Post ini sudah punya tujuan Facebook.");
    if (!live) throw new PostInputError("Post ini belum tayang. Tunggu sampai tayang dulu.");
    if (targets.some((target) => target.status === "published" && jsonObject(target.options).shareToFacebook === true)) throw new PostInputError("Post ini sudah dibagikan ke Facebook lewat Instagram.");

    const files = (Array.isArray(media.files) ? media.files : []) as StoredMedia[];
    const problems = validateSocialMedia("facebook", kind, files, post.caption);
    if (problems.length) throw new PostInputError("Media belum sesuai syarat Facebook.", problems);
    // A render can be cleaned up or made again under the same name since the post went out.
    for (const file of files) {
      const bytes = await getStorageProvider().getSize(file.storageKey).catch(() => null);
      if (bytes === null) throw new PostInputError("File post ini sudah tidak ada di server. Render ulang, lalu pakai Buat post.");
      if (bytes !== file.bytes) throw new PostInputError("Hasil render konten ini sudah berubah sejak post tayang. Pakai Buat post untuk mengirim versi yang baru.");
    }
    const now = new Date();
    await tx.insert(schema.publications).values({
      id, workspaceId, postId, contentId: live.contentId, outputId: live.outputId, socialAccountId: account.id, platform: "facebook",
      status: "queued", attempts: 0, scheduledAt: null, options: targetOptions.facebook({}, kind, files), createdAt: now, updatedAt: now,
    });
  });
  await contentEngine.enqueueJob(JOB_FOR.facebook as any, { publicationId: id, workspaceId }, new Date());
  return { id };
}
