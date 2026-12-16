import type { StructuredCaption } from "@ngomten/shared";
import { CONTENT_TYPE_IDS, type ContentTypeId } from "./content-types";
import { renderStructuredCaption } from "./render";
import { appTimeZone, timeZoneOffsetMinutes, toWallTime } from "@ngomten/shared/src/timezone";

/**
 * Editorial policy for captions (Bagas, 7 Nov 2026): a caption reads like the media's own content,
 * never like a report about someone's post. It does not name the uploader's account (no @handle, no
 * "akun X"), does not talk about the upload ("unggahan", "diunggah"), does not retell the replies
 * ("di kolom balasan") and does not give the post's date. Each ban is on for every Tipe konten by
 * default and can be switched off per type on Profil caption (stored in caption_rules:<workspace>).
 *
 * Pure (no network, no Node APIs): the editor imports the labels, the worker and the engine the
 * checks. After generation a violating option is written again (the violations named in the
 * prompt, at most EDITORIAL_MAX_RETRIES times); what still violates is taken out sentence by
 * sentence, and what happened is kept with the option (EditorialVariantRecord).
 */

export type EditorialRuleId = "handle" | "account" | "upload" | "replies" | "postDate";

export interface EditorialRuleInfo {
  id: EditorialRuleId;
  /** Short name on Profil caption. */
  label: string;
  /** One line under it: what counts. */
  hint: string;
  /** The line the AI gets. */
  prompt: string;
}

export const EDITORIAL_RULES: readonly EditorialRuleInfo[] = [
  {
    id: "handle", label: "Menyebut @akun", hint: "Nama akun dengan @, mis. @animezone.",
    prompt: "Jangan menyebut akun mana pun dengan tanda @ (mis. @namaakun), termasuk akun asal videonya.",
  },
  {
    id: "account", label: "\"Akun X\" / \"akun Twitter\"", hint: "Menyebut akun pengunggah: akun X, akun Twitter, akun @….",
    prompt: "Jangan menulis \"akun X\", \"akun Twitter\", atau \"akun @…\", dan jangan menceritakan siapa yang memposting konten ini.",
  },
  {
    id: "upload", label: "Unggahan / pengunggah", hint: "Kata unggahan, mengunggah, diunggah, pengunggah, upload.",
    prompt: "Jangan memakai kata \"unggahan\", \"mengunggah\", \"diunggah\", \"pengunggah\", atau \"upload\": ceritakan isi kontennya, bukan postingannya.",
  },
  {
    id: "replies", label: "Isi kolom balasan", hint: "Kolom balasan, di balasan, replies, dan tafsiran pengunggah di sana.",
    prompt: "Jangan menceritakan isi kolom balasan post sumber (\"di kolom balasan\", \"replies\") atau jawaban pengunggah di sana; pakai balasan hanya untuk memeriksa fakta.",
  },
  {
    id: "postDate", label: "Tanggal post", hint: "Tanggal post sumber, mis. \"pada 21 Oktober 2026\" atau \"(21/10)\".",
    prompt: "Jangan menyebut tanggal post sumber atau kapan konten itu diposting.",
  },
];

export const EDITORIAL_RULE_IDS: readonly EditorialRuleId[] = EDITORIAL_RULES.map((rule) => rule.id);
export const isEditorialRuleId = (value: unknown): value is EditorialRuleId => EDITORIAL_RULE_IDS.includes(value as EditorialRuleId);
export const editorialRuleLabel = (id: EditorialRuleId) => EDITORIAL_RULES.find((rule) => rule.id === id)?.label ?? id;

/** How many times a violating option is written again before its sentences are taken out. */
export const EDITORIAL_MAX_RETRIES = 2;

/** Per ban, per Tipe konten: on (true) or off. */
export type EditorialSwitches = Record<EditorialRuleId, Record<ContentTypeId, boolean>>;

