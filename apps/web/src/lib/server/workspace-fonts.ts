import { error } from "@sveltejs/kit";
import { createHash } from "node:crypto";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { CUSTOM_FONT_TYPES, customFontId, customFontStorageKey, sniffFontExt } from "@mokusocial/template-engine";
import { and, asc, count, eq, sql, type AnyColumn } from "drizzle-orm";

/**
 * Font sendiri (0048): the font files a workspace uploaded. One file is one choice in every font
 * menu of that workspace; designs store the font's id, which says where the file is.
 */
export const FONT_MAX_BYTES = 5 * 1024 * 1024;
export const FONTS_PER_WORKSPACE = 40;
export const FONT_ACCEPT = ".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf";

export type WorkspaceFont = typeof schema.workspaceFonts.$inferSelect;

/** "Gotham-Bold.otf" → "Gotham Bold": the name people see until they change it. */
export function fontNameFromFile(filename: string): string {
  const stem = filename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  return cleanFontName(stem) || "Font";
}
export function cleanFontName(value: unknown): string {
  return String(value ?? "").replace(/[\u0000-\u001F<>"'`\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function listWorkspaceFonts(workspaceId: string) {
  return db.select({ id: schema.workspaceFonts.id, name: schema.workspaceFonts.name, format: schema.workspaceFonts.format, sizeBytes: schema.workspaceFonts.sizeBytes, createdAt: schema.workspaceFonts.createdAt })
    .from(schema.workspaceFonts).where(eq(schema.workspaceFonts.workspaceId, workspaceId)).orderBy(asc(schema.workspaceFonts.name), asc(schema.workspaceFonts.id));
}

export async function fontInWorkspace(workspaceId: string, id: string): Promise<WorkspaceFont> {
  const [font] = await db.select().from(schema.workspaceFonts).where(and(eq(schema.workspaceFonts.id, id), eq(schema.workspaceFonts.workspaceId, workspaceId))).limit(1);
  if (!font) throw error(404, "Font tidak ditemukan.");
  return font;
}

/** Checks the file is a font and keeps it; the same file twice answers the font already there. */
export async function addWorkspaceFont(workspaceId: string, userId: string, file: File | null, name?: unknown): Promise<{ font: WorkspaceFont; reused: boolean }> {
  if (!(file instanceof File) || file.size === 0) throw error(400, "Pilih satu file font.");
  if (file.size > FONT_MAX_BYTES) throw error(400, "File font terlalu besar. Maksimal 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffFontExt(bytes);
  if (!ext) throw error(400, "File ini bukan font yang didukung. Pilih WOFF2, WOFF, TTF, atau OTF.");
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const id = customFontId(workspaceId, digest, ext);
  const [existing] = await db.select().from(schema.workspaceFonts).where(eq(schema.workspaceFonts.id, id)).limit(1);
  if (existing) return { font: existing, reused: true };
  const [{ total }] = await db.select({ total: count() }).from(schema.workspaceFonts).where(eq(schema.workspaceFonts.workspaceId, workspaceId));
  if (total >= FONTS_PER_WORKSPACE) throw error(400, `Satu workspace menyimpan paling banyak ${FONTS_PER_WORKSPACE} font. Hapus yang tidak dipakai dulu.`);
  const font: WorkspaceFont = {
    id, workspaceId, name: cleanFontName(name) || fontNameFromFile(file.name), storageKey: customFontStorageKey({ workspaceId, digest, ext }),
    format: ext, sizeBytes: bytes.length, createdBy: userId, createdAt: new Date(),
  };
  await getStorageProvider().put(font.storageKey, bytes, CUSTOM_FONT_TYPES[ext]);
  await db.insert(schema.workspaceFonts).values(font);
  return { font, reused: false };
}

export async function renameWorkspaceFont(font: WorkspaceFont, name: unknown): Promise<string> {
  const clean = cleanFontName(name);
  if (!clean) throw error(400, "Nama font tidak boleh kosong.");
  await db.update(schema.workspaceFonts).set({ name: clean }).where(eq(schema.workspaceFonts.id, font.id));
  return clean;
}

/** Removes the font and its file. Designs that used it draw their text in Inter from then on. */
export async function removeWorkspaceFont(font: WorkspaceFont) {
  await db.delete(schema.workspaceFonts).where(eq(schema.workspaceFonts.id, font.id));
  await getStorageProvider().delete(font.storageKey).catch(() => undefined);
}

/** How many designs of the workspace name this font (outputs, pages and brand kits), for the delete confirm. */
export async function fontUsage(font: WorkspaceFont): Promise<number> {
  const needle = `%${font.id}%`;
  const [[outputs], [slides], [templates]] = await Promise.all([
    db.select({ total: count() }).from(schema.contentOutputs).innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
      .where(and(eq(schema.contents.workspaceId, font.workspaceId), likeJson(schema.contentOutputs.config, needle))),
    db.select({ total: count() }).from(schema.carouselSlides).innerJoin(schema.contentOutputs, eq(schema.contentOutputs.id, schema.carouselSlides.outputId))
      .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
      .where(and(eq(schema.contents.workspaceId, font.workspaceId), likeJson(schema.carouselSlides.styleOverrides, needle))),
    db.select({ total: count() }).from(schema.workspaceTemplates).where(and(eq(schema.workspaceTemplates.workspaceId, font.workspaceId), likeJson(schema.workspaceTemplates.defaultConfig, needle))),
  ]);
  return (outputs?.total ?? 0) + (slides?.total ?? 0) + (templates?.total ?? 0);
}
const likeJson = (column: AnyColumn, needle: string) => sql`${column} like ${needle}`;
