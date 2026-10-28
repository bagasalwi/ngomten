import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { firstLink } from "$lib/share-link";
import { classifySharedLink, outputsForChoice, parseOutputChoice, shareOutputChoices } from "$lib/server/share";

/**
 * Share target (manifest share_target, GET): sharing a post from the X app (or any app) opens
 * /share?title=&text=&url=. Signed out, hooks send the person to /login and back here. The page
 * asks once ("Buat konten dari link ini?") and creates the content through POST /api/content,
 * the same path as Buat konten → Link.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const found = firstLink(url.searchParams.get("url"), url.searchParams.get("text"), url.searchParams.get("title"));
  if (!found) return { link: null, groups: [], selected: "", workspaceName: workspace.name };
  const link = classifySharedLink(found);
  if (link.problem) return { link, groups: [], selected: "", workspaceName: workspace.name };
  const { groups, selected } = await shareOutputChoices(workspace.id, link);
  return { link, groups, selected, workspaceName: workspace.name };
};

export const actions: Actions = {
  default: async ({ request, locals, fetch }) => {
    const { workspace } = requireWorkspace(locals);
    const form = await request.formData();
    const context = String(form.get("context") || "").trim().slice(0, 2000);
    const output = String(form.get("output") || "");
    const link = classifySharedLink(String(form.get("link") || ""));
    if (link.problem) return fail(400, { message: link.problem, context, output });
    const { workspaceTemplates } = await shareOutputChoices(workspace.id, link);
    const response = await fetch("/api/content", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ sourceType: "url", sourceUrl: link.url, context: context || undefined, outputs: outputsForChoice(link, parseOutputChoice(output), workspaceTemplates) }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result?.content?.id) {
      return fail(response.status >= 400 && response.status < 500 ? response.status : 500, { message: result?.message || "Konten gagal dibuat. Coba lagi.", context, output });
    }
    // The same address Buat konten opens: the new content, its first output, "existing" when the link was already there.
    const query = new URLSearchParams(result.created ? {} : { existing: "1" });
    if (result.outputs?.[0]?.id) query.set("output", result.outputs[0].id);
    redirect(303, `/content/${result.content.id}${query.size ? `?${query}` : ""}`);
  },
};