/** Every ban on for every type. */
export function defaultEditorialSwitches(): EditorialSwitches {
  return Object.fromEntries(EDITORIAL_RULE_IDS.map((rule) => [rule, Object.fromEntries(CONTENT_TYPE_IDS.map((type) => [type, true]))])) as EditorialSwitches;
}

/** Stored switches (app_settings) with the defaults for anything missing: only an explicit `false` turns a ban off. */
export function normalizeEditorialSwitches(stored: unknown): EditorialSwitches {
  const value = stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, any> : {};
  const out = defaultEditorialSwitches();
  for (const rule of EDITORIAL_RULE_IDS) {
    const row = value[rule];
    if (!row || typeof row !== "object") continue;
    for (const type of CONTENT_TYPE_IDS) if (row[type] === false) out[rule][type] = false;
  }
  return out;
}

/** The bans for a content's type; a content without a type gets every ban that is on for any type. */
export function activeEditorialRules(switches: EditorialSwitches | null | undefined, type: ContentTypeId | string | null | undefined): EditorialRuleId[] {
  const all = switches ?? defaultEditorialSwitches();
  const known = CONTENT_TYPE_IDS.includes(type as ContentTypeId) ? (type as ContentTypeId) : null;
  return EDITORIAL_RULE_IDS.filter((rule) => (known ? all[rule]?.[known] !== false : CONTENT_TYPE_IDS.some((id) => all[rule]?.[id] !== false)));
}

/** What a check needs: the bans in force and, for the post's date, the imported post's time. */
export interface EditorialCheck {
  rules: readonly EditorialRuleId[];
  /** The imported post's time (x_post createdAt, ISO); its date is matched in every written form. */
  postCreatedAt?: string | null;
}

// --- Matching ---------------------------------------------------------------------------------

const ID_MONTHS = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"];
const EN_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const SHORT_MONTHS: string[][] = [["jan"], ["feb"], ["mar"], ["apr"], ["may"], ["jun"], ["jul"], ["agu", "agt", "ags", "agust", "aug"], ["sep", "sept"], ["okt", "oct"], ["nov"], ["des", "dec"]];
const FULL_MONTH_WORDS = [...new Set([...ID_MONTHS, ...EN_MONTHS])].join("|");
const ALL_MONTH_WORDS = [...new Set([...ID_MONTHS, ...EN_MONTHS, ...SHORT_MONTHS.flat()])].sort((a, b) => b.length - a.length).join("|");

const HANDLE = /(?<![\p{L}\p{N}_.@/])@[A-Za-z0-9_]{2,30}/gu;
const ACCOUNT = /\bakun\s+(?:resmi\s+)?(?:x|twitter)(?:-?nya)?(?![\p{L}\p{N}])|\bakun\s+@|\b(?:x|twitter)\s+account\b|\bakun\s+(?:si\s+)?pengunggah(?:nya)?\b/giu;
const UPLOAD = /\b(?:re-?upload(?:an|nya)?|unggahan(?:nya)?|mengunggah(?:nya|kan)?|diunggah(?:nya)?|terunggah|pengunggah(?:nya)?|unggah|meng-?upload|di-?upload|upload(?:an|er|nya)?)\b/gi;
// "replies" and "di reply"/"reply-nya", not a bare "Reply" (a title such as "Reply 1988").
const REPLIES = /\bkolom\s+balasan(?:nya)?\b|\b(?:di|dalam|lewat|melalui|dari)\s+(?:kolom\s+)?balasan(?:nya)?\b|\bbalasan\s+(?:warganet|netizen|pengguna|pengunggah|akun|post|tweet|cuitan)\b|\breplies\b|\b(?:di|nge-?)\s?reply\b|\breply-?(?:an|nya)\b|\bkolom\s+komentar\s+(?:post|unggahan|cuitan|tweet|twit)\w*/gi;
/** A sentence about sharing the post: a date in it is the post's date. */
const SHARE_VERB = /\b(?:mengunggah|diunggah|unggah\w*|membagikan(?:nya)?|dibagikan|memposting(?:nya)?|memosting|diposting|posting(?:an)?(?:nya)?|ngepost|nge-post|mencuit(?:kan)?|cuitan(?:nya)?|men-?tweet|tweet(?:nya)?|twit(?:nya)?)\b/i;
/** Any written date: "21 Oktober 2026", "Oct 21", "(21/10)", "2026-10-21", "Oktober 2026". */
const ANY_DATE = new RegExp([
  String.raw`\b\d{1,2}\s+(?:${ALL_MONTH_WORDS})\b\.?(?:,?\s+\d{4})?`,
  String.raw`\b(?:${ALL_MONTH_WORDS})\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?:,?\s+\d{4})?`,
  String.raw`\b(?:${FULL_MONTH_WORDS})\s+\d{4}\b`,
  String.raw`\(?\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b\)?`,
  String.raw`\b\d{4}-\d{2}-\d{2}\b`,
].join("|"), "gi");

