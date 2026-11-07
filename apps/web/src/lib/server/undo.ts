import { db, schema } from "@mokusocial/database";
import { and, desc, eq } from "drizzle-orm";
import { applyContentType, contentEngine, newCaptionId, restoreContent, syncContentTitle, workspaceBrand, workspaceCaptionRules } from "@mokusocial/content-engine";
import { activityDetails, isUndoable } from "../activity";
import { actorDetails, type Actor } from "./actor";
import { setContentOrigin } from "./agent-api";

/**
 * Urungkan (Riwayat aktivitas): puts an entry's `before` back. A value that was changed again
 * since (the current value is no longer the entry's `after`) is not overwritten unless forced, so
 * undoing an agent's change never wipes a person's later edit by surprise. Every undo is itself
 * an entry ("change.undone", details.undoes = the entry's id); an entry is undone once.
 */
export class UndoError extends Error {
  constructor(message: string, readonly status = 409, readonly code = "CannotUndo") { super(message); }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Ids of entries already undone on this content. */
export async function undoneIds(contentId: string): Promise<Set<string>> {
  const rows = await db.select({ details: schema.auditLogs.details }).from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.entityId, contentId), eq(schema.auditLogs.eventType, "change.undone")));
  return new Set(rows.map((row) => activityDetails(row.details).undoes).filter((id): id is string => typeof id === "string"));
}

async function restoreFields(row: { config?: unknown; content?: unknown }, column: "config" | "content", before: Record<string, unknown>, after: Record<string, unknown>, force: boolean) {
  const current = activityDetails(column === "config" ? row.config : row.content);
  const moved = Object.keys(after).filter((key) => !same(current[key], after[key]));
  if (moved.length && !force) throw new UndoError(`Sudah diubah lagi sejak itu (${moved.join(", ")}). Kirim force=1 untuk tetap mengembalikan.`);
  const next = { ...current };
  for (const key of Object.keys(after)) {
    if (before[key] === null || before[key] === undefined) delete next[key];
    else next[key] = before[key];
  }
  return next;
}

/** A copy of an earlier caption version becomes the current one (history keeps every version). */
async function bringBackCaption(contentId: string, captionId: string | null | undefined, actor: Actor) {
  if (!captionId) throw new UndoError("Tidak ada caption sebelumnya untuk dikembalikan.");
  const [previous] = await db.select().from(schema.captions).where(and(eq(schema.captions.id, captionId), eq(schema.captions.contentId, contentId))).limit(1);
  if (!previous) throw new UndoError("Caption sebelumnya sudah tidak ada.");
  const id = newCaptionId();
  await db.insert(schema.captions).values({
    id, contentId, profileId: previous.profileId, profileVersion: previous.profileVersion, inputContext: previous.inputContext,
    structuredContent: activityDetails(previous.structuredContent), renderedContent: previous.renderedContent,
    generationMetadata: { restoredFrom: previous.id, ...actorDetails(actor) }, createdBy: actor.userId, createdAt: new Date(),
  });
  return id;
}

