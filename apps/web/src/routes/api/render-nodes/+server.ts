import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { hashNodeToken, newNodeToken } from "@mokusocial/video-renderer/src/render-nodes";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";

/** POST { name } — a new render node (App Admin); its token is shown this once. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const user = requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (!name) return json({ error: "Beri nama mesin, mis. \"Laptop Bagas\"." }, { status: 400 });
  const token = newNodeToken();
  const id = `rn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(schema.renderNodes).values({ id, name, createdBy: user.id, tokenHash: hashNodeToken(token) });
  return json({ node: { id, name }, token }, { status: 201 });
};
