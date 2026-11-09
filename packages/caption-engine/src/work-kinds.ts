/**
 * Jenis karya (9 Nov 2026): what a content is about, beyond anime and film. The kind comes from
 * Identitas (metadata `entity_type`); without one it is guessed from the texts (detectWorkKind) for
 * the prompt only, never stored as a fact. Each kind says how its caption is written (the lede,
 * the body, the closing, the ajakan), which filler hashtags it gets, the design's second badge and
 * whether the caption carries the data block (Anime/Film, Studio, Genre/Status, Release): only
 * anime and film do; music, game, series, a person, an event and a general topic write the facts
 * in the body instead. Workspaces edit the guidance and hashtags on Profil caption.
 */
import type { CaptionEntityType } from "@mokusocial/shared";

export type WorkKindId = CaptionEntityType;
/** Every value metadata `entity_type` may hold. */
export const CAPTION_ENTITY_TYPES: readonly CaptionEntityType[] = ["anime", "film", "series", "music", "game", "person", "studio", "company", "event", "general"];
/** The kinds Identitas offers and Profil caption edits (studio and company stay internal). */
export const WORK_KIND_IDS: readonly WorkKindId[] = ["anime", "film", "series", "music", "game", "person", "event", "general"];
export const isWorkKindId = (value: unknown): value is WorkKindId => CAPTION_ENTITY_TYPES.includes(value as WorkKindId);

export interface WorkKindPreset {
  id: WorkKindId;
  label: string;
  /** One line under the choice. */
  hint: string;
  /** The design's second badge ("Know Your Culture, Music"); null = none. */
  badge: string | null;
  /** The caption writes the data block (anime and film only). */
  dataBlock: boolean;
  /** One word added to the web search query ("milet musik"). */
  searchHint: string;
  /** How the caption is written for this kind (prompt text; editable per workspace). */
  guidance: string;
  /** Filler hashtags when the model wrote fewer than five (editable per workspace). */
  hashtags: string[];
  /** What the hashtags should name (prompt text). */
  hashtagGuide: string;
}

const NO_BLOCK = "Jangan tulis baris Anime/Film, Studio, Genre/Status, atau Release; fakta seperti itu masuk ke isi caption. Baris © hanya bila sumber menyebut pemegang haknya.";

