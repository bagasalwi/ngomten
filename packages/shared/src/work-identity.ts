import { z } from "zod";

/**
 * Identitas (the caption panel's first card): what the content is about. The kind is the caption
 * engine's entity type (caption-engine/work-kinds.ts): a work (anime, film, series, music, game),
 * a person, an event or a general topic. Season / format only means something for anime, film and
 * series; the other kinds drop it.
 */
export const WORK_IDENTITY_TYPES = ["anime", "film", "series", "music", "game", "person", "event", "general"] as const;
export type WorkIdentityType = (typeof WORK_IDENTITY_TYPES)[number];
/** Kinds that have seasons, OVAs or movies. */
export const SEASON_IDENTITY_TYPES: readonly WorkIdentityType[] = ["anime", "film", "series"];
export const isWorkIdentityType = (value: unknown): value is WorkIdentityType => WORK_IDENTITY_TYPES.includes(value as WorkIdentityType);

export const WorkIdentitySchema = z.object({
  title: z.string().trim().max(512).default(""),
  entityType: z.enum(WORK_IDENTITY_TYPES).default("anime"),
  season: z.enum(["", "Season 1", "Season 2", "Season 3", "Season 4", "OVA", "Movie", "Short Anime"]).default(""),
}).transform(value => ({ ...value, season: !SEASON_IDENTITY_TYPES.includes(value.entityType) || !value.title ? "" : value.season }));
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
  const kind: WorkIdentityType = isWorkIdentityType(entityType) ? entityType : "anime";
  const parsed = WorkIdentitySchema.safeParse({ title: get("title"), entityType: kind, season });
  return parsed.success ? parsed.data : { title: get("title"), entityType: kind, season: "" };
}
