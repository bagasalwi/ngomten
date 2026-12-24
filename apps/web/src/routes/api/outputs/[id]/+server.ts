import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { getLayerTemplate, layerOutputConfig } from "$lib/server/layer-templates";
import { db, schema } from "@ngomten/database";
import { eq, asc, desc } from "drizzle-orm";
import { isCleanReel, upgradeTemplateKeys, validateCleanReel } from "@ngomten/template-engine";
import { isPhotoReel, resolvePhotoReel, templateRegistry, validatePhotoReel } from "@ngomten/template-engine";
import { acceptOwnLayerDoc, IMAGE_DESIGNS, LAYERS_REEL_TEMPLATE_ID, LAYERS_TEMPLATE_ID, validateEditorialStyleOverrides, isReelsCard, validateReelAudio, validateReelsCard, isMusicLyrics, validateMusicLyrics, isMusicLayout, validateMusicLayout, mergeIncomingLyrics, isHighlight, validateHighlight, isReelsDesign, isReelsCompare, validateReelsDesign, isClassicWhiteReels, validateClassicWhiteLayout, sanitizeConfigColors } from "@ngomten/template-engine";
import { validateCoverConfig } from "@ngomten/shared";
import { isTemplateEnabledInWorkspace, syncContentTitle, syncImageCredit } from "@ngomten/content-engine";
import { TRACKED_OUTPUT_FIELDS, changedFields, recordChange } from "$lib/server/audit-trail";
import { actorOf } from "$lib/server/actor";

export const GET: RequestHandler = async ({ params, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [output] = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, params.id))
    .limit(1);

  if (!output) throw error(404, "Output not found");

  const slides = await db
    .select()
    .from(schema.carouselSlides)
    .where(eq(schema.carouselSlides.outputId, params.id))
    .orderBy(asc(schema.carouselSlides.position));

  const renders = await db
    .select()
    .from(schema.renders)
    .where(eq(schema.renders.outputId, params.id))
    .orderBy(desc(schema.renders.createdAt));

  const renderedAssets = await db
    .select()
    .from(schema.mediaAssets)
    .where(eq(schema.mediaAssets.outputId, params.id))
    .orderBy(asc(schema.mediaAssets.position), asc(schema.mediaAssets.createdAt));

  const safeVideoFilename = (output.name || "").replace(/\.mp4$/i, "")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 180)
    .trim();
  const namedAssets = renderedAssets.map((asset) => asset.role === "render" && (asset.type === "video" || asset.mimeType?.includes("video"))
    ? { ...asset, originalFilename: `${safeVideoFilename || `video-${output.id}`}.${asset.mimeType === "video/webm" ? "webm" : "mp4"}` }
    : asset);

  return json({
    output,
    slides,
    renders,
    renderedAssets: namedAssets.filter((asset) => !output.activeRenderId || asset.renderId === output.activeRenderId),
  });
};

/** The fields an editor may change; ids, ownership and render state are server-managed. */
const EDITABLE_OUTPUT_FIELDS = ["config", "templateId", "name"] as const;

