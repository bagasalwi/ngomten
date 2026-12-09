/**
 * AniList (https://anilist.co): its official public GraphQL API, no key. "Rilis minggu ini" reads
 * the anime airing in one week from it; nothing else calls it.
 *
 * Rate limit: AniList allows 90 requests a minute (30 while degraded). One run sends one query and
 * fetches its pages one after another with a pause between them, at most ANILIST_MAX_PAGES pages,
 * and waits once for a 429's Retry-After before giving up. Cover images come only from AniList's
 * image host (s4.anilist.co), through the SSRF-guarded fetchImage.
 */
import { fetchImage } from "./article";
import type { MonitorFetchDeps } from "./monitors";

export const ANILIST_API = "https://graphql.anilist.co";
export const ANILIST_USER_AGENT = "Ngomten/1.0 (+https://github.com/bagasalwi/ngomten; rilis minggu ini)";
export const ANILIST_PER_PAGE = 50;
/** 8 pages × 50 = 400 episodes; a busy week has about 250 (most of them Chinese and kids' shows). */
export const ANILIST_MAX_PAGES = 8;
export const ANILIST_PAGE_GAP_MS = 1_000;
const ANILIST_TIMEOUT_MS = 20_000;
/** Longest Retry-After a run waits for once (AniList sends 60 s); beyond it the run fails and retries later. */
const ANILIST_MAX_RETRY_WAIT_S = 65;

export const AIRING_QUERY = `query ($page: Int, $perPage: Int, $from: Int, $to: Int) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage hasNextPage }
    airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) {
      id
      airingAt
      episode
      media {
        id
        siteUrl
        title { romaji english native }
        format
        status
        episodes
        duration
        isAdult
        popularity
        averageScore
        countryOfOrigin
        genres
        season
        seasonYear
        coverImage { extraLarge large color }
        studios(isMain: true) { nodes { name } }
        relations { edges { relationType } }
      }
    }
  }
}`;

/** One anime as Ngomten uses it (AniList's media, trimmed and checked). */
export interface AnimeInfo {
  id: number;
  url: string;
  titleRomaji: string;
  titleEnglish: string;
  titleNative: string;
  /** TV, TV_SHORT, ONA, MOVIE, SPECIAL, OVA, MUSIC… */
  format: string;
  status: string;
  /** Total episodes when announced. */
  episodes: number | null;
  isAdult: boolean;
  popularity: number;
  averageScore: number | null;
  /** JP, CN, KR… */
  country: string;
  genres: string[];
  /** The main studio ("" when AniList lists none). */
  studio: string;
  /** Largest cover on AniList's image host ("" when missing or elsewhere). */
  coverUrl: string;
  coverColor: string;
  /** Has a PREQUEL relation: a later season or a continuation. */
  isSequel: boolean;
}

export interface AiringEpisode {
  /** Unix seconds. */
  airingAt: number;
  episode: number;
  media: AnimeInfo;
}

/** An anime's airing in the week: its first episode time and every episode number in it. */
export interface WeeklyShow {
  media: AnimeInfo;
  airingAt: number;
  episodes: number[];
}

export class AniListError extends Error {}

const str = (value: unknown, max = 300) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const int = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);

/** AniList's own image host: s4.anilist.co and its numbered siblings, https only. */
export function isAnilistImageUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && /^s\d+\.anilist\.co$/i.test(url.hostname) && !url.username && !url.password && (url.port === "" || url.port === "443");
  } catch {
    return false;
  }
}

export function parseAnimeMedia(raw: any): AnimeInfo | null {
  const id = int(raw?.id);
  const romaji = str(raw?.title?.romaji);
  const english = str(raw?.title?.english);
  if (!id || id <= 0 || (!romaji && !english)) return null;
  const cover = [raw?.coverImage?.extraLarge, raw?.coverImage?.large].find(isAnilistImageUrl) as string | undefined;
  const site = str(raw?.siteUrl, 200);
  const relations: any[] = Array.isArray(raw?.relations?.edges) ? raw.relations.edges : [];
  const studios: any[] = Array.isArray(raw?.studios?.nodes) ? raw.studios.nodes : [];
  return {
    id,
    url: /^https:\/\/anilist\.co\//.test(site) ? site : `https://anilist.co/anime/${id}`,
    titleRomaji: romaji,
    titleEnglish: english,
    titleNative: str(raw?.title?.native),
    format: str(raw?.format, 20),
    status: str(raw?.status, 30),
    episodes: int(raw?.episodes),
    // Unknown counts as adult: such a show is never put on a page.
    isAdult: raw?.isAdult !== false,
    popularity: int(raw?.popularity) ?? 0,
    averageScore: int(raw?.averageScore),
    country: str(raw?.countryOfOrigin, 4),
    genres: (Array.isArray(raw?.genres) ? raw.genres : []).map((genre: unknown) => str(genre, 40)).filter(Boolean).slice(0, 6),
    studio: str(studios.map((node) => node?.name).find((name) => typeof name === "string" && name.trim()), 80),
    coverUrl: cover || "",
    coverColor: /^#[0-9a-f]{6}$/i.test(str(raw?.coverImage?.color, 7)) ? str(raw.coverImage.color, 7) : "",
    isSequel: relations.some((edge) => edge?.relationType === "PREQUEL"),
  };
}

