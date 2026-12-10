import type { PageServerLoad } from "./$types";
import { getAiConfig, toPublicAiConfig } from "@ngomten/database";
import { getTranscriptionConfig, toPublicTranscriptionConfig } from "@ngomten/database";
import { listLocalWhisperModels } from "@ngomten/transcription";
import { requireAppAdminPage } from "$lib/server/workspace";
import { publicMailConfig } from "$lib/server/mail";
import { getAuthSecuritySettings } from "$lib/server/two-factor";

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
    /** Akun & keamanan: email status (never the password) and the two-step rule for App Admins. */
    mail: publicMailConfig(),
    security: await getAuthSecuritySettings(0),
    envConfig: {
      storageDriver: process.env.STORAGE_DRIVER || "local",
      metaGraphApiVersion: process.env.META_GRAPH_API_VERSION || "v26.0",
      databaseUrl: "postgresql://affine:affine@localhost:5433/ngomten",
      minioEndpoint: process.env.MINIO_ENDPOINT || "http://localhost:9002",
      publicAppUrl: process.env.PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000",
    },
  };
};
