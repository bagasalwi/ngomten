import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { readCaptionRules, writeCaptionRules, writeContentTypePresets, writeWorkKindPresets } from "@mokusocial/database";
import {
  CONTENT_TYPE_IDS,
  WORK_KIND_IDS,
  DEFAULT_BANNED_PHRASES,
  EDITORIAL_RULE_IDS,
  MAX_FRANCHISES,
  defaultEditorialSwitches,
  mergeContentTypePresets,
  normalizeEditorialSwitches,
  normalizeFranchises,
  normalizeStyleRules,
} from "@mokusocial/caption-engine";
import { workspaceCaptionRules } from "@mokusocial/content-engine";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";

/** GET — the workspace's Tipe konten presets, Jenis karya presets and style rules (banned phrases, approved examples, editorial bans, franchise copyright). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const { presets, kinds, rules } = await workspaceCaptionRules(workspace.id);
  return json({ presets, kinds, rules, defaults: { banned: DEFAULT_BANNED_PHRASES, editorial: defaultEditorialSwitches() } });
};

/**
 * PUT (workspace admin), each key optional:
 * - presets: { news|reupload|fan: { headline, caption, tagline, category } }, only the fields sent;
 * - kinds: { anime|film|series|music|game|person|event|general: { guidance, hashtags } }, only the fields sent;
 * - banned: string[], replaces the whole list;
 * - editorial: { handle|account|upload|replies|postDate: { news|reupload|fan: boolean } }, replaces the switches;
 * - franchises: [{ match: string[] | "a, b", copyright }], replaces the list.
 * The approved examples are kept.
 */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Isi permintaan tidak lengkap." }, { status: 400 });
  if (body.banned !== undefined && !Array.isArray(body.banned)) return json({ error: "Daftar larangan harus berupa daftar teks." }, { status: 400 });
  if (body.editorial !== undefined && (!body.editorial || typeof body.editorial !== "object" || Array.isArray(body.editorial))) return json({ error: "Aturan redaksi tidak valid." }, { status: 400 });
  if (body.franchises !== undefined && !Array.isArray(body.franchises)) return json({ error: "Daftar hak cipta franchise harus berupa daftar." }, { status: 400 });
  if (Array.isArray(body.franchises) && body.franchises.length > MAX_FRANCHISES) return json({ error: `Maksimal ${MAX_FRANCHISES} franchise.` }, { status: 400 });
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
  if (body.kinds !== undefined) {
    if (!body.kinds || typeof body.kinds !== "object") return json({ error: "Preset jenis karya tidak valid." }, { status: 400 });
    const stored: Record<string, any> = {};
    for (const id of WORK_KIND_IDS) {
      const edit = body.kinds[id];
      if (!edit || typeof edit !== "object") continue;
      stored[id] = {
        ...(typeof edit.guidance === "string" ? { guidance: edit.guidance } : {}),
        ...(Array.isArray(edit.hashtags) || typeof edit.hashtags === "string" ? { hashtags: edit.hashtags } : {}),
      };
    }
    await writeWorkKindPresets(workspace.id, stored);
  }
  if (body.banned !== undefined || body.editorial !== undefined || body.franchises !== undefined) {
    const current = normalizeStyleRules(await readCaptionRules(workspace.id));
    const next = normalizeStyleRules({
      ...current,
      ...(body.banned !== undefined ? { banned: body.banned } : {}),
      // Only the known bans and types are kept; anything else in the request is ignored.
      ...(body.editorial !== undefined ? { editorial: normalizeEditorialSwitches(Object.fromEntries(EDITORIAL_RULE_IDS.map((rule) => [rule, body.editorial[rule]]))) } : {}),
      ...(body.franchises !== undefined ? { franchises: normalizeFranchises(body.franchises) } : {}),
    });
    await writeCaptionRules(workspace.id, next as unknown as Record<string, any>);
  }
  const { presets, kinds, rules } = await workspaceCaptionRules(workspace.id);
  return json({ presets: mergeContentTypePresets(presets), kinds, rules });
};
