/**
 * Web research fallback for caption metadata.
 *
 * Used only after the knowledge base and Jikan miss. Results are research CANDIDATES, not facts:
 * every value carries source="google_search", a low confidence (< MIN_FACT_CONFIDENCE, so
 * usableFact()/mergeFacts() never promote it) and the URL it came from. Parsing is deliberately
 * conservative: only labelled values ("Studio:", "Aired:", "Genres:") or "animated by X" in the
 * title/snippet of results whose title contains the queried work are used, conflicting values
 * drop the field, and copyright/title are never taken from search results.
 *
 * Uses the Google Custom Search JSON API (no HTML scraping). Configure with
 * GOOGLE_CUSTOM_SEARCH_API_KEY and GOOGLE_CUSTOM_SEARCH_CX. Without them the provider returns
 * status "not_configured" and makes no network call.
 */
import type { VerifiedFact, VerifiedFacts, CaptionEntityType } from "@mokusocial/shared";
import { normalizeTitle, isPlaceholder, isSingleWordTitle, MIN_FACT_CONFIDENCE } from "./facts";

export interface WebSearchItem { title: string; snippet: string; link: string; displayLink?: string }
export type WebSearchStatus = "ok" | "no_result" | "not_configured" | "error";
export interface WebSearchResponse { status: WebSearchStatus; items: WebSearchItem[]; reason?: string }

export interface WebSearchProvider {
  readonly name: string;
  isConfigured(): boolean;
  search(query: string, opts?: { timeoutMs?: number; num?: number }): Promise<WebSearchResponse>;
}

/** Provider that is explicitly unavailable. */
export class NullSearchProvider implements WebSearchProvider {
  readonly name = "none";
  constructor(private reason = "web search provider not configured") {}
  isConfigured() { return false; }
  async search(): Promise<WebSearchResponse> {
    return { status: "not_configured", items: [], reason: this.reason };
  }
}

export interface GoogleCustomSearchOptions {
  apiKey?: string;
  cx?: string;
  endpoint?: string;
  /** Defaults to the global fetch resolved at call time (so tests can mock it). */
  fetchImpl?: typeof fetch;
}

export const GOOGLE_CSE_ENDPOINT = "https://customsearch.googleapis.com/customsearch/v1";

export class GoogleCustomSearchProvider implements WebSearchProvider {
  readonly name = "google_custom_search";
  constructor(private opts: GoogleCustomSearchOptions = {}) {}

  // Read lazily so env changes / test overrides apply, and the key is never stored in module state.
  private creds() {
    const apiKey = (this.opts.apiKey ?? process.env.GOOGLE_CUSTOM_SEARCH_API_KEY ?? "").trim();
    const cx = (this.opts.cx ?? process.env.GOOGLE_CUSTOM_SEARCH_CX ?? "").trim();
    return { apiKey, cx };
  }

  isConfigured() {
    const { apiKey, cx } = this.creds();
    return !!apiKey && !!cx;
  }

  async search(query: string, { timeoutMs = 3000, num = 5 } = {}): Promise<WebSearchResponse> {
    const { apiKey, cx } = this.creds();
    if (!apiKey || !cx) {
      return { status: "not_configured", items: [], reason: "GOOGLE_CUSTOM_SEARCH_API_KEY / GOOGLE_CUSTOM_SEARCH_CX not set" };
    }
    const q = query.trim().slice(0, 200);
    if (!q) return { status: "no_result", items: [], reason: "empty query" };

    const url = new URL(this.opts.endpoint ?? GOOGLE_CSE_ENDPOINT);
    url.searchParams.set("key", apiKey);
    url.searchParams.set("cx", cx);
    url.searchParams.set("q", q);
    url.searchParams.set("num", String(Math.min(10, Math.max(1, num))));
    url.searchParams.set("safe", "active");

    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const doFetch = this.opts.fetchImpl ?? globalThis.fetch;
      const res = await doFetch(url.toString(), { signal: controller.signal });
      // Never include the URL (it carries the key) in reasons/logs.
      if (!res.ok) return { status: "error", items: [], reason: `HTTP ${res.status}` };
      const json = (await res.json()) as any;
      const items: WebSearchItem[] = (Array.isArray(json?.items) ? json.items : [])
        .map((it: any) => ({
          title: String(it?.title ?? ""),
          snippet: String(it?.snippet ?? ""),
          link: String(it?.link ?? ""),
          displayLink: it?.displayLink ? String(it.displayLink) : undefined,
        }))
        .filter((it: WebSearchItem) => it.title && /^https?:\/\//.test(it.link));
      return items.length ? { status: "ok", items } : { status: "no_result", items: [], reason: "no items" };
    } catch (err: any) {
      return { status: "error", items: [], reason: err?.name === "AbortError" ? "timeout" : "network error" };
    } finally {
      clearTimeout(t);
    }
  }
}

