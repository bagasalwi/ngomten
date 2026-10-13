/**
 * Workspace caption profiles (caption_profiles): the caption style generation uses. One profile
 * per workspace is active (is_active); generation takes the oldest active one
 * (getActiveCaptionProfile). Workspace admins edit them on /caption-profiles.
 */
import { db, schema } from "@mokusocial/database";
import { STARTER_CAPTION_PROFILE } from "@mokusocial/caption-engine";
import { and, eq, ne } from "drizzle-orm";

export const CAPTION_PROFILE_LIMITS = { name: 120, trigger: 80, description: 500, prompt: 20000, instruction: 4000, disclaimer: 300 } as const;
export const CAPTION_LANGUAGES = [
  { id: "id", label: "Indonesia" }, { id: "en", label: "Inggris" }, { id: "ja", label: "Jepang" }, { id: "ko", label: "Korea" }, { id: "ms", label: "Melayu" },
] as const;

type ProfileFields = { name?: unknown; trigger?: unknown; description?: unknown; language?: unknown; systemPrompt?: unknown; formatInstruction?: unknown; styleInstruction?: unknown; footerInstruction?: unknown; disclaimer?: unknown; isActive?: unknown };

/** Indonesian message for the first invalid field, or null. `partial` allows missing fields (PATCH). */
export function validateCaptionProfileInput(body: ProfileFields, partial: boolean): string | null {
  const text = (value: unknown, label: string, max: number, required: boolean) => {
    if (value === undefined) return partial || !required ? null : `${label} wajib diisi.`;
    if (typeof value !== "string") return `${label} tidak valid.`;
    if (required && !value.trim()) return `${label} wajib diisi.`;
    if (value.length > max) return `${label} maksimal ${max} karakter.`;
    return null;
  };
  return text(body.name, "Nama profil", CAPTION_PROFILE_LIMITS.name, true)
    || text(body.trigger, "Trigger", CAPTION_PROFILE_LIMITS.trigger, true)
    || text(body.description, "Deskripsi", CAPTION_PROFILE_LIMITS.description, false)
    || text(body.systemPrompt, "System prompt", CAPTION_PROFILE_LIMITS.prompt, true)
    || text(body.formatInstruction, "Instruksi format", CAPTION_PROFILE_LIMITS.instruction, false)
    || text(body.styleInstruction, "Instruksi gaya", CAPTION_PROFILE_LIMITS.instruction, false)
    || text(body.footerInstruction, "Instruksi penutup", CAPTION_PROFILE_LIMITS.instruction, false)
    || text(body.disclaimer, "Kalimat penafian", CAPTION_PROFILE_LIMITS.disclaimer, false)
    || (body.language !== undefined && !CAPTION_LANGUAGES.some((language) => language.id === body.language) ? "Bahasa tidak didukung." : null)
    || (body.isActive !== undefined && typeof body.isActive !== "boolean" ? "Status aktif tidak valid." : null);
}

/** The neutral starter profile for a workspace (new workspaces, or one that has none yet). */
export function starterCaptionProfileRow(workspaceId: string, now = new Date()): typeof schema.captionProfiles.$inferInsert {
  const { name, slug, description, trigger, language, systemPrompt, formatInstruction, styleInstruction, footerInstruction, disclaimer } = STARTER_CAPTION_PROFILE;
  return {
    id: `cap_prof_${workspaceId.replace(/^ws_/, "").slice(0, 60)}_${Math.random().toString(36).slice(2, 8)}`,
    workspaceId, name, slug, trigger, description, language, systemPrompt, formatInstruction, styleInstruction, footerInstruction, disclaimer,
    version: 1, isActive: true, createdAt: now, updatedAt: now,
  };
}

/** Makes one profile the workspace's active one (the others stop being used for generation). */
export async function activateCaptionProfile(workspaceId: string, profileId: string) {
  await db.update(schema.captionProfiles).set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(schema.captionProfiles.workspaceId, workspaceId), ne(schema.captionProfiles.id, profileId)));
}
