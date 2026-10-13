import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@mokusocial/content-engine";

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json().catch(() => ({}));

  const approval = await contentEngine.approveContent({
    contentId: params.id,
    outputId: body.outputId,
    captionId: body.captionId,
    approvedBy: body.approvedBy || "Editor in Chief",
  });

  return json({ approval }, { status: 201 });
};
