/**
 * "The same story" among Draft sumber items: the same news from several sites (often in English
 * and Indonesian). Titles are compared as sets of distinctive words; words every gaming or anime
 * headline has ("trailer", "update", "switch", months, small numbers) are left out, so two
 * different trailers do not look alike. Tuned on 518 real drafts (22 Oct 2026).
 */
const STOP = new Set(`the and for with from that this your you are was were has have had will would can could into over after about what
when where which who how why its not but all new now out more most than then them they their there here just also first one two get got
gets been being our off his her him she he we us vs via yang dan untuk dengan dari ini itu ada akan bisa jadi juga pada oleh dalam
karena atau tak tidak sudah masih lebih baru kini saat agar bagi para kami kita mereka resmi rilis anime reveals revealed reveal visual
trailer cast main additional announces announced announce guide deals deal best sale update patch game games switch ps5 ps4 xbox steam
episode dub season code codes redeem daftar terbaru januari februari maret april mei juni juli agustus september oktober november
desember january february march june july august october december live official review feature coming launch release releases date
details detailed theme song`.split(/\s+/).filter(Boolean));

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—" };
const decode = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
  if (code[0] === "#") { const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : entity; }
  return ENTITIES[code.toLowerCase()] ?? entity;
});

/** Distinctive words of a title: lower case, 3+ letters (numbers from 3 digits: "2077", "2027"). */
export function draftTokens(title: string | null | undefined): Set<string> {
  const words = decode(title || "").toLowerCase().replace(/[’'`]s\b/g, "").match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(words.filter((word) => word.length >= 3 && !STOP.has(word)));
}

/** Three shared words covering 60% of the shorter title, or five covering half of it. */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  const cover = shared / Math.max(1, Math.min(a.size, b.size));
  return (shared >= 3 && cover >= 0.6) || (shared >= 5 && cover >= 0.5);
}

export interface DraftForGrouping { id: string; title: string | null; at: Date; duplicateOf: string | null }

/** Each draft's group: null for the first of a story (the oldest), else that first draft's id. Within 48 h. */
export function groupDrafts(drafts: DraftForGrouping[], windowMs = 48 * 3_600_000): Map<string, string | null> {
  const sorted = [...drafts].sort((a, b) => a.at.getTime() - b.at.getTime());
  const leads: Array<{ id: string; tokens: Set<string>; at: number }> = [];
  const result = new Map<string, string | null>();
  for (const draft of sorted) {
    const tokens = draftTokens(draft.title);
    const lead = leads.find((candidate) => draft.at.getTime() - candidate.at <= windowMs && sameStory(tokens, candidate.tokens));
    if (lead) result.set(draft.id, lead.id);
    else { result.set(draft.id, null); leads.push({ id: draft.id, tokens, at: draft.at.getTime() }); }
  }
  return result;
}
