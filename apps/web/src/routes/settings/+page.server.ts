import type { PageServerLoad } from "./$types";
import { db, schema, getAiConfig, toPublicAiConfig } from "@mokusocial/database";

export const load: PageServerLoad = async () => {
  const [socialAccounts, aiConfig] = await Promise.all([db.select().from(schema.socialAccounts), getAiConfig()]);

  return {
    socialAccounts,
    aiConfig: toPublicAiConfig(aiConfig),
    envConfig: {
      storageDriver: process.env.STORAGE_DRIVER || "local",
      metaGraphApiVersion: process.env.META_GRAPH_API_VERSION || "v26.0",
      databaseUrl: "postgresql://affine:affine@localhost:5433/mokusocial",
      minioEndpoint: process.env.MINIO_ENDPOINT || "http://localhost:9002",
      publicAppUrl: process.env.PUBLIC_APP_URL || process.env.APP_URL || "http://192.168.1.8:3000",
    },
  };
};
