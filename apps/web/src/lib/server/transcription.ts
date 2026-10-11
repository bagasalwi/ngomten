import type { StoredTranscriptionConfig } from "@mokusocial/database";

/** Pick only known fields from a settings request body; the key is only replaced when a new one is typed. */
export function transcriptionUpdateFromBody(body: Record<string, unknown>): Partial<StoredTranscriptionConfig> {
  const update: Partial<StoredTranscriptionConfig> = {};
  for (const key of ["provider", "apiBaseUrl", "model", "localModel", "language"] as const) {
    if (body[key] !== undefined && body[key] !== null) (update as any)[key] = String(body[key]).trim();
  }
  if (typeof body.apiKey === "string" && body.apiKey.trim()) update.apiKey = body.apiKey.trim();
  return update;
}

/** Public shape of a transcripts row for the editor. */
export function publicTranscript(row: Record<string, any>) {
  return {
    id: row.id,
    assetId: row.assetId ?? null,
    kind: row.kind,
    status: row.status,
    language: row.language ?? null,
    provider: row.provider ?? null,
    model: row.model ?? null,
    lines: Array.isArray(row.lines) ? row.lines : [],
    details: row.details ?? null,
    error: row.error ?? null,
    updatedAt: row.updatedAt,
  };
}
