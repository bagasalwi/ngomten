import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType, type LyricsResolvePayload } from "@mokusocial/shared";
import { isMusicTemplate, type MusicLyricsState } from "@mokusocial/template-engine";
import { eq } from "drizzle-orm";

async function loadMusicOutput(id: string) {
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, id)).limit(1);
  if (!output) throw error(404, "Output not found");
  const config = (output.config || {}) as Record<string, any>;
  if (!isMusicTemplate(output.templateId) && !isMusicTemplate(config.layoutStyle)) throw error(400, "Output ini tidak memakai template Music.");
  return { output, config };
}

/** Current lyrics state and the song fields the job may have filled in. */
export const GET: RequestHandler = async ({ params, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const { config } = await loadMusicOutput(params.id);
  return json({
    lyrics: config.lyrics ?? null,
    song: { songTitle: config.songTitle ?? "", songArtist: config.songArtist ?? "", songAlbum: config.songAlbum ?? "", creditLine: config.creditLine ?? "" },
  });
};

/** Queues `lyrics.resolve`; optional manual song (title/artist) and manual clip offset. */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  const { workspace, user } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const limited = aiAssistLimited("lyrics", user.id);
  if (limited) return json({ error: limited }, { status: 429 });
  const { output, config } = await loadMusicOutput(params.id);
  const body = await request.json().catch(() => ({}));
  const text = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 200) : "");
  const title = text(body?.title), artist = text(body?.artist);
  const offset = body?.clipOffsetSeconds;
  if (offset !== undefined && offset !== null && (typeof offset !== "number" || !Number.isFinite(offset) || offset < -60 || offset > 3600)) {
    return json({ error: "Offset lagu harus antara -60 dan 3600 detik." }, { status: 400 });
  }
  const requestId = `lyr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const lyrics: MusicLyricsState = {
    ...(config.lyrics ?? { lines: [] }),
    lines: Array.isArray(config.lyrics?.lines) ? config.lyrics.lines : [],
    status: "pending", requestId, error: undefined, edited: false, updatedAt: new Date().toISOString(),
  };
  await db.update(schema.contentOutputs).set({ config: { ...config, lyrics }, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, output.id));
  const payload: LyricsResolvePayload & { requestId: string; clipOffsetSeconds?: number } = {
    contentId: output.contentId, outputId: output.id, requestId,
    ...(title ? { song: { title, ...(artist ? { artist } : {}) } } : {}),
    ...(typeof offset === "number" ? { clipOffsetSeconds: offset } : {}),
  };
  const job = await contentEngine.enqueueJob(JobType.LYRICS_RESOLVE, payload as unknown as Record<string, unknown>);
  return json({ jobId: job.id, lyrics }, { status: 202 });
};