const pad = (n: number) => String(n).padStart(2, "0");

/** The post's date in every form a caption writes it (its UTC day and its day in the app's time zone). */
export function postDatePattern(createdAt: string | null | undefined): RegExp | null {
  if (!createdAt) return null;
  const time = new Date(createdAt).getTime();
  if (!Number.isFinite(time)) return null;
  const days = new Map<string, { d: number; m: number; y: number }>();
  for (const offset of [0, timeZoneOffsetMinutes(appTimeZone(), new Date(time)) * 60_000]) {
    const at = new Date(time + offset);
    const day = { d: at.getUTCDate(), m: at.getUTCMonth() + 1, y: at.getUTCFullYear() };
    days.set(`${day.y}-${day.m}-${day.d}`, day);
  }
  const forms: string[] = [];
  for (const { d, m, y } of days.values()) {
    const names = [...new Set([ID_MONTHS[m - 1], EN_MONTHS[m - 1], ...SHORT_MONTHS[m - 1]])].sort((a, b) => b.length - a.length).join("|");
    const yy = String(y).slice(2);
    forms.push(
      String.raw`\b0?${d}\s+(?:${names})\b\.?(?:,?\s+${y})?`,
      String.raw`\b(?:${names})\.?\s+0?${d}(?:st|nd|rd|th)?\b(?:,?\s+${y})?`,
      String.raw`\(?\b0?${d}[/-]0?${m}(?:[/-](?:${y}|${yy}))?\b\)?`,
      String.raw`\b0?${d}\.0?${m}\.(?:${y}|${yy})\b`,
      String.raw`\b${y}-${pad(m)}-${pad(d)}\b`,
    );
  }
  return new RegExp(forms.join("|"), "gi");
}

/** "2 November 2026": the post's day in the app's time zone (WIB by default), for the prompt. */
export function postDateLabel(createdAt: string | null | undefined): string {
  if (!createdAt) return "";
  const time = new Date(createdAt).getTime();
  if (!Number.isFinite(time)) return "";
  const at = new Date(toWallTime(time, appTimeZone()));
  const month = ID_MONTHS[at.getUTCMonth()];
  return `${at.getUTCDate()} ${month[0].toUpperCase()}${month.slice(1)} ${at.getUTCFullYear()}`;
}

