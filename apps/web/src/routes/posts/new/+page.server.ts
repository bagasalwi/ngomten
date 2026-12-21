import type { PageServerLoad } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { listContents } from "$lib/server/content-list";
import { publishedOutputIds } from "$lib/server/social-posts";
import { pickedOutput } from "$lib/server/post-selection";
import { workspacePrefs } from "$lib/server/workspace-prefs";

/**
 * Buat post: the accounts, recent rendered outputs to pick from (each knowing whether it already
 * has a published post), the one from ?output= if any, and the workspace's Story defaults.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  const [accounts, recent, prefs] = await Promise.all([
    listSocialAccounts(workspace.id),
    listContents({ workspaceId: workspace.id, stage: "all", limit: 30 }),
    workspacePrefs(workspace.id),
  ]);
  const rows = recent.contents.flatMap((content: any) => (content.downloads || []).map((download: any) => ({
    outputId: download.outputId as string, contentId: content.id as string, title: String(content.displayTitle || ""), name: String(download.name || ""), kind: download.kind as string,
    files: download.files as number, stale: Boolean(download.stale), thumbAssetId: (content.thumbAssetId ?? null) as string | null,
  })));
  const posted = await publishedOutputIds(workspace.id, rows.map((row) => row.outputId));
  const outputs = rows.map((row) => ({ ...row, posted: posted.has(row.outputId) }));
  // An output whose render files are gone opens the wizard without it, saying why (pick or upload instead).
  const { selected, selectedError } = await pickedOutput(url.searchParams.get("output"), workspace.id);
  return { accounts, outputs, selected, selectedError, storyDefaults: prefs.storyDefaults };
};