export async function undoChange(input: { content: { id: string; workspaceId: string; deletedAt?: Date | null }; auditId: string; actor: Actor; force?: boolean }) {
  const { content, actor } = input;
  const [entry] = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.id, input.auditId), eq(schema.auditLogs.entityId, content.id))).limit(1);
  if (!entry) throw new UndoError("Catatan aktivitas tidak ditemukan.", 404, "NotFound");
  if (!isUndoable(entry.eventType)) throw new UndoError("Aktivitas ini tidak bisa diurungkan.");
  if ((await undoneIds(content.id)).has(entry.id)) throw new UndoError("Aktivitas ini sudah diurungkan.");
  const details = activityDetails(entry.details);
  const before = (details.before && typeof details.before === "object" ? details.before : {}) as Record<string, any>;
  const after = (details.after && typeof details.after === "object" ? details.after : {}) as Record<string, any>;
  const force = Boolean(input.force);
  let restored: Record<string, unknown> = before;

  switch (entry.eventType) {
    case "output.fields_changed": {
      const [output] = await db.select().from(schema.contentOutputs).where(and(eq(schema.contentOutputs.id, details.outputId), eq(schema.contentOutputs.contentId, content.id))).limit(1);
      if (!output) throw new UndoError("Output ini sudah dihapus.");
      const config = await restoreFields(output, "config", before, after, force);
      await db.update(schema.contentOutputs).set({ config, status: ["rendered", "rendering"].includes(output.status) ? "ready" : output.status, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, output.id));
      if ("headline" in after) await syncContentTitle(content.id);
      break;
    }
    case "slide.fields_changed": {
      const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.id, details.slideId)).limit(1);
      if (!slide) throw new UndoError("Halaman ini sudah dihapus.");
      const next = await restoreFields(slide, "content", before, after, force);
      await db.update(schema.carouselSlides).set({ content: next, updatedAt: new Date() }).where(eq(schema.carouselSlides.id, slide.id));
      await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, slide.outputId));
      await syncContentTitle(content.id);
      break;
    }
    case "caption.text_changed": {
      const [caption] = await db.select().from(schema.captions).where(and(eq(schema.captions.id, details.captionId), eq(schema.captions.contentId, content.id))).limit(1);
      if (!caption) throw new UndoError("Caption ini sudah dihapus.");
      if (caption.renderedContent !== after.renderedContent && !force) throw new UndoError("Caption sudah diubah lagi sejak itu. Kirim force=1 untuk tetap mengembalikan.");
      await db.update(schema.captions).set({ renderedContent: before.renderedContent, structuredContent: activityDetails(before.structuredContent) }).where(eq(schema.captions.id, caption.id));
      restored = { renderedContent: before.renderedContent };
      break;
    }
    case "caption.edited":
    case "caption.option_applied": {
      const [newest] = await db.select({ id: schema.captions.id }).from(schema.captions).where(eq(schema.captions.contentId, content.id)).orderBy(desc(schema.captions.createdAt)).limit(1);
      if (newest?.id !== after.captionId && !force) throw new UndoError("Sudah ada caption yang lebih baru. Kirim force=1 untuk tetap mengembalikan versi sebelumnya.");
      restored = { captionId: await bringBackCaption(content.id, before.captionId, actor), from: before.captionId };
      break;
    }
    case "content.renamed": {
      if (!("title" in before) && !("titleLocked" in before)) throw new UndoError("Nama sebelumnya tidak tercatat.");
      await db.update(schema.contents).set({ title: before.title ?? null, titleLocked: Boolean(before.titleLocked), updatedAt: new Date() }).where(eq(schema.contents.id, content.id));
      if (!before.titleLocked) await syncContentTitle(content.id);
      break;
    }
    case "content.type_changed": {
      if (!before.contentType) throw new UndoError("Tipe konten sebelumnya kosong; pilih tipe lain di Caption.");
      const { presets } = await workspaceCaptionRules(content.workspaceId);
      await applyContentType(content.id, before.contentType, presets, await workspaceBrand(content.workspaceId));
      break;
    }
    case "content.origin_changed": {
      if (!before.origin) throw new UndoError("Asal konten sebelumnya kosong; pilih asal lain di Caption.");
      await setContentOrigin(content.id, before.origin);
      break;
    }
    case "content.curated":
    case "content.uncurated": {
      await db.update(schema.contents).set({ curatedAt: before.curatedAt ? new Date(before.curatedAt) : null, curatedBy: before.curatedBy ?? null }).where(eq(schema.contents.id, content.id));
      break;
    }
    case "content.deleted": {
      if (!content.deletedAt) throw new UndoError("Konten ini sudah tidak di Tempat sampah.");
      await restoreContent(content.id, actor.userId, { reason: "undo", ...actorDetails(actor) });
      restored = { deletedAt: null };
      break;
    }
  }
  await contentEngine.logAudit("change.undone", "content", content.id, actor.userId, { undoes: entry.id, eventType: entry.eventType, restored, forced: force, ...actorDetails(actor) });
  return { undone: entry.id, eventType: entry.eventType };
}