// ---------------------------------------------------------------------------
// Tiered queries + conservative parsing
// ---------------------------------------------------------------------------

/** Base confidence for a single-source research value; 2+ agreeing sources get a small bump.
 *  Both stay well below MIN_FACT_CONFIDENCE so research never counts as verified. */
export const RESEARCH_CONFIDENCE = 0.5;
export const RESEARCH_CONFIDENCE_CORROBORATED = 0.6;
if (RESEARCH_CONFIDENCE_CORROBORATED >= MIN_FACT_CONFIDENCE) throw new Error("research confidence must stay below MIN_FACT_CONFIDENCE");

function cleanQueryTitle(title: string): string {
  return title.replace(/["“”]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
}

/** Specific, quoted queries, most precise first. Free-form context is never used as a query. */
export function buildResearchQueries(title: string, entityType?: CaptionEntityType): string[] {
  const t = cleanQueryTitle(title);
  if (t.length < 2) return [];
  const anime = [`"${t}" anime studio aired genres`, `"${t}" anime site:myanimelist.net`];
  const film = [`"${t}" film animation studio release date`];
  return entityType === "film" ? [...film, ...anime] : [...anime, ...film];
}

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};
function toIsoDate(raw: string): string | undefined {
  const s = raw.replace(/\./g, "").replace(/,/g, "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;
  m = s.match(/^([A-Za-z]{3})[a-z]* (\d{1,2}) (\d{4})$/);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${MONTHS[m[1].toLowerCase()]}-${m[2].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`;
  return undefined;
}

// A studio name never contains a comma, but a genre list does ("Adventure, Drama, Fantasy"),
// so the two fields need different terminators. STOP also stops on a bare comma (studio lists
// are sometimes comma-separated from the next label, e.g. "Studios: P.A. Works, Aired: ...").
const STOP = String.raw`(?=\s*(?:[,;|·•\n]|\s-\s|Source:|Genres?:|Themes?:|Aired:|Premiered:|Status:|Producers?:|Licensors?:|Demographic:|Duration:|Rating:|Episodes?:|Type:|$))`;
const STOP_GENRE = String.raw`(?=\s*(?:[.;|·•\n]|\s-\s|Source:|Themes?:|Aired:|Premiered:|Status:|Producers?:|Licensors?:|Demographic:|Duration:|Rating:|Episodes?:|Type:|$))`;
const STUDIO_PATTERNS = [
  new RegExp(String.raw`\bStudios?\s*:\s*([A-Z0-9][A-Za-z0-9.&'’\- ]{1,40}?)${STOP}`),
  /\banimated by (?:the )?(?:studio )?([A-Z][A-Za-z0-9.&'’\-]+(?: [A-Z][A-Za-z0-9.&'’\-]+){0,3})/,
  /\banimation (?:is )?(?:produced )?by (?:studio )?([A-Z][A-Za-z0-9.&'’\-]+(?: [A-Z][A-Za-z0-9.&'’\-]+){0,3})/,
];
const RELEASE_PATTERNS = [
  /\b(?:Aired|Release date|Released|Premiere date)\s*:?\s*(?:on\s+)?([A-Z][a-z]{2,8}\.? \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2}|\d{1,2} [A-Z][a-z]{2,8} \d{4})/,
];
const PREMIERED_PATTERN = /\bPremiered\s*:\s*((?:Winter|Spring|Summer|Fall) \d{4})\b/;
const GENRE_PATTERN = new RegExp(String.raw`\bGenres?\s*:\s*([A-Za-z][A-Za-z ,\-/]{2,80}?)${STOP_GENRE}`);
const STATUS_PATTERN = /\bStatus\s*:\s*(Finished Airing|Currently Airing|Not yet aired)\b/i;
const STUDIO_REJECT = /^(none|none found|unknown|n\/a|add some|tba|tbd|the|a|an|studio|studios)$/i;
const RELEVANT = /\b(anime|film|movie|series|manga|studio|tv)\b/i;

/** Title of a result must contain the queried work (after normalization) to be considered. */
export function resultMatchesTitle(query: string, item: WebSearchItem): boolean {
  const q = normalizeTitle(cleanQueryTitle(query));
  if (q.length < 2) return false;
  if (isSingleWordTitle(q)) {
    // Common-word titles ("Another"): the result title must BE the work, optionally followed by a
    // site/type suffix after a separator ("Another (TV) - MyAnimeList", "Another | Anime-Planet").
    // "Another Eden", "One Another" or "Yet another anime" are rejected.
    const raw = item.title.normalize("NFKC").trim();
    const head = raw.split(/\s+[-|–:·]\s+|\s*\(/)[0] ?? "";
    return normalizeTitle(head) === q;
  }
  return ` ${normalizeTitle(item.title)} `.includes(` ${q} `);
}

interface FieldHit { value: string; key: string; url: string }

function extract(item: WebSearchItem) {
  const text = `${item.title} . ${item.snippet}`.replace(/\s+/g, " ");
  const out: { studio?: FieldHit; release?: FieldHit; genreStatus?: FieldHit } = {};

  for (const p of STUDIO_PATTERNS) {
    const v = text.match(p)?.[1]?.trim().replace(/[.,\s]+$/, "");
    if (v && v.length >= 2 && !STUDIO_REJECT.test(v) && !isPlaceholder(v)) {
      out.studio = { value: v, key: normalizeTitle(v), url: item.link };
      break;
    }
  }

  const rel = RELEASE_PATTERNS.map((p) => text.match(p)?.[1]).find(Boolean);
  const iso = rel ? toIsoDate(rel) : undefined;
  if (iso) out.release = { value: iso, key: iso, url: item.link };
  else {
    const prem = text.match(PREMIERED_PATTERN)?.[1];
    if (prem) out.release = { value: prem, key: prem.toLowerCase(), url: item.link };
  }

  const g = text.match(GENRE_PATTERN)?.[1];
  if (g) {
    const genres = g.split(/\s*[,/]\s*/).map((x) => x.trim())
      .filter((x) => x.length >= 3 && x.length <= 25 && /^[A-Za-z][A-Za-z \-]+$/.test(x))
      .slice(0, 4)
      .map((x) => x.replace(/\b\w/g, (c) => c.toUpperCase()));
    if (genres.length) {
      const status = text.match(STATUS_PATTERN)?.[1];
      const value = status ? `${genres.join(", ")} / ${status.replace(/\b\w/g, (c) => c.toUpperCase())}` : genres.join(", ");
      out.genreStatus = { value, key: normalizeTitle(genres.join(" ")), url: item.link };
    }
  }
  return out;
}

export interface ResearchEvidence { field: string; value: string; sourceUrl: string; resultTitle: string }
export interface ResearchCandidate {
  facts: VerifiedFacts;
  evidence: ResearchEvidence[];
  /** Fields dropped because results disagreed. */
  conflicts: string[];
  query: string;
}

/** Parses search items into a candidate. `onContinue(item)` lets the caller drop items whose field
 *  candidates are already known to conflict (used to skip lower tiers). Returns null when no field
 *  has enough evidence. */
export function parseResearchItems(
  title: string, items: WebSearchItem[], query = "", onContinue?: (items: WebSearchItem[]) => boolean,
): ResearchCandidate | null {
  const eligible = items.filter((it) => resultMatchesTitle(title, it) && RELEVANT.test(`${it.title} ${it.snippet}`));
  if (eligible.length && onContinue && !onContinue(eligible)) return null;
  const hits: Record<"studio" | "release" | "genreStatus", { hit: FieldHit; title: string }[]> = { studio: [], release: [], genreStatus: [] };
  for (const it of eligible) {
    const e = extract(it);
    for (const f of ["studio", "release", "genreStatus"] as const) if (e[f]) hits[f].push({ hit: e[f]!, title: it.title });
  }

  const facts: VerifiedFacts = {};
  const evidence: ResearchEvidence[] = [];
  const conflicts: string[] = [];
  for (const f of ["studio", "release", "genreStatus"] as const) {
    const list = hits[f];
    if (!list.length) continue;
    const distinct = new Set(list.map((h) => h.hit.key));
    if (distinct.size > 1) { conflicts.push(f); continue; }
    const first = list[0];
    const fact: VerifiedFact = {
      value: first.hit.value,
      source: "google_search",
      sourceUrl: first.hit.url,
      confidence: list.length >= 2 ? RESEARCH_CONFIDENCE_CORROBORATED : RESEARCH_CONFIDENCE,
    };
    facts[f] = fact;
    for (const h of list) evidence.push({ field: f, value: h.hit.value, sourceUrl: h.hit.url, resultTitle: h.title });
  }
  if (!facts.studio && !facts.release && !facts.genreStatus) return null;
  return { facts, evidence, conflicts, query };
}

export interface ResearchResult {
  provider: string;
  status: "found" | "no_result" | "not_configured" | "error" | "skipped";
  queries: string[];
  candidate?: ResearchCandidate;
  reason?: string;
}

/** Runs the tiered queries, stopping at the first tier that yields a candidate. */
export async function researchMetadata(
  provider: WebSearchProvider, title: string,
  opts: { entityType?: CaptionEntityType; timeoutMs?: number } = {},
): Promise<ResearchResult> {
  const queries = buildResearchQueries(title, opts.entityType);
  if (!queries.length) return { provider: provider.name, status: "skipped", queries: [], reason: "no usable title" };
  if (!provider.isConfigured()) {
    const r = await provider.search(queries[0]);
    return { provider: provider.name, status: "not_configured", queries: [], reason: r.reason ?? "not configured" };
  }
  const tried: string[] = [];
  let lastReason: string | undefined;
  const conflicts: string[] = [];
  // Remember which fields a previous tier already proved contradictory: a lower tier must then agree
  // on every non-empty field to be trustworthy, otherwise it is dropped instead of overriding.
  const seen = new Map<string, { value: string; key: string } | "CONFLICT">();
  const accept = (items: WebSearchItem[]): boolean => {
    const keys = new Map<string, Set<string>>();
    for (const it of items) {
      const e = extract(it);
      for (const f of ["studio", "release", "genreStatus"] as const) if (e[f]) {
        if (!keys.has(f)) keys.set(f, new Set());
        keys.get(f)!.add(e[f]!.key);
      }
    }
    let ok = true;
    for (const [f, set] of keys) {
      const prev = seen.get(f);
      if (prev === "CONFLICT") { ok = false; break; }
      if (!prev) {
        if (set.size > 1) { seen.set(f, "CONFLICT"); conflicts.push(f); }
        else seen.set(f, { value: "", key: [...set][0] });
      } else if (set.size > 1 || !set.has(prev.key)) { ok = false; break; }
    }
    return ok;
  };
  for (const q of queries) {
    tried.push(q);
    const r = await provider.search(q, { timeoutMs: opts.timeoutMs });
    if (r.status === "error" || r.status === "not_configured") {
      return { provider: provider.name, status: r.status, queries: tried, reason: r.reason };
    }
    lastReason = r.reason;
    const candidate = parseResearchItems(title, r.items, q, accept);
    if (candidate) return { provider: provider.name, status: "found", queries: tried, candidate };
  }
  return { provider: provider.name, status: "no_result", queries: tried, reason: lastReason ?? "insufficient evidence" };
}
