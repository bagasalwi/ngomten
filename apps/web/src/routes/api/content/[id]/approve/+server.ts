import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";

export const POST: RequestHandler = async ({ params, request }) => {
  const body = await request.json().catch(() => ({}));

  const approval = await contentEngine.approveContent({
    contentId: params.id,
    outputId: body.outputId,
    captionId: body.captionId,
    approvedBy: body.approvedBy || "Editor in Chief",
  });

  return json({ approval }, { status: 201 });
};