const all = (pattern: RegExp, text: string) => [...text.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`))].map((match) => match[0].trim()).filter(Boolean);

interface Matcher { rule: EditorialRuleId; find(text: string): string[] }

function matchers(check: EditorialCheck, scope: "prose" | "release" | "line"): Matcher[] {
  const out: Matcher[] = [];
  const post = postDatePattern(check.postCreatedAt);
  for (const rule of check.rules) {
    if (rule === "handle") out.push({ rule, find: (text) => all(HANDLE, text) });
    else if (rule === "account") out.push({ rule, find: (text) => all(ACCOUNT, text) });
    else if (rule === "upload" && scope !== "release") out.push({ rule, find: (text) => all(UPLOAD, text) });
    else if (rule === "replies" && scope === "prose") out.push({ rule, find: (text) => all(REPLIES, text) });
    else if (rule === "postDate" && scope !== "line") {
      out.push({
        rule,
        find: (text) => {
          const exact = post ? all(post, text) : [];
          // A date in a sentence about posting is the post's date even without the post's metadata.
          const near = scope === "prose" && SHARE_VERB.test(text) ? all(ANY_DATE, text) : [];
          return [...new Set([...exact, ...near])];
        },
      });
    }
  }
  return out;
}

export type EditorialPart = "headline" | "hook" | "body" | "engagement" | "metadata" | "copyright";
type MetadataKey = "title" | "studio" | "genreStatus" | "release";

export interface EditorialViolation {
  rule: EditorialRuleId;
  part: EditorialPart;
  /** The words that break the rule ("@animezone", "21 Oktober 2026"). */
  match: string;
  /** The sentence, headline, data line or copyright line they are in. */
  text: string;
  field?: MetadataKey;
}

/** Sentences of a text, line breaks kept as separate lines (the note-echo splitter). */
function sentencesOf(line: string): string[] {
  return line.match(/[^.!?…]+[.!?…]*\s*/g) ?? [line];
}

function violationsIn(text: string, list: Matcher[], part: EditorialPart, field?: MetadataKey): EditorialViolation[] {
  const out: EditorialViolation[] = [];
  for (const matcher of list) for (const match of matcher.find(text)) out.push({ rule: matcher.rule, part, match, text: text.trim(), ...(field ? { field } : {}) });
  return out;
}

const PROSE_PARTS = ["hook", "body", "engagement"] as const;
const META_KEYS: MetadataKey[] = ["title", "studio", "genreStatus", "release"];

/** Every rule a caption breaks, part by part (prose sentence by sentence). Hashtags and the disclaimer are not checked. */
export function findEditorialViolations(caption: Pick<StructuredCaption, "headline" | "hook" | "body" | "engagement" | "metadata" | "copyright">, check: EditorialCheck): EditorialViolation[] {
  if (!check.rules.length) return [];
  const prose = matchers(check, "prose");
  const out: EditorialViolation[] = [];
  if (caption.headline) out.push(...violationsIn(caption.headline, prose, "headline"));
  for (const part of PROSE_PARTS) {
    const value = caption[part];
    if (typeof value !== "string" || !value.trim()) continue;
    for (const line of value.split("\n")) for (const sentence of sentencesOf(line)) if (sentence.trim()) out.push(...violationsIn(sentence, prose, part));
  }
  const metadata = caption.metadata ?? {};
  for (const key of META_KEYS) {
    const value = String(metadata[key] ?? "").trim();
    if (value) out.push(...violationsIn(value, matchers(check, key === "release" ? "release" : "line"), "metadata", key));
  }
  for (const line of caption.copyright ?? []) if (line?.trim()) out.push(...violationsIn(line, matchers(check, "line"), "copyright"));
  const seen = new Set<string>();
  return out.filter((violation) => {
    const key = `${violation.rule}|${violation.part}|${violation.field ?? ""}|${violation.match.toLowerCase()}|${violation.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// --- Taking out what still breaks a rule -------------------------------------------------------

export interface EditorialRemoval {
  part: EditorialPart;
  rule: EditorialRuleId;
  /** The sentence, line or value taken out. */
  text: string;
  field?: MetadataKey;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A headline without the words that break a rule: the account (with "akun X" and "dari"), the
 * post's date (with "pada"), "unggahan"/"diunggah", the replies. Tidied; it may read short.
 */
function cleanHeadline(headline: string, violations: EditorialViolation[]): string {
  let value = headline;
  for (const violation of violations) {
    const match = escape(violation.match);
    const lead = String.raw`(?:(?:dari|oleh|via|kata|lewat|di|dalam)\s+)?`;
    if (violation.rule === "handle") value = value.replace(new RegExp(String.raw`${lead}(?:akun\s+(?:resmi\s+)?(?:x|twitter)\s+)?${match}`, "gi"), " ");
    else if (violation.rule === "postDate") value = value.replace(new RegExp(String.raw`(?:(?:pada|tanggal|tgl\.?|sejak)\s+)?(?:hari\s+)?(?:senin|selasa|rabu|kamis|jumat|sabtu|minggu)?\s*,?\s*\(?${match}\)?`, "gi"), " ");
    else value = value.replace(new RegExp(String.raw`${lead}${match}(?:-?nya)?`, "gi"), " ");
  }
  const tidy = (text: string) => text.replace(/\(\s*\)/g, " ").replace(/\s+([,.:;!?])/g, "$1").replace(/\s{2,}/g, " ").replace(/^[\s,:;|-]+|[\s,:;|-]+$/g, "").trim();
  // "…, Dibagikan" left behind once its date is gone says nothing.
  return tidy(tidy(value).replace(/[,\s]*\b(?:dibagikan|diposting|diunggah|dibagikan ulang|diposting ulang)\s*$/i, ""));
}

/**
 * The caption without what still breaks a rule: prose sentences that do are taken out (a hook left
 * empty takes the body's first paragraph), a data line that does is emptied, a copyright line
 * dropped, and the headline loses the words that do. A headline that still breaks a rule after
 * that, or keeps fewer than three words, is emptied and `unresolved`: the person writes it.
 * Re-rendered.
 */
export function cleanEditorialViolations<T extends StructuredCaption>(caption: T, check: EditorialCheck): { caption: T; removed: EditorialRemoval[]; unresolved: EditorialViolation[] } {
  const violations = findEditorialViolations(caption, check);
  if (!violations.length) return { caption, removed: [], unresolved: [] };
  const prose = matchers(check, "prose");
  const removed: EditorialRemoval[] = [];
  const next = { ...caption, metadata: { ...caption.metadata }, copyright: [...(caption.copyright ?? [])] } as T;
  for (const part of PROSE_PARTS) {
    const value = caption[part];
    if (typeof value !== "string" || !violations.some((violation) => violation.part === part)) continue;
    const lines = value.split("\n").map((line) => {
      const sentences = sentencesOf(line);
      const kept = sentences.filter((sentence) => {
        const found = violationsIn(sentence, prose, part);
        if (found.length) removed.push({ part, rule: found[0].rule, text: sentence.trim() });
        return !found.length;
      });
      return kept.length === sentences.length ? line : kept.join("").trim() || null;
    }).filter((line): line is string => line !== null);
    (next as any)[part] = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  // The feed shows the first paragraph: a hook that was all about the post takes the body's first.
  if (!next.hook.trim() && next.body.trim()) {
    const [first, ...rest] = next.body.split(/\n\s*\n/);
    next.hook = first.trim();
    next.body = rest.join("\n\n").trim();
  }
  for (const violation of violations.filter((item) => item.part === "metadata" && item.field)) {
    if (!next.metadata[violation.field!]) continue;
    removed.push({ part: "metadata", rule: violation.rule, text: String(next.metadata[violation.field!]), field: violation.field });
    next.metadata[violation.field!] = "";
  }
  const badLines = new Set(violations.filter((item) => item.part === "copyright").map((item) => item.text));
  if (badLines.size) {
    next.copyright = next.copyright.filter((line) => {
      if (!badLines.has(line.trim())) return true;
      removed.push({ part: "copyright", rule: violations.find((item) => item.part === "copyright" && item.text === line.trim())!.rule, text: line.trim() });
      return false;
    });
  }
  let unresolved: EditorialViolation[] = [];
  const headlineViolations = violations.filter((item) => item.part === "headline");
  if (headlineViolations.length) {
    const cleaned = cleanHeadline(caption.headline, headlineViolations);
    removed.push({ part: "headline", rule: headlineViolations[0].rule, text: caption.headline });
    // Still breaking a rule, or nothing left worth a title: emptied, for the person to write.
    const usable = cleaned.split(/\s+/).filter(Boolean).length >= 3 && !violationsIn(cleaned, prose, "headline").length;
    next.headline = usable ? cleaned : "";
    if (!usable) unresolved = headlineViolations;
  }
  next.renderedCaption = renderStructuredCaption(next);
  return { caption: next, removed, unresolved };
}

// --- Prompts ----------------------------------------------------------------------------------

/** The prompt block: the bans in force, the post's date named so it can be avoided. */
export function formatEditorialRulesForPrompt(check: EditorialCheck): string {
  if (!check.rules.length) return "";
  const date = postDateLabel(check.postCreatedAt);
  const lines = EDITORIAL_RULES.filter((rule) => check.rules.includes(rule.id))
    .map((rule) => `- ${rule.prompt}${rule.id === "postDate" && date ? ` Tanggal post sumber: ${date}; jangan disebut dalam bentuk apa pun.` : ""}`);
  return [
    "ATURAN REDAKSI (wajib, berlaku di atas konteks, post sumber, dan instruksi lain): tulis caption seolah konten ini milik media sendiri, bukan laporan tentang sebuah postingan.",
    ...lines,
  ].join("\n");
}

/**
 * The editorial context as the AI reads it. An X import fills Konteks with "Post X dari @akun (Nama),
 * 2026-11-02: …" and "Video dari akun @… (…)."; while the account or date bans are on, that lead and
 * line are left out (the post itself is in the source block), so the caption does not start from them.
 */
export function contextForPrompt(context: string, check: Pick<EditorialCheck, "rules">): string {
  if (!check.rules.some((rule) => rule === "handle" || rule === "account" || rule === "postDate")) return context;
  const out = context
    .replace(/^Post X dari @\w+(?: \([^)\n]*\))?(?:, \d{4}-\d{2}-\d{2})?:\s*/gm, "Isi post sumber: ")
    .replace(/^Video dari akun @\w+(?: \([^)\n]*\))?\.?[ \t]*$/gm, "")
    .replace(/\n{3,}/g, "\n\n").trim();
  return out || context;
}

/** The retry prompt: what the previous option broke, by rule, with the words it used. */
export function formatEditorialRetryNote(violations: EditorialViolation[]): string {
  if (!violations.length) return "";
  const byRule = new Map<EditorialRuleId, string[]>();
  for (const violation of violations) {
    const list = byRule.get(violation.rule) ?? [];
    if (!list.some((item) => item.toLowerCase() === violation.match.toLowerCase())) list.push(violation.match);
    byRule.set(violation.rule, list);
  }
  return [
    "PERBAIKI (wajib): caption sebelumnya melanggar ATURAN REDAKSI, jadi tulis ulang. Yang dilanggar:",
    ...[...byRule].map(([rule, matches]) => `- ${editorialRuleLabel(rule)}: ${matches.slice(0, 4).map((match) => `"${match}"`).join(", ")}`),
    "Tulis ulang tanpa satu pun hal di atas, dengan fakta yang sama. Ceritakan isi kontennya, bukan siapa yang mempostingnya, kapan, atau apa kata balasannya.",
  ].join("\n");
}

// --- The retry loop -----------------------------------------------------------------------------

/** What happened to one option, kept with it (StoredCaptionVariant.editorial) and in the caption's metadata. */
export interface EditorialVariantRecord {
  /** How many times it was written again. */
  retries: number;
  /** What the first version broke. */
  initial: Array<Pick<EditorialViolation, "rule" | "part" | "match">>;
  /** Sentences, lines or values taken out because a rule was still broken after the retries. */
  removed: EditorialRemoval[];
  /** What the headline still breaks (the person rewrites it). */
  unresolved: Array<Pick<EditorialViolation, "rule" | "part" | "match">>;
  /** True when the option keeps nothing that breaks a rule and nothing had to be taken out. */
  clean: boolean;
}

export interface EditorialReport {
  rules: EditorialRuleId[];
  /** Retry rounds run (each one AI call for every option still breaking a rule). */
  rounds: number;
  variants: EditorialVariantRecord[];
}

export interface EditorialRetryRequest {
  index: number;
  angle: string;
  violations: EditorialViolation[];
}

type Warning = { field: string; code: string; modelValue?: string };

/**
 * Holds options to the bans: an option that breaks one is written again (`regenerate`, given what
 * each broke; up to `maxRetries` rounds, an answer only replaces an option it does not make worse),
 * then what still breaks one is taken out (cleanEditorialViolations) and named in the option's
 * warnings ("editorial_removed", "editorial_unresolved"). `regenerate` returns one option per
 * request (null where none came back), or null when the AI gave nothing.
 */
export async function reviseForEditorialRules<V extends { angle: string; caption: StructuredCaption; warnings: Warning[] }>(
  variants: V[],
  check: EditorialCheck,
  regenerate: (requests: EditorialRetryRequest[], round: number) => Promise<Array<V | null> | null>,
  maxRetries = EDITORIAL_MAX_RETRIES,
): Promise<{ variants: V[]; report: EditorialReport }> {
  const rules = [...check.rules];
  const current = [...variants];
  const found = current.map((variant) => findEditorialViolations(variant.caption, check));
  const records: EditorialVariantRecord[] = found.map((list) => ({
    retries: 0, initial: list.map(({ rule, part, match }) => ({ rule, part, match })), removed: [], unresolved: [], clean: true,
  }));
  let rounds = 0;
  if (rules.length) {
    for (let round = 1; round <= maxRetries; round++) {
      const requests = found.map((violations, index) => ({ index, angle: current[index].angle, violations })).filter((request) => request.violations.length);
      if (!requests.length) break;
      const answer = await regenerate(requests, round).catch(() => null);
      if (!answer) break;
      rounds = round;
      requests.forEach((request, k) => {
        records[request.index].retries += 1;
        const fresh = answer[k];
        if (!fresh) return;
        const freshViolations = findEditorialViolations(fresh.caption, check);
        if (freshViolations.length <= request.violations.length) {
          current[request.index] = fresh;
          found[request.index] = freshViolations;
        }
      });
    }
  }
  const out = current.map((variant, index) => {
    if (!found[index].length) return variant;
    const { caption, removed, unresolved } = cleanEditorialViolations(variant.caption, check);
    records[index].removed = removed;
    records[index].unresolved = unresolved.map(({ rule, part, match }) => ({ rule, part, match }));
    records[index].clean = false;
    const warnings: Warning[] = [
      ...variant.warnings,
      ...removed.map((item) => ({ field: item.field ? "metadata" : item.part, code: "editorial_removed", modelValue: item.text })),
      ...unresolved.map((item) => ({ field: item.part, code: "editorial_unresolved", modelValue: item.match })),
    ];
    return { ...variant, caption, warnings } as V;
  });
  return { variants: out, report: { rules, rounds, variants: records } };
}

/** Approved examples that keep to the bans in force: one that breaks a ban would teach it back to the AI. */
export function examplesKeepingRules<E extends { headline: string; caption: string }>(examples: E[], check: Pick<EditorialCheck, "rules">): E[] {
  if (!check.rules.length) return examples;
  return examples.filter((example) => !findEditorialViolations({ headline: example.headline, hook: example.caption, body: "", engagement: "", metadata: {}, copyright: [] }, { rules: check.rules }).length);
}

/** True for an option that kept to the bans without anything taken out (the best-of-three prefers these). */
export function isEditoriallyClean(variant: { warnings?: Warning[] | null; editorial?: EditorialVariantRecord | null }): boolean {
  if (variant.editorial && !variant.editorial.clean) return false;
  return !(variant.warnings ?? []).some((warning) => warning.code === "editorial_removed" || warning.code === "editorial_unresolved");
}
