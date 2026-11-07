import type { PageServerLoad } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { listContents } from "$lib/server/content-list";
import { publishSelection } from "$lib/server/social-posts";

/** Buat post: the accounts, recent rendered outputs to pick from, and the one from ?output= if any. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  const [accounts, recent] = await Promise.all([
    listSocialAccounts(workspace.id),
    listContents({ workspaceId: workspace.id, stage: "all", limit: 30 }),
  ]);
  const outputs = recent.contents.flatMap((content: any) => (content.downloads || []).map((download: any) => ({
    outputId: download.outputId, contentId: content.id, title: content.displayTitle, name: download.name, kind: download.kind,
    files: download.files, stale: download.stale, thumbAssetId: content.thumbAssetId,
  })));
  const outputId = url.searchParams.get("output");
  // An output whose render files are gone opens the composer without it (pick or upload instead).
  const selected = outputId ? await publishSelection(outputId, workspace.id).catch(() => null) : null;
  return { accounts, outputs, selected };
};
