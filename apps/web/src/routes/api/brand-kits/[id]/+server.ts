import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { brandKitService, databaseBrandKitStore, guardBrandKitWrite } from "$lib/server/brand-kits";

export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const guard = await guardBrandKitWrite(locals, request, url);
  if ("response" in guard) return guard.response;
  const body = await request.json().catch(() => null);
  try {
    const result = await brandKitService(databaseBrandKitStore(guard.workspaceId)).update(params.id, body);
    return json(result.error ? { error: result.error } : { kit: result.kit }, { status: result.status });
  } catch (error) {
    console.error("Brand kit update failed", error);
    return json({ error: "Brand kit gagal disimpan." }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const guard = await guardBrandKitWrite(locals, request, url);
  if ("response" in guard) return guard.response;
  try {
    const result = await brandKitService(databaseBrandKitStore(guard.workspaceId)).remove(params.id);
    return json(result.error ? { error: result.error } : { success: true }, { status: result.status });
  } catch (error) {
    console.error("Brand kit delete failed", error);
    return json({ error: "Brand kit gagal dihapus." }, { status: 500 });
  }
};