/** The images a config holds (asset ids in its slots), to tell when an output's pictures changed. */
const configImages = (config: unknown) => (JSON.stringify(config ?? {}).match(/ast_[A-Za-z0-9_]+/g) ?? []).sort().join(" ");

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const raw = upgradeTemplateKeys(await request.json().catch(() => null));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return json({ error: "Body harus berupa objek." }, { status: 400 });
  const body: Record<string, any> = {};
  for (const key of EDITABLE_OUTPUT_FIELDS) if (raw[key] !== undefined) body[key] = raw[key];
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) return json({ error: "Nama desain tidak valid." }, { status: 400 });
  if (body.config !== undefined && (!body.config || typeof body.config !== "object" || Array.isArray(body.config))) return json({ error: "config harus berupa objek." }, { status: 400 });
  // A template switch names a template (a non-empty string), checked against the workspace below.
  if (body.templateId !== undefined && (typeof body.templateId !== "string" || !body.templateId.trim())) return json({ error: "Template tidak valid." }, { status: 400 });
  // Colours reach the renderers' HTML: anything but a hex colour is dropped (the template's own colour stays).
  if (body.config) body.config = sanitizeConfigColors(body.config).config;
  const styleError = validateEditorialStyleOverrides(body.config?.editorialStyle);
  if (styleError) return json({ error: styleError }, { status: 400 });
  const coverError = validateCoverConfig(body.config?.cover);
  if (coverError) return json({ error: coverError }, { status: 400 });

  const [existing] = await db
    .select({ templateId: schema.contentOutputs.templateId, contentId: schema.contentOutputs.contentId, status: schema.contentOutputs.status, type: schema.contentOutputs.type, config: schema.contentOutputs.config, updatedAt: schema.contentOutputs.updatedAt })
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, params.id))
    .limit(1);
  if (!existing) throw error(404, "Output not found");
  // baseUpdatedAt (the Android app's editor): the version it edited. Saved since then elsewhere →
  // 409 with the newer time, so it can offer to reload instead of overwriting.
  if (typeof raw.baseUpdatedAt === "string" && existing.updatedAt) {
    const base = Date.parse(raw.baseUpdatedAt);
    if (Number.isFinite(base) && existing.updatedAt.getTime() > base + 1) {
      return json({ error: "Conflict", message: "Desain ini baru diubah di tempat lain. Muat ulang untuk melihat versi terbaru.", updatedAt: existing.updatedAt }, { status: 409 });
    }
  }

  if (body.config?.audio !== undefined) {
    const issue = validateReelAudio(body.config.audio);
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isReelsCard(body.templateId || existing.templateId) || isReelsCard(body.config?.layoutStyle)) {
    const issue = validateReelsCard(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isMusicLyrics(body.templateId || existing.templateId) || isMusicLyrics(body.config?.layoutStyle)) {
    if (body.config) body.config = mergeIncomingLyrics(existing.config, body.config);
    const issue = validateMusicLyrics(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isMusicLayout(body.templateId || existing.templateId) || isMusicLayout(body.config?.layoutStyle)) {
    if (body.config) body.config = mergeIncomingLyrics(existing.config, body.config);
    const issue = validateMusicLayout(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isHighlight(body.templateId || existing.templateId) || isHighlight(body.config?.layoutStyle)) {
    const issue = validateHighlight(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isCleanReel(body.templateId || existing.templateId) || isCleanReel(body.config?.layoutStyle)) {
    const issue = validateCleanReel(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  // A photo design as a Reel: its page copy is checked, and its frame stays the photo template's.
  const photoReel = body.config ? isPhotoReel(body.config.layoutStyle) : isPhotoReel(body.templateId || existing.templateId);
  if (photoReel || isPhotoReel(body.templateId)) {
    if (existing.type !== "video") return json({ error: "Template type does not match this output" }, { status: 400 });
    const issue = validatePhotoReel(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
    if (body.config) body.config = resolvePhotoReel(body.config, templateRegistry.get(String(body.config.photoTemplateId))?.dimensions);
  }
  if (isReelsDesign(body.templateId || existing.templateId) || isReelsDesign(body.config?.layoutStyle)) {
    const config = body.config || existing.config || {};
    const issue = validateReelsDesign(config);
    if (issue) return json({ error: issue }, { status: 400 });
    // Compare's media B must be one of this content's own media.
    if (isReelsCompare(config.layoutStyle) && config.secondaryAssetId) {
      const [secondary] = await db.select({ contentId: schema.mediaAssets.contentId, role: schema.mediaAssets.role }).from(schema.mediaAssets).where(eq(schema.mediaAssets.id, String(config.secondaryAssetId))).limit(1);
      if (!secondary || secondary.contentId !== existing.contentId || secondary.role === "render") return json({ error: "Media B harus media dari konten ini." }, { status: 400 });
    }
  }

  // Classic White element positions/sizes: only the move/resize keys are checked, so older configs stay valid.
  if (isClassicWhiteReels(body.templateId || existing.templateId) || isClassicWhiteReels(body.config?.layoutStyle)) {
    const issue = validateClassicWhiteLayout(body.config || existing.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }

  const nextValues: Record<string, any> = body.config
    ? { ...body, config: { ...body.config, autoGenerated: false } }
    : body;
  // Template builder designs: the document comes from the workspace's own template (on a switch,
  // or when the editor asks for the latest version). The one other way in is the content's own
  // copy changed in an editor (Tata letak, "Edit desain konten ini"): config.editLayerDoc, checked
  // like any document and kept on the same canvas (acceptOwnLayerDoc). config.restoreLayerDoc is an
  // editor's Ctrl+Z: the content's own copy as it was, also when the switch away from it is taken back.
  const isLayersId = (id: unknown) => id === LAYERS_TEMPLATE_ID || id === LAYERS_REEL_TEMPLATE_ID;
  const toLayers = isLayersId(body.templateId || existing.templateId);
  if (toLayers && nextValues.config) {
    // config.refreshLayerDoc: the editor's "Pakai versi terbaru" (never stored).
    const refresh = nextValues.config.refreshLayerDoc === true;
    const fresh = isLayersId(body.templateId) && (existing.templateId !== body.templateId || refresh
      || nextValues.config.layerTemplateId !== existing.config?.layerTemplateId);
    delete nextValues.config.refreshLayerDoc;
    const restore = nextValues.config.restoreLayerDoc === true && !refresh;
    const changed = restore ? nextValues.config.layerDocEdited === true : true;
    const ownDoc = restore || (nextValues.config.editLayerDoc === true && !fresh) ? acceptOwnLayerDoc(fresh ? nextValues.config.layerDoc : existing.config?.layerDoc, nextValues.config.layerDoc) : null;
    delete nextValues.config.editLayerDoc;
    if (ownDoc && "error" in ownDoc) return json({ error: ownDoc.error }, { status: 400 });
    if (fresh && restore && ownDoc) {
      if (body.templateId === LAYERS_REEL_TEMPLATE_ID && ownDoc.doc.format !== "9:16") return json({ error: "Template buatan untuk reels harus berukuran 9:16." }, { status: 400 });
      nextValues.config = { ...nextValues.config, ...layerOutputConfig({ id: String(nextValues.config.layerTemplateId || ""), name: String(nextValues.config.layerTemplateName || ""), doc: ownDoc.doc }), layerDocEdited: changed };
    } else if (fresh) {
      const layerTemplate = await getLayerTemplate(workspace.id, String(nextValues.config.layerTemplateId || ""));
      if (!layerTemplate) return json({ error: "Template buatan tidak ditemukan." }, { status: 400 });
      if (body.templateId === LAYERS_REEL_TEMPLATE_ID && layerTemplate.doc.format !== "9:16") return json({ error: "Template buatan untuk reels harus berukuran 9:16." }, { status: 400 });
      nextValues.config = { ...nextValues.config, ...layerOutputConfig(layerTemplate) };
      // Back on the template's own design.
      delete nextValues.config.layerDocEdited;
    } else {
      for (const key of ["layerTemplateId", "layerTemplateName", "layerDoc", "aspectRatio", "width", "height", "layerDocEdited"]) {
        if (existing.config?.[key] !== undefined) nextValues.config[key] = existing.config[key];
        else if (key === "layerDocEdited") delete nextValues.config.layerDocEdited;
      }
      // layerDocEdited: this content's design no longer equals its template's (the editors say so
      // and offer the way back).
      if (ownDoc) { nextValues.config.layerDoc = ownDoc.doc; nextValues.config.layerDocEdited = changed; }
    }
  }
  if (nextValues.config) delete nextValues.config.restoreLayerDoc;
  if (isLayersId(body.templateId)) {
    if (existing.type !== (body.templateId === LAYERS_REEL_TEMPLATE_ID ? "video" : "carousel")) return json({ error: "Template type does not match this output" }, { status: 400 });
    nextValues.templateVersion = 1;
  } else if (isPhotoReel(body.templateId)) {
    // Render-only row (photo-reels.ts): no workspace takes it from the bank; its type was checked above.
    nextValues.templateVersion = 1;
  } else if (body.templateId) {
    const [template] = await db.select({ id: schema.templates.id, version: schema.templates.version, isActive: schema.templates.isActive, type: schema.templates.type })
      .from(schema.templates)
      .where(eq(schema.templates.id, body.templateId))
      .limit(1);
    if (!template || !template.isActive || !(await isTemplateEnabledInWorkspace(workspace.id, template.id))) return json({ error: "Template not found" }, { status: 400 });
    if (template.type !== existing.type) return json({ error: "Template type does not match this output" }, { status: 400 });

    const imageTemplate = IMAGE_DESIGNS.find((item) => item.id === body.templateId);
    const imageMode = body.config?.imageMode || existing.config?.imageMode;
    if (existing.type === "carousel" && imageTemplate && imageMode && !imageTemplate.allowedModes.includes(imageMode)) {
      return json({ error: "Template ini tidak mendukung mode desain tersebut." }, { status: 400 });
    }
    nextValues.templateVersion = template.version;
  }

  await db
    .update(schema.contentOutputs)
    .set({ ...nextValues, status: ["rendered", "rendering"].includes(existing.status) ? "ready" : existing.status, updatedAt: new Date() })
    .where(eq(schema.contentOutputs.id, params.id));

  const [updated] = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, params.id));

  // The content's name follows its first output's headline (unless renamed, 0045).
  if (body.config && body.config.headline !== existing.config?.headline) {
    await syncContentTitle(existing.contentId).catch((cause) => console.warn("[outputs] title not synced:", cause));
  }
  // Riwayat aktivitas: headline, category, source and tagline with their values before and after.
  const change = body.config ? changedFields(existing.config, nextValues.config, TRACKED_OUTPUT_FIELDS) : null;
  if (change) {
    await recordChange({ contentId: existing.contentId, eventType: "output.fields_changed", target: `output:${params.id}`, actor: actorOf(locals), ...change, extra: { outputId: params.id } })
      .catch((cause) => console.warn("[outputs] change not recorded:", cause));
  }

  // "Sumber gambar": when the pictures this output uses changed (an insert, a cover, an inset), the
  // current caption credits the web pictures the designs use now (Cari gambar; image-credit.ts).
  let creditedCaption: unknown = null;
  if (body.config && configImages(existing.config) !== configImages(nextValues.config)) {
    const credit = await syncImageCredit(existing.contentId).catch((cause) => { console.warn("[outputs] image credit not synced:", cause); return null; });
    if (credit) {
      creditedCaption = credit.caption;
      await recordChange({
        contentId: existing.contentId, eventType: "caption.text_changed", target: `caption:${credit.caption.id}`, actor: actorOf(locals), extra: { captionId: credit.caption.id, reason: "image-credit" },
        before: { renderedContent: credit.before.renderedContent, structuredContent: credit.before.structuredContent },
        after: { renderedContent: credit.caption.renderedContent, structuredContent: credit.caption.structuredContent },
      }).catch((cause) => console.warn("[outputs] caption change not recorded:", cause));
    }
  }

  // `caption`: the current caption, when this save changed its "Sumber gambar" line.
  return json({ output: updated, ...(creditedCaption ? { caption: creditedCaption } : {}) });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id));
  return json({ success: true });
};
