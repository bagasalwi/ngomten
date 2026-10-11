import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { brandKitService, guardBrandKitWrite } from "$lib/server/brand-kits";

/** Every signed-in user can list kits (hooks.server.ts already requires a session). */
export const GET: RequestHandler = async () => {
  try {
    return json({ kits: await brandKitService().list() });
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
    const result = await brandKitService().create(body, guard.user.id);
    return json(result.error ? { error: result.error } : { kit: result.kit }, { status: result.status });
  } catch (error) {
    console.error("Brand kit create failed", error);
    return json({ error: "Brand kit gagal disimpan." }, { status: 500 });
  }
};
