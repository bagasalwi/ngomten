/**
 * "Topik ramai" in Draft sumber: what many sources are writing about right now. Looser than
 * "the same story" (source-drafts-group.ts): different headlines on one subject (BioWare closing,
 * the leaked Mass Effect trailer, the Mass Effect TV show) form one topic. Two headlines are linked
 * when they share two distinctive words; a word that is common in the sources' usual headlines
 * (the baseline: the 12 days before) counts half, everyday words not at all. A topic covered by
 * three or more sources in the last 48 hours is "ramai". Tuned on 903 real drafts (24 Oct 2026).
 */
import { draftTokens } from "./source-drafts-group";

/** Words headlines use for anything; on their own they say nothing about the subject. */
const GENERIC = new Set(`still find time times make made making before after these never again gives give face size turns turn lets see
seen working work players player fans fan people adds add share return returns former says said say play plays free day days week weeks
year years hours now next final series gaming pre really could might big top good know want need look looks ever every worst back takes
take using used use first last old until within amid ahead despite against way ways report reports reportedly dev devs developer developers studio studios million billion data
online store sales director leaked leak leaks boss war wars cost china market media selling sell sold legacy universe music podcast
edition editions available definitive deluxe version exclusive console consoles launch launches launched coming out today tomorrow
yesterday hari ini kini akan bisa jadi baru resmi harga cara terbaik gratis klaim segera dapat semua lagi sudah tahun bulan minggu
2024 2025 2026 2027`.split(/\s+/).filter(Boolean));

const stem = (word: string) => (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);

/** A headline's subject words (distinctive words, a plural "s" dropped). */
export function topicTokens(title: string | null | undefined): Set<string> {
  return new Set([...draftTokens(title)].map(stem));
}

export interface TopicDraft { id: string; monitorId: string; source: string; title: string | null; url: string | null; at: Date; status: string; duplicateOf: string | null }

export interface DraftTopic {
  /** A short name from the words most sources share ("Mass Effect · BioWare"). */
  label: string;
  /** Different sources (feeds) and headlines in the last 48 hours. */
  sources: number;
  articles: number;
  latestAt: Date;
  /** The draft "Bedah" starts from: still in the inbox, from the most covered story, newest. */
  leadId: string;
  /** Every draft of the topic, newest first. */
  drafts: TopicDraft[];
}

export interface TopicOptions { now?: Date; windowMs?: number; baselineMs?: number; minSources?: number; limit?: number }

/**
 * The topics many sources cover: `drafts` are the workspace's drafts of the last two weeks (any
 * status, so a story already made into content still counts as coverage). Only topics with a draft
 * still in the inbox are returned, most sources first.
 */