export const DEFAULT_WORK_KINDS: Record<WorkKindId, WorkKindPreset> = {
  anime: {
    id: "anime", label: "Anime", hint: "Serial, film anime, OVA, ONA.", badge: "Anime", dataBlock: true, searchHint: "anime",
    guidance: "Karya anime. Pembuka yang relate dengan penontonnya, isi singkat tentang karyanya atau kabarnya, lalu blok data karya (Anime/Film, Studio, Genre/Status, Release) hanya dari fakta yang diberikan.",
    hashtags: ["#anime", "#popculture"],
    hashtagGuide: "Hashtag: judul karya (tanpa spasi), lalu genre atau temanya, mis. #anime #popculture.",
  },
  film: {
    id: "film", label: "Film", hint: "Film layar lebar, live action, dokumenter.", badge: "Film", dataBlock: true, searchHint: "film",
    guidance: "Film layar lebar. Pembuka yang relate dengan penontonnya, isi singkat (cerita atau kabarnya, tanpa spoiler besar), lalu blok data karya (Anime/Film, Studio, Genre/Status, Release) hanya dari fakta yang diberikan.",
    hashtags: ["#film", "#popculture"],
    hashtagGuide: "Hashtag: judul film (tanpa spasi), lalu genre atau temanya, mis. #film #popculture.",
  },
  series: {
    id: "series", label: "Serial / drama", hint: "Drama, serial live action, tokusatsu, dorama, K-drama.", badge: "Series", dataBlock: false, searchHint: "drama",
    guidance: `Serial atau drama live action, bukan anime. Pembuka: satu kalimat kabar yang langsung ke inti. Isi: fakta dari sumber (judul, platform atau stasiun, kapan tayang, siapa pemerannya bila disebut), lalu kenapa menarik untuk penonton Indonesia. Ajakan: tanya pembaca sudah nonton atau penasaran. ${NO_BLOCK}`,
    hashtags: ["#drama", "#series", "#liveaction"],
    hashtagGuide: "Hashtag: judul serial (tanpa spasi), platformnya bila relevan, lalu #drama atau #series.",
  },
  music: {
    id: "music", label: "Musik", hint: "Penyanyi, band, idol, komposer; rilis, konser, kabar artis.", badge: "Music", dataBlock: false, searchHint: "musik",
    guidance: `Ini kabar musik (penyanyi, band, idol, komposer), bukan anime atau film. Pembuka: satu kalimat kabar yang langsung ke inti, mis. "Kabar mengejutkan datang dari milet." Isi: urutan kejadian dengan fakta dari sumber (apa, kapan, di mana), lalu reaksi atau dukungan penggemar bila ada di sumber. Penutup hangat satu kalimat bila pas (ucapan selamat, doa cepat sembuh, selamat atas rilisnya). Ajakan: minta pembaca mengirim doa, semangat, atau pendapat di kolom komentar. ${NO_BLOCK}`,
    hashtags: ["#jpop", "#musikjepang", "#jmusic"],
    hashtagGuide: "Hashtag: nama artis atau band (tanpa spasi), nama Jepang atau aslinya bila diketahui (boleh aksara Jepang atau Korea), lalu genre dan temanya, mis. #jpop #musikjepang #getwellsoon.",
  },
  game: {
    id: "game", label: "Game", hint: "Game konsol, PC, mobile; rilis, trailer, update.", badge: "Game", dataBlock: false, searchHint: "game",
    guidance: `Kabar game, bukan anime atau film. Pembuka: satu kalimat kabar yang langsung ke inti. Isi: fakta dari sumber (judul, developer atau publisher, platform, tanggal rilis atau update), lalu apa artinya untuk pemain. Ajakan: tanya pembaca mau main di platform mana atau apa yang ditunggu. ${NO_BLOCK}`,
    hashtags: ["#game", "#gaming", "#gamejepang"],
    hashtagGuide: "Hashtag: judul game (tanpa spasi), platformnya, lalu #game atau #gaming.",
  },
  person: {
    id: "person", label: "Tokoh", hint: "Seiyuu, aktor, mangaka, kreator, musisi sebagai pribadi.", badge: null, dataBlock: false, searchHint: "",
    guidance: `Subjeknya seorang tokoh, bukan judul karya. Pembuka: siapa dan apa yang terjadi, satu kalimat. Isi: fakta dari sumber, lalu konteks singkat (karya yang membuatnya dikenal, bila ada di sumber). Penutup hangat satu kalimat bila pas (ucapan selamat, doa). Ajakan: minta pembaca menulis pesan, doa, atau kenangan di kolom komentar. ${NO_BLOCK}`,
    hashtags: ["#popculture", "#kulturjepang"],
    hashtagGuide: "Hashtag: nama tokoh (tanpa spasi), nama aslinya bila diketahui, lalu bidangnya (#seiyuu, #mangaka, #jpop).",
  },
  event: {
    id: "event", label: "Event", hint: "Festival, konvensi, konser, pameran, screening.", badge: null, dataBlock: false, searchHint: "event",
    guidance: `Kabar event. Pembuka: nama event dan apa yang baru, satu kalimat. Isi: kapan, di mana, apa yang bisa diharapkan, dan cara ikut bila ada di sumber. Ajakan: tanya siapa yang datang atau apa yang paling ditunggu. ${NO_BLOCK}`,
    hashtags: ["#event", "#kulturpop"],
    hashtagGuide: "Hashtag: nama event (tanpa spasi), kotanya, lalu #event dan temanya.",
  },
  studio: {
    id: "studio", label: "Studio", hint: "Studio animasi atau produksi.", badge: null, dataBlock: false, searchHint: "studio",
    guidance: `Subjeknya sebuah studio, bukan satu judul karya. Pembuka: studio mana dan apa kabarnya. Isi: fakta dari sumber dan karya yang membuatnya dikenal bila disebut. Ajakan: tanya karya favorit pembaca dari studio ini. ${NO_BLOCK}`,
    hashtags: ["#anime", "#popculture"],
    hashtagGuide: "Hashtag: nama studio (tanpa spasi), lalu #anime dan temanya.",
  },
  company: {
    id: "company", label: "Perusahaan", hint: "Penerbit, label, platform, distributor.", badge: null, dataBlock: false, searchHint: "",
    guidance: `Subjeknya sebuah perusahaan (penerbit, label, platform), bukan satu judul karya. Pembuka: perusahaan mana dan apa kabarnya. Isi: fakta dari sumber dan dampaknya untuk penonton atau pembaca Indonesia. Ajakan: tanya pendapat pembaca. ${NO_BLOCK}`,
    hashtags: ["#popculture", "#kulturpop"],
    hashtagGuide: "Hashtag: nama perusahaan (tanpa spasi), lalu bidangnya dan temanya.",
  },
  general: {
    id: "general", label: "Berita / topik umum", hint: "Topik budaya pop yang bukan satu karya: tren, komunitas, kabar industri.", badge: null, dataBlock: false, searchHint: "",
    guidance: `Topik umum budaya pop. Tulis sebagai kabar: pembuka inti kabarnya dalam satu kalimat, isi fakta dari sumber dan konteksnya untuk pembaca Indonesia, ajakan pendapat di kolom komentar. ${NO_BLOCK}`,
    hashtags: ["#berita", "#kulturpop", "#popculture"],
    hashtagGuide: "Hashtag: topik atau namanya (tanpa spasi), lalu #kulturpop dan temanya.",
  },
};

