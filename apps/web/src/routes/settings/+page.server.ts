import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { db, schema, getAiConfig, toPublicAiConfig } from "@mokusocial/database";
import { requireAdmin } from "$lib/server/auth";
import { SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "$lib/server/social-accounts";
import { getTranscriptionConfig, toPublicTranscriptionConfig } from "@mokusocial/database";
import { listLocalWhisperModels } from "@mokusocial/transcription";

export const load: PageServerLoad = async ({ locals }) => {
  // AI, transcription and storage settings and "Hapus Semua Konten" belong to the App Admin.
  try { await requireAdmin((locals as any).user || null); } catch { throw redirect(303, "/dashboard"); }
  const [socialAccounts, aiConfig] = await Promise.all([db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts), getAiConfig()]);
  const [transcriptionConfig, whisperModels] = await Promise.all([getTranscriptionConfig(), listLocalWhisperModels().catch(() => [])]);

  return {
    socialAccounts,
    aiConfig: toPublicAiConfig(aiConfig),
    transcriptionConfig: toPublicTranscriptionConfig(transcriptionConfig),
    whisperModels,
    envConfig: {
      storageDriver: process.env.STORAGE_DRIVER || "local",
      metaGraphApiVersion: process.env.META_GRAPH_API_VERSION || "v26.0",
      databaseUrl: "postgresql://affine:affine@localhost:5433/mokusocial",
      minioEndpoint: process.env.MINIO_ENDPOINT || "http://localhost:9002",
      publicAppUrl: process.env.PUBLIC_APP_URL || process.env.APP_URL || "http://192.168.1.8:3000",
    },
  };
};