export function findDraftTopics(drafts: TopicDraft[], options: TopicOptions = {}): DraftTopic[] {
  const now = (options.now ?? new Date()).getTime();
  const windowMs = options.windowMs ?? 48 * 3_600_000;
  const baselineMs = options.baselineMs ?? 12 * 24 * 3_600_000;
  const minSources = options.minSources ?? 3;

  const recent = drafts.filter((draft) => now - draft.at.getTime() < windowMs);
  // How often each word shows up in an ordinary 48 hours (the days before the window).
  const usual = new Map<string, number>();
  for (const draft of drafts) {
    const age = now - draft.at.getTime();
    if (age < windowMs || age >= windowMs + baselineMs) continue;
    for (const token of topicTokens(draft.title)) usual.set(token, (usual.get(token) ?? 0) + windowMs / baselineMs);
  }
  const weight = (token: string) => (GENERIC.has(token) ? 0 : (usual.get(token) ?? 0) >= 1.5 ? 0.5 : 1);

  const tokens = recent.map((draft) => topicTokens(draft.title));
  const parent = recent.map((_, index) => index);
  const root = (index: number): number => (parent[index] === index ? index : (parent[index] = root(parent[index])));
  const byId = new Map(recent.map((draft, index) => [draft.id, index]));
  for (let a = 0; a < recent.length; a++) {
    // A draft grouped as the same story belongs with its first draft.
    const lead = recent[a].duplicateOf ? byId.get(recent[a].duplicateOf!) : undefined;
    if (lead !== undefined) parent[root(a)] = root(lead);
    for (let b = a + 1; b < recent.length; b++) {
      let shared = 0;
      for (const token of tokens[a]) if (tokens[b].has(token)) shared += weight(token);
      if (shared >= 2) parent[root(a)] = root(b);
    }
  }

  const groups = new Map<number, number[]>();
  recent.forEach((_, index) => groups.set(root(index), [...(groups.get(root(index)) ?? []), index]));
  const topics: DraftTopic[] = [];
  for (const members of groups.values()) {
    const sources = new Set(members.map((index) => recent[index].monitorId)).size;
    const inbox = members.filter((index) => recent[index].status === "inbox");
    if (sources < minSources || !inbox.length) continue;
    const newest = [...members].sort((a, b) => recent[b].at.getTime() - recent[a].at.getTime()).map((index) => recent[index]);
    topics.push({
      label: topicLabel(members.map((index) => recent[index]), members.map((index) => tokens[index]), weight),
      sources, articles: members.length, latestAt: newest[0].at,
      leadId: leadOf(inbox.map((index) => recent[index]), recent).id,
      drafts: newest,
    });
  }
  return topics.sort((a, b) => b.sources - a.sources || b.articles - a.articles || b.latestAt.getTime() - a.latestAt.getTime()).slice(0, options.limit ?? 6);
}

/** The inbox draft to Bedah: a story's first draft (the row people see) covered by the most sources, with a link, newest. */
function leadOf(inbox: TopicDraft[], recent: TopicDraft[]): TopicDraft {
  const rank = (draft: TopicDraft) => [draft.duplicateOf ? 0 : 1, recent.filter((other) => other.duplicateOf === draft.id).length, draft.url ? 1 : 0, draft.at.getTime()];
  return [...inbox].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const differs = x.findIndex((value, index) => value !== y[index]);
    return differs < 0 ? 0 : y[differs] - x[differs];
  })[0];
}

/** A headline word without a possessive or trailing punctuation ("BioWare’s" → "BioWare"). */
const clean = (word: string) => word.replace(/[’']s$/i, "").replace(/[’'.-]+$/, "");

/**
 * The topic's name: runs of its key words as headlines write them ("Mass Effect", "Call of Duty
 * Modern Warfare"), the two shared by most sources. Key words are those in at least half the
 * sources' headlines (at least two).
 */
