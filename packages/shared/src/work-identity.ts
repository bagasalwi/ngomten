import { z } from "zod";

export const WorkIdentitySchema = z.object({
  title: z.string().trim().max(512).default(""),
  entityType: z.enum(["anime", "film", "general"]).default("anime"),
  season: z.enum(["", "Season 1", "Season 2", "Season 3", "Season 4", "OVA", "Movie", "Short Anime"]).default(""),
}).transform(value => ({ ...value, season: value.entityType === "general" || !value.title ? "" : value.season }));
export type WorkIdentity = z.infer<typeof WorkIdentitySchema>;
export const WORK_IDENTITY_KEYS = ["title", "entity_type", "genre_status", "format"];

export function workIdentityValues(identity: WorkIdentity): Record<string, string> {
  if (!identity.title) return {};
  return {
    title: identity.title, entity_type: identity.entityType,
    ...(identity.season ? { genre_status: identity.season } : {}),
    ...(identity.season === "Short Anime" ? { format: "short_anime" } : {}),
  };
}

export function workIdentityFromMetadata(rows: Array<{key: string; value: string; sourceName?: string | null; confidence?: number | null; verifiedAt?: unknown; createdAt?: string | Date | null}>): WorkIdentity {
  const sorted = [...rows].filter(row => row.verifiedAt || Number(row.confidence) >= .9)
    .sort((a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0));
  const get = (key: string) => sorted.find(row => row.key === key)?.value || "";
  const entityType = get("entity_type");
  const season = get("format") === "short_anime" ? "Short Anime" : get("genre_status");
  const parsed = WorkIdentitySchema.safeParse({ title: get("title"), entityType: ["anime", "film", "general"].includes(entityType) ? entityType : "anime", season });
  return parsed.success ? parsed.data : { title: get("title"), entityType: entityType === "film" ? "film" : entityType === "general" ? "general" : "anime", season: "" };
}
