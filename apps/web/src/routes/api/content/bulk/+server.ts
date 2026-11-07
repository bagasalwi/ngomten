import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { applyContentType, chooseGenerationVariant, GenerationChoiceError, workspaceBrand, workspaceCaptionRules } from "@mokusocial/content-engine";
import { isContentTypeId } from "@mokusocial/caption-engine";
import { requireWorkspace } from "$lib/server/workspace";
import { currentCaptionId, enqueueServerRender, latestReadyGeneration, patchOutputFields } from "$lib/server/agent-api";
import { actorDetails, actorOf } from "$lib/server/actor";
import { contentEngine } from "@mokusocial/content-engine";

const BULK_MAX = 100;
const ACTIONS = ["render", "set-category", "set-type", "apply-caption-option"] as const;
type Action = (typeof ACTIONS)[number];

/**
 * POST { ids: string[], action, params } — one action on many contents (at most 100):
 * - render: every output of each content that is not rendered or rendering (params.outputType
 *   "video" | "carousel" to limit it); needs the render scope for tokens;
 * - set-category: params.category on every output (the design's category badge);
 * - set-type: params.contentType (news | reupload | fan), as in Caption → Tipe konten;
 * - apply-caption-option: params.option (1–3, default 1) of the newest caption job with options.
 * Answers { results: [{ id, ok, … }], ok, failed } — one content failing does not stop the rest.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? [...new Set((body.ids as unknown[]).filter((id): id is string => typeof id === "string" && Boolean(id)))] : [];
  if (!ids.length) throw error(400, "Kirim { ids: [...], action, params }.");
  if (ids.length > BULK_MAX) throw error(400, `Maksimal ${BULK_MAX} konten sekali kirim.`);
  const action = body.action as Action;
  if (!ACTIONS.includes(action)) throw error(400, `action harus salah satu dari: ${ACTIONS.join(", ")}.`);
  const params = (body.params && typeof body.params === "object" ? body.params : {}) as Record<string, any>;
  if (action === "render" && locals.apiToken && !locals.apiToken.scopes.includes("render")) throw error(403, { error: "MissingScope", message: `Token "${locals.apiToken.name}" tidak punya izin render.` } as App.Error);
  if (action === "set-category" && (typeof params.category !== "string" || params.category.trim().length > 120)) throw error(400, "params.category harus teks (maksimal 120 karakter).");
  if (action === "set-type" && !isContentTypeId(params.contentType)) throw error(400, "params.contentType harus news, reupload, atau fan.");
  const option = params.option === undefined ? 1 : Number(params.option);
  if (action === "apply-caption-option" && (!Number.isInteger(option) || option < 1)) throw error(400, "params.option dimulai dari 1.");
  if (action === "render" && params.outputType !== undefined && !["video", "carousel"].includes(params.outputType)) throw error(400, "params.outputType harus video atau carousel.");

  const actor = actorOf(locals);
  // Only this workspace's contents outside Tempat sampah; others are "not found".
  const contents = await db.select().from(schema.contents).where(and(inArray(schema.contents.id, ids), eq(schema.contents.workspaceId, workspace.id), isNull(schema.contents.deletedAt)));
  const byId = new Map(contents.map((content) => [content.id, content]));
  const typeSetup = action === "set-type" ? { presets: (await workspaceCaptionRules(workspace.id)).presets, brand: await workspaceBrand(workspace.id) } : null;

  const results: Array<Record<string, unknown>> = [];
  for (const id of ids) {
    const content = byId.get(id);
    if (!content) { results.push({ id, ok: false, error: "Konten tidak ditemukan." }); continue; }
    try {
      if (action === "set-type") {
        await applyContentType(id, params.contentType, typeSetup!.presets, typeSetup!.brand);
        await contentEngine.logAudit("content.type_changed", "content", id, actor.userId, { after: { contentType: params.contentType }, bulk: true, ...actorDetails(actor) });
        results.push({ id, ok: true });
        continue;
      }
      if (action === "apply-caption-option") {
        const row = await latestReadyGeneration(id);
        if (!row) { results.push({ id, ok: false, error: "Belum ada job caption dengan pilihan." }); continue; }
        const previous = await currentCaptionId(id);
        const caption = await chooseGenerationVariant({ row, index: option - 1, userId: actor.userId, content });
        await contentEngine.logAudit("caption.option_applied", "content", id, actor.userId, { jobId: row.id, option, before: { captionId: previous }, after: { captionId: caption.id }, bulk: true, ...actorDetails(actor) });
        results.push({ id, ok: true, captionId: caption.id });
        continue;
      }
      const outputs = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, id)).orderBy(asc(schema.contentOutputs.createdAt));
      if (action === "set-category") {
        let changed = 0;
        for (const output of outputs) if ((await patchOutputFields(output, { category: params.category.trim() }, actor)).changed) changed++;
        results.push({ id, ok: true, outputsChanged: changed });
        continue;
      }
      // render
      const started: Array<{ outputId: string; jobId: string }> = [];
      const skipped: Array<{ outputId: string; reason: string }> = [];
      for (const output of outputs.filter((row) => !params.outputType || row.type === params.outputType)) {
        if (output.status === "rendered") { skipped.push({ outputId: output.id, reason: "sudah dirender" }); continue; }
        const result = await enqueueServerRender(output, actor);
        if (!result) skipped.push({ outputId: output.id, reason: "gambar ini dirender di browser" });
        else if ("conflict" in result) skipped.push({ outputId: output.id, reason: "sedang dirender" });
        else started.push({ outputId: output.id, jobId: result.jobId });
      }
      results.push({ id, ok: true, started, skipped });
    } catch (cause) {
      results.push({ id, ok: false, error: cause instanceof GenerationChoiceError ? cause.message : "Gagal diproses. Coba lagi." });
      if (!(cause instanceof GenerationChoiceError)) console.error(`[content/bulk] ${action} failed for ${id}:`, cause);
    }
  }
  return json({ action, results, ok: results.filter((row) => row.ok).length, failed: results.filter((row) => !row.ok).length });
};