/** One page of the airing query: its episodes (broken entries dropped) and whether more follow. */
export function parseAiringPage(payload: any): { episodes: AiringEpisode[]; hasNextPage: boolean } {
  if (Array.isArray(payload?.errors) && payload.errors.length) {
    throw new AniListError(`AniList menolak permintaan: ${str(payload.errors[0]?.message, 200) || "galat tidak dikenal"}.`);
  }
  const page = payload?.data?.Page;
  if (!page || !Array.isArray(page.airingSchedules)) throw new AniListError("Jawaban AniList tidak dikenali.");
  const episodes: AiringEpisode[] = [];
  for (const entry of page.airingSchedules) {
    const airingAt = int(entry?.airingAt);
    const media = parseAnimeMedia(entry?.media);
    if (!airingAt || !media) continue;
    episodes.push({ airingAt, episode: int(entry?.episode) ?? 0, media });
  }
  return { episodes, hasNextPage: page.pageInfo?.hasNextPage === true };
}

export interface AniListFetchDeps {
  fetch: typeof fetch;
  /** Pause between pages and before a retry; tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Every episode airing in [from, to): one paginated query, pages fetched in turn. `to` is
 * exclusive; AniList's bounds are strict, so the query asks for airingAt > from − 1 and < to.
 */
export async function fetchAiringWeek(window: { from: Date; to: Date }, deps: AniListFetchDeps): Promise<AiringEpisode[]> {
  const sleep = deps.sleep ?? wait;
  const from = Math.floor(window.from.getTime() / 1000) - 1;
  const to = Math.floor(window.to.getTime() / 1000);
  const all: AiringEpisode[] = [];
  let retried = false;
  for (let page = 1; page <= ANILIST_MAX_PAGES; page++) {
    if (page > 1) await sleep(ANILIST_PAGE_GAP_MS);
    const response = await deps.fetch(ANILIST_API, {
      method: "POST",
      signal: AbortSignal.timeout(ANILIST_TIMEOUT_MS),
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": ANILIST_USER_AGENT },
      body: JSON.stringify({ query: AIRING_QUERY, variables: { page, perPage: ANILIST_PER_PAGE, from, to } }),
    });
    if (response.status === 429) {
      const after = Number(response.headers.get("retry-after") || 60);
      if (retried || !Number.isFinite(after) || after > ANILIST_MAX_RETRY_WAIT_S) throw new AniListError("AniList sedang membatasi permintaan (429). Dicoba lagi nanti.");
      retried = true;
      await sleep(Math.max(1, after) * 1000);
      page--;
      continue;
    }
    if (!response.ok) throw new AniListError(`AniList merespons ${response.status}.`);
    const parsed = parseAiringPage(await response.json().catch(() => null));
    all.push(...parsed.episodes);
    if (!parsed.hasNextPage) break;
  }
  return all;
}

/** One entry per anime, in airing order: the first episode's time and all its episode numbers. */
export function groupShows(episodes: AiringEpisode[]): WeeklyShow[] {
  const byMedia = new Map<number, WeeklyShow>();
  for (const entry of [...episodes].sort((a, b) => a.airingAt - b.airingAt || a.episode - b.episode)) {
    const show = byMedia.get(entry.media.id);
    if (!show) byMedia.set(entry.media.id, { media: entry.media, airingAt: entry.airingAt, episodes: [entry.episode] });
    else if (!show.episodes.includes(entry.episode)) show.episodes.push(entry.episode);
  }
  return [...byMedia.values()];
}

export const WEEKLY_SHOW_FORMATS = ["TV", "ONA"] as const;

export interface ShowSelection {
  /** How many anime the carousel gets. */
  maxItems: number;
  /** Leave out later seasons and continuations (shows with a prequel). */
  skipSequels?: boolean;
}

/**
 * The week's anime for the carousel: TV and ONA series only, never adult ones, optionally without
 * sequels; the `maxItems` most popular on AniList, then in airing order (the carousel reads as a
 * schedule, Senin to Minggu).
 */
export function selectShows(shows: WeeklyShow[], selection: ShowSelection): WeeklyShow[] {
  const max = Math.max(0, Math.floor(selection.maxItems));
  return shows
    .filter((show) => !show.media.isAdult && (WEEKLY_SHOW_FORMATS as readonly string[]).includes(show.media.format))
    .filter((show) => !selection.skipSequels || !show.media.isSequel)
    .sort((a, b) => b.media.popularity - a.media.popularity || a.airingAt - b.airingAt || a.media.id - b.media.id)
    .slice(0, max)
    .sort((a, b) => a.airingAt - b.airingAt || a.media.id - b.media.id);
}

/** The title a page shows: romaji or English as the workspace prefers, the other one as fallback. */
export function showTitle(media: Pick<AnimeInfo, "titleRomaji" | "titleEnglish">, language: "romaji" | "english" = "romaji"): string {
  return language === "english" ? media.titleEnglish || media.titleRomaji : media.titleRomaji || media.titleEnglish;
}

/**
 * A cover from AniList's image host, through the SSRF-guarded fetchImage: every request (redirects
 * too) must stay on s4.anilist.co, so a changed or poisoned URL can never point the worker elsewhere.
 */
export async function fetchAnilistCover(url: string, deps: MonitorFetchDeps): Promise<{ bytes: Uint8Array; mimeType: string; url: string }> {
  if (!isAnilistImageUrl(url)) throw new AniListError("Gambar bukan dari AniList.");
  const guarded = ((input: RequestInfo | URL, init?: RequestInit) => {
    const target = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!isAnilistImageUrl(target)) return Promise.reject(new AniListError("Gambar dialihkan ke luar AniList."));
    return deps.fetch(target, init);
  }) as typeof fetch;
  return fetchImage(url, { ...deps, fetch: guarded });
}
