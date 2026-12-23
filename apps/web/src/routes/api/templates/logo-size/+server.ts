import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { listWorkspaceTemplates } from "@ngomten/content-engine";
import { hasLogoSize, validLogoSize } from "@ngomten/template-engine";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { saveWorkspaceLogoSize } from "$lib/server/workspace-templates";

/**
 * Workspace admins set the size of the logo in all their templates at once (Template → Ukuran
 * logo): { size?, own? }. `size` is a share of each design's own size (0.85 = 85%) for every
 * template without one of its own; `own` gives a template its own size, or null to follow again.
 * Only new content starts from it; content that exists is not touched.
 */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  if (!isObject(body) || (body.own !== undefined && !isObject(body.own))) return json({ error: "Data ukuran logo tidak valid." }, { status: 400 });
  const own = (body.own ?? {}) as Record<string, unknown>;
  const sizes = [...(body.size === undefined ? [] : [body.size]), ...Object.values(own).filter((value) => value !== null)];
  if (!sizes.every(validLogoSize)) return json({ error: "Ukuran logo harus 50% sampai 150%." }, { status: 400 });
  const ids = Object.keys(own);
  if (ids.length) {
    const mine = new Set((await listWorkspaceTemplates(workspace.id)).filter((template) => template.isEnabled && hasLogoSize(template.id)).map((template) => template.id));
    if (!ids.every((id) => mine.has(id))) return json({ error: "Ada template yang tidak aktif di workspace ini. Muat ulang halaman." }, { status: 400 });
  }
  await saveWorkspaceLogoSize(workspace.id, { size: body.size as number | undefined, own: own as Record<string, number | null> });
  return json({ size: body.size ?? null, own });
};
