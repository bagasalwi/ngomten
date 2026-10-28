import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { audit, respondToInvite } from "$lib/server/members";

/** Answer one's own invite { accept: true | false }: join the workspace, or decline. */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const user = locals.user;
  if (!user?.id) return json({ error: "Unauthorized" }, { status: 401 });
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.accept !== "boolean") return json({ error: "Pilih terima atau tolak." }, { status: 400 });
  const result = await respondToInvite(user.id, params.workspaceId, body.accept);
  if (result.status !== 200) return json({ error: result.error }, { status: result.status });
  await audit(body.accept ? "workspace.invite_accepted" : "workspace.invite_declined", params.workspaceId, user.id, { userId: user.id });
  return json(result);
};
