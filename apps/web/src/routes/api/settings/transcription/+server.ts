import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getTranscriptionConfig, saveTranscriptionConfig, toPublicTranscriptionConfig } from "@mokusocial/database";
import { transcriptionUpdateFromBody } from "$lib/server/transcription";
import { adminGuard } from "$lib/server/auth";

export const GET: RequestHandler = async ({ locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  return json({ success: true, config: toPublicTranscriptionConfig(await getTranscriptionConfig()) });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    const saved = await saveTranscriptionConfig(transcriptionUpdateFromBody(body));
    return json({ success: true, message: "Pengaturan transkripsi disimpan.", config: toPublicTranscriptionConfig(saved) });
  } catch (err: any) {
    return json({ success: false, error: err.message || "Gagal menyimpan pengaturan transkripsi." }, { status: 400 });
  }
};
