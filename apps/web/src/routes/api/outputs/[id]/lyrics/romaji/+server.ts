import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { db, schema } from "@mokusocial/database";
import { isJapaneseLine, romanizeJapaneseParts, type RomajiPart } from "@mokusocial/lyrics";
import { eq } from "drizzle-orm";

/**
 * Romaji for lyric lines, made locally (no AI). Body: { lines: string[] }. Returns
 * { romanized: string[], parts: RomajiPart[][] } in the same order ("" and [] for lines that are
 * not Japanese); `parts` pair each romaji word with the text it reads, for karaoke romaji. Nothing
 * is saved here: the editor merges the result into its lines and autosaves as usual.
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  const { workspace, user } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const limited = aiAssistLimited("romaji", user.id);
  if (limited) return json({ error: limited }, { status: 429 });
  const body = await request.json().catch(() => null);
  const lines = Array.isArray(body?.lines) ? body.lines : null;
  if (!lines || lines.length > 300 || lines.some((line: unknown) => typeof line !== "string" || line.length > 300)) {
    return json({ error: "Kirim baris lirik (maks. 300 baris, 300 karakter per baris)." }, { status: 400 });
  }
  // The song language found by the lyrics search, so Chinese lyrics are not read as Japanese.
  const [transcript] = await db.select({ language: schema.transcripts.language }).from(schema.transcripts)
    .where(eq(schema.transcripts.id, `lyr_${params.id}`)).limit(1);
  const language = transcript?.language || undefined;
  try {
    const romanized: string[] = [];
    const parts: RomajiPart[][] = [];
    for (const text of lines as string[]) {
      const made = isJapaneseLine(text, language) ? await romanizeJapaneseParts(text) : { romanized: "", parts: [] };
      const fits = made.romanized.length <= 300 && made.parts.length <= 80;
      romanized.push(made.romanized.slice(0, 300));
      parts.push(fits ? made.parts : []);
    }
    return json({ romanized, parts, language: language ?? null });
  } catch (error) {
    console.error("Romaji failed", error);
    return json({ error: "Romaji belum bisa dibuat. Coba lagi." }, { status: 500 });
  }
};
