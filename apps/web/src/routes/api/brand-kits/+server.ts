import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { brandKitService, databaseBrandKitStore, guardBrandKitWrite } from "$lib/server/brand-kits";
import { requireWorkspace } from "$lib/server/workspace";

/** Every member of the workspace can list its kits (creators apply them from the editor). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  try {
    return json({ kits: await brandKitService(databaseBrandKitStore(workspace.id)).list() });
  } catch (error) {
    console.error("Brand kit list failed", error);
    return json({ error: "Brand kit gagal dimuat." }, { status: 500 });
  }
};

export const POST: RequestHandler = async ({ locals, request, url }) => {
  const guard = await guardBrandKitWrite(locals, request, url);
  if ("response" in guard) return guard.response;
  const body = await request.json().catch(() => null);
  try {
    const result = await brandKitService(databaseBrandKitStore(guard.workspaceId)).create(body, guard.user.id);
    return json(result.error ? { error: result.error } : { kit: result.kit }, { status: result.status });
  } catch (error) {
    console.error("Brand kit create failed", error);
    return json({ error: "Brand kit gagal disimpan." }, { status: 500 });
  }
};