/** The caption carries the data block for this kind (unknown kind: yes, as before). */
export const kindHasDataBlock = (kind: WorkKindId | null | undefined): boolean => (kind ? DEFAULT_WORK_KINDS[kind]?.dataBlock ?? true : true);

/** The workspace's presets: the defaults with the stored edits (guidance, hashtags) on top. */
export function mergeWorkKindPresets(stored: unknown): Record<WorkKindId, WorkKindPreset> {
  const out = { ...DEFAULT_WORK_KINDS };
  const value = stored && typeof stored === "object" ? stored as Record<string, any> : {};
  for (const id of WORK_KIND_IDS) {
    const edit = value[id];
    if (!edit || typeof edit !== "object") continue;
    const guidance = typeof edit.guidance === "string" ? edit.guidance.trim().slice(0, 1500) : undefined;
    const hashtags = Array.isArray(edit.hashtags) ? normalizeKindHashtags(edit.hashtags) : typeof edit.hashtags === "string" ? normalizeKindHashtags(edit.hashtags.split(/[\s,]+/)) : undefined;
    out[id] = {
      ...DEFAULT_WORK_KINDS[id],
      ...(guidance !== undefined ? { guidance: guidance || DEFAULT_WORK_KINDS[id].guidance } : {}),
      ...(hashtags !== undefined ? { hashtags: hashtags.length ? hashtags : DEFAULT_WORK_KINDS[id].hashtags } : {}),
    };
  }
  return out;
}

