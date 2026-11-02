import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { readCaptionRules, writeCaptionRules, writeContentTypePresets } from "@mokusocial/database";
import { CONTENT_TYPE_IDS, DEFAULT_BANNED_PHRASES, mergeContentTypePresets, normalizeStyleRules } from "@mokusocial/caption-engine";
import { workspaceCaptionRules } from "@mokusocial/content-engine";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";

/** GET — the workspace's Tipe konten presets and style rules (banned phrases, approved examples). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const { presets, rules } = await workspaceCaptionRules(workspace.id);
  return json({ presets, rules, defaults: { banned: DEFAULT_BANNED_PHRASES } });
};

/**
 * PUT { presets?: { news|reupload|fan: { headline, caption, tagline, category } }, banned?: string[] }
 * (workspace admin). Presets keep only the fields sent; `banned` replaces the whole list.
 */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Isi permintaan tidak lengkap." }, { status: 400 });
  if (body.presets !== undefined) {
    if (!body.presets || typeof body.presets !== "object") return json({ error: "Preset tipe konten tidak valid." }, { status: 400 });
    const stored: Record<string, any> = {};
    for (const id of CONTENT_TYPE_IDS) {
      const edit = body.presets[id];
      if (!edit || typeof edit !== "object") continue;
      stored[id] = {
        ...(typeof edit.headline === "string" ? { headline: edit.headline } : {}),
        ...(typeof edit.caption === "string" ? { caption: edit.caption } : {}),
        ...(edit.tagline === null || typeof edit.tagline === "string" ? { tagline: edit.tagline } : {}),
        ...(edit.category === null || typeof edit.category === "string" ? { category: edit.category } : {}),
      };
    }
    await writeContentTypePresets(workspace.id, stored);
  }
  if (body.banned !== undefined) {
    if (!Array.isArray(body.banned)) return json({ error: "Daftar larangan harus berupa daftar teks." }, { status: 400 });
    const current = normalizeStyleRules(await readCaptionRules(workspace.id));
    const next = normalizeStyleRules({ banned: body.banned, examples: current.examples });
    await writeCaptionRules(workspace.id, next);
  }
  const { presets, rules } = await workspaceCaptionRules(workspace.id);
  return json({ presets: mergeContentTypePresets(presets), rules });
};
