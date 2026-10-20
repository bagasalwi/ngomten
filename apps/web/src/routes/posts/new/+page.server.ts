import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";
import { requireWorkspace, outputInWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { listContents } from "$lib/server/content-list";
import { measure } from "$lib/server/social-posts";
import { outputDownload } from "$lib/server/render-downloads";

/** Buat post: the accounts, recent rendered outputs to pick from, and the one from ?output= if any. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  const [accounts, recent] = await Promise.all([
    listSocialAccounts(workspace.id),
    listContents({ workspaceId: workspace.id, stage: "all", limit: 30 }),
  ]);
  const outputs = recent.contents.flatMap((content: any) => (content.downloads || []).map((download: any) => ({
    outputId: download.outputId, contentId: content.id, title: content.title, name: download.name, kind: download.kind,
    files: download.files, stale: download.stale, thumbAssetId: content.thumbAssetId,
  })));
  let selected = null;
  const outputId = url.searchParams.get("output");
  if (outputId) {
    const output = await outputInWorkspace(outputId, workspace.id).catch(() => null);
    const download = output ? await outputDownload(output.id) : null;
    if (output && download) {
      const [caption] = await db.select({ text: schema.captions.renderedContent }).from(schema.captions)
        .where(eq(schema.captions.contentId, output.contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
      const files = await Promise.all(download.files.map((file) => measure(file.storageKey, file.mimeType.includes("video") ? "video/mp4" : file.storageKey.endsWith(".png") ? "image/png" : "image/jpeg")));
      selected = { outputId: output.id, contentId: output.contentId, name: download.name, kind: download.kind, caption: caption?.text || "", files };
    }
  }
  return { accounts, outputs, selected };
};
