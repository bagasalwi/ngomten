import { db, schema, getActiveCaptionProfile, readCaptionRules, writeCaptionRules } from "@ngomten/database";
import { MAX_CAPTION_EXAMPLES, normalizeStyleRules } from "@ngomten/caption-engine";
import { eq } from "drizzle-orm";
import { captionStyleInstruction, hashtagInstruction, type CaptionVoiceInput } from "$lib/caption-voice";
import { starterCaptionProfileRow } from "$lib/server/caption-profiles";

/**
 * The caption step of Siapkan workspace: writes the choices into the workspace's active caption
 * profile (the starter profile when it has none). Like editing on /caption-profiles, a change to
 * what is sent to the AI makes a new version. A caption example goes to the workspace's examples.
 */
export async function saveCaptionVoice(workspaceId: string, voice: CaptionVoiceInput) {
  let profile = await getActiveCaptionProfile(workspaceId);
  if (!profile) {
    const row = starterCaptionProfileRow(workspaceId);
    await db.insert(schema.captionProfiles).values(row);
    profile = await getActiveCaptionProfile(workspaceId);
    if (!profile) throw new Error("Profil caption gagal dibuat.");
  }
  const next: Record<string, string> = { disclaimer: voice.closing.trim(), language: voice.language };
  if (voice.tone) next.styleInstruction = captionStyleInstruction(voice.tone, voice.address);
  if (voice.hashtags) next.footerInstruction = hashtagInstruction(voice.hashtags);
  const current = profile as unknown as Record<string, unknown>;
  const changed = Object.entries(next).some(([key, value]) => (current[key] ?? "") !== value);
  if (changed) {
    await db.update(schema.captionProfiles)
      .set({ ...next, version: (profile.version || 1) + 1, updatedAt: new Date() })
      .where(eq(schema.captionProfiles.id, profile.id));
  }
  const example = voice.example.trim();
  if (example) {
    const rules = normalizeStyleRules(await readCaptionRules(workspaceId));
    if (!rules.examples.some((item) => item.caption === example)) {
      const examples = [...rules.examples, { id: `ex_${Math.random().toString(36).slice(2, 10)}`, type: null, headline: "", caption: example.slice(0, 2200), addedAt: new Date().toISOString() }]
        .slice(-MAX_CAPTION_EXAMPLES);
      await writeCaptionRules(workspaceId, { ...rules, examples } as unknown as Record<string, any>);
    }
  }
}
