import { eq } from "drizzle-orm";
import { db } from "./client";
import { appSettings } from "./schema";
import {
  DEFAULT_TRANSCRIPTION_CONFIG,
  TRANSCRIPTION_SETTINGS_KEY,
  mergeTranscriptionConfig,
  normalizeTranscriptionConfig,
  validateTranscriptionConfig,
  type StoredTranscriptionConfig,
} from "./transcription-config";

export async function getTranscriptionConfig(): Promise<StoredTranscriptionConfig> {
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, TRANSCRIPTION_SETTINGS_KEY)).limit(1);
    if (row?.value) return normalizeTranscriptionConfig(row.value as Partial<StoredTranscriptionConfig>);
  } catch (err) {
    console.warn("[getTranscriptionConfig] Failed to query app_settings, falling back:", err);
  }
  return { ...DEFAULT_TRANSCRIPTION_CONFIG };
}

export async function saveTranscriptionConfig(update: Partial<StoredTranscriptionConfig>): Promise<StoredTranscriptionConfig> {
  const current = await getTranscriptionConfig();
  const updated = mergeTranscriptionConfig(current, update);
  const validationError = validateTranscriptionConfig(updated);
  if (validationError) throw new Error(validationError);

  const values = { value: updated, description: "Audio transcription (auto subtitles)", updatedAt: new Date() };
  const [existing] = await db.select({ key: appSettings.key }).from(appSettings).where(eq(appSettings.key, TRANSCRIPTION_SETTINGS_KEY)).limit(1);
  if (existing) await db.update(appSettings).set(values).where(eq(appSettings.key, TRANSCRIPTION_SETTINGS_KEY));
  else await db.insert(appSettings).values({ key: TRANSCRIPTION_SETTINGS_KEY, ...values });
  return updated;
}