/** "#JPop, musik jepang" → ["#jpop", "#musikjepang"]: lowercase, no spaces, once each, at most 8. */
export function normalizeKindHashtags(input: unknown[]): string[] {
  const tags: string[] = [];
  for (const item of input) {
    const tag = String(item ?? "").trim().replace(/^#+/, "").toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "");
    if (tag && !tags.includes(`#${tag}`)) tags.push(`#${tag}`);
  }
  return tags.slice(0, 8);
}

/** The prompt block for a kind: what it is and how its caption is written. */
export function workKindInstruction(preset: WorkKindPreset | null | undefined): string {
  if (!preset) return "";
  return [`Jenis karya: ${preset.label}.`, preset.guidance, preset.hashtagGuide].join("\n");
}

/** The kind's preset with the workspace's edits, when it has any. */
export function workKindPreset(kind: WorkKindId | null | undefined, presets?: Record<string, { guidance?: string; hashtags?: string[] }> | null): WorkKindPreset | null {
  if (!kind || !DEFAULT_WORK_KINDS[kind]) return null;
  const edit = presets?.[kind];
  if (!edit) return DEFAULT_WORK_KINDS[kind];
  return mergeWorkKindPresets({ [kind]: edit })[kind];
}

/**
 * Words that tell the kinds apart (Indonesian, English, a few Japanese loanwords). Person and
 * general cannot be told from words: a person is chosen in Identitas, general is the fallback.
 */
const KIND_WORDS: Array<[WorkKindId, RegExp[]]> = [
  ["music", [/\b(konser|concert|tur|tour|setlist|single|album|lagu|song|penyanyi|singer|vokalis|band|idol|musisi|live house|music video|mv|j-?pop|k-?pop|j-?rock|city pop|menyanyi|bernyanyi|panggung|debut lagu|comeback stage|lirik|chart oricon|oricon|billboard japan)\b/i]],
  ["game", [/\b(game|gim|gameplay|playstation|ps[45]|nintendo|switch|steam|xbox|developer|publisher|dlc|patch|esports|gacha|rpg|jrpg|visual novel|trailer game|konsol|gamer)\b/i]],
  ["series", [/\b(drama|serial|live[- ]action|tokusatsu|dorama|k-?drama|j-?drama|serial tv|season finale|episode terakhir)\b/i]],
  ["film", [/\b(film|movie|bioskop|layar lebar|box office|cgv|xxi|cinepolis|sutradara|director|tayang di bioskop|premiere|box-office)\b/i]],
  ["anime", [/\b(anime|manga|light novel|studio animasi|animasi|seiyuu|pengisi suara|ova|ona|mappa|ufotable|kyoto animation|wit studio|madhouse|toei animation|crunchyroll|myanimelist|episode baru|season baru|cour)\b/i]],
  ["event", [/\b(event|festival|konvensi|convention|comic con|comiket|comifuro|anime festival|expo|pameran|exhibition|meet and greet|fan meeting|fanmeeting|booth)\b/i]],
];

/**
 * The kind the texts point to, or null when they do not (nothing matches, or two kinds match as
 * strongly). Counts distinct words per kind, so "konser" and "panggung" outweigh one "film".
 */
export function detectWorkKind(...texts: Array<string | null | undefined>): WorkKindId | null {
  const text = texts.filter(Boolean).join(" \n ");
  if (!text.trim()) return null;
  const scores = KIND_WORDS.map(([kind, patterns]) => {
    const words = new Set<string>();
    for (const pattern of patterns) {
      const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
      for (const match of text.matchAll(global)) words.add(match[1].toLowerCase());
    }
    return { kind, score: words.size };
  }).sort((a, b) => b.score - a.score);
  if (!scores[0].score || scores[0].score === scores[1]?.score) return null;
  return scores[0].kind;
}

/** The kind a caption is written as: Identitas first, else the texts' guess (for the prompt only). */
export function resolveWorkKind(identity: WorkKindId | null | undefined, ...texts: Array<string | null | undefined>): { kind: WorkKindId | null; source: "identity" | "detected" | null } {
  if (identity && isWorkKindId(identity)) return { kind: identity, source: "identity" };
  const detected = detectWorkKind(...texts);
  return detected ? { kind: detected, source: "detected" } : { kind: null, source: null };
}