function topicLabel(drafts: TopicDraft[], tokens: Set<string>[], weight: (token: string) => number): string {
  const sourcesOf = new Map<string, Set<string>>();
  drafts.forEach((draft, index) => { for (const token of tokens[index]) if (weight(token) > 0) sourcesOf.set(token, (sourcesOf.get(token) ?? new Set()).add(draft.monitorId)); });
  const total = new Set(drafts.map((draft) => draft.monitorId)).size;
  const keys = new Set([...sourcesOf].filter(([, sources]) => sources.size >= Math.max(2, Math.ceil(total / 2))).map(([token]) => token));
  if (!keys.size) {
    const best = [...sourcesOf].sort((a, b) => b[1].size - a[1].size)[0];
    if (best) keys.add(best[0]);
  }
  // A hyphenated word ("Half-Life") is a key word when one of its parts is.
  const parts = (word: string) => clean(word).toLowerCase().split("-").filter(Boolean).map(stem);
  const isKey = (word: string) => parts(word).some((part) => keys.has(part));

  // Runs of key words in each headline; short words may sit inside a run ("Call of Duty").
  type Phrase = { texts: Map<string, number>; sources: Set<string>; tokens: Set<string>; lower: number; place: number; uses: number };
  const phrases = new Map<string, Phrase>();
  for (const draft of drafts) {
    const words = (draft.title || "").replace(/&[#\w]+;/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}’'.-]*/gu) || [];
    let run: string[] = [];
    let start = 0;
    const flush = () => {
      while (run.length && !isKey(run[run.length - 1])) run.pop();
      if (run.length) {
        const runTokens = new Set(run.flatMap(parts).filter((part) => keys.has(part)));
        const key = [...runTokens].sort().join(" ");
        const entry = phrases.get(key) ?? { texts: new Map(), sources: new Set(), tokens: runTokens, lower: 0, place: 0, uses: 0 };
        const text = run.map(clean).join(" ");
        entry.texts.set(text, (entry.texts.get(text) ?? 0) + 1);
        // A name is never written in lower case ("…to find a buyer"); "iPhone" still is one.
        if (/^\p{Ll}/u.test(text) && !/^\p{Ll}+\p{Lu}/u.test(text)) entry.lower++;
        // Where in the headline: the subject tends to come first ("Capcom confirms a data breach").
        entry.place += start / Math.max(1, words.length);
        entry.uses++;
        phrases.set(key, entry);
      }
      run = [];
    };
    for (const [index, word] of words.entries()) {
      if (isKey(word)) { if (!run.length) start = index; run.push(word); }
      else if (run.length && clean(word).length <= 3 && !/\d/.test(word)) run.push(word);
      else flush();
    }
    flush();
  }
  const textOf = (phrase: Phrase) => [...phrase.texts].sort((a, b) => b[1] - a[1])[0][0];
  const named = (phrase: Phrase) => Number(phrase.lower === 0);
  const within = (small: Phrase, big: Phrase) => [...small.tokens].every((token) => big.tokens.has(token));
  // A phrase's reach: the sources whose headlines have all its words, in a run or not ("Arkane" in "Arkane has until…").
  for (const phrase of phrases.values()) drafts.forEach((draft, index) => { if ([...phrase.tokens].every((token) => tokens[index].has(token))) phrase.sources.add(draft.monitorId); });
  const ranked = [...phrases.values()].sort((a, b) => b.sources.size - a.sources.size || named(b) - named(a) || a.place / a.uses - b.place / b.uses || b.tokens.size - a.tokens.size);
  // A name leads when nearly as many sources use it ("Arkane", not "buyer").
  const name = ranked.find((phrase) => named(phrase) && phrase.sources.size >= (ranked[0]?.sources.size ?? 0) * 0.75);
  if (name) ranked.splice(ranked.indexOf(name), 1), ranked.unshift(name);
  let picked: Phrase[] = [];
  for (const phrase of ranked) {
    if (picked.some((other) => within(phrase, other))) continue;
    // The longer name when most headlines write it out ("Call of Duty Modern Warfare" over "Call of Duty").
    const shorter = picked.filter((other) => within(other, phrase));
    if (shorter.length) {
      if (named(phrase) && shorter.every((other) => phrase.uses >= (phrase.uses + other.uses) * 0.75)) picked = [...picked.filter((other) => !shorter.includes(other)), phrase];
      continue;
    }
    // A second phrase only for another name nearly as many sources use ("Mass Effect · BioWare", not "… · Boy").
    if (picked.length >= 2 || (picked.length && (phrase.sources.size < Math.max(3, picked[0].sources.size * 0.75) || !named(phrase)))) continue;
    picked.push(phrase);
  }
  picked.sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
  if (picked.length > 1 && textOf(picked[0]).length + textOf(picked[1]).length > 36) picked = picked.slice(0, 1);
  const label = picked.map((phrase) => textOf(phrase).replace(/^\p{Ll}(?!.*\p{Lu})/u, (letter) => letter.toUpperCase())).join(" · ");
  return label || (drafts[0]?.title ?? "").slice(0, 60);
}
