import type { PageServerLoad } from "./$types";
import { getAiConfig, toPublicAiConfig } from "@mokusocial/database";
import { getTranscriptionConfig, toPublicTranscriptionConfig } from "@mokusocial/database";
import { listLocalWhisperModels } from "@mokusocial/transcription";
import { requireAppAdminPage } from "$lib/server/workspace";

export const load: PageServerLoad = async ({ locals }) => {
  // AI, transcription and storage settings and "Hapus Semua Konten" belong to the App Admin.
  // Publishing accounts moved to /publishing (per workspace).
  requireAppAdminPage(locals);
  const aiConfig = await getAiConfig();
  const [transcriptionConfig, whisperModels] = await Promise.all([getTranscriptionConfig(), listLocalWhisperModels().catch(() => [])]);

  return {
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
