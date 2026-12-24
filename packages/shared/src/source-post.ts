/**
 * The post a content was imported from (X, via fxtwitter), as structured data kept with the content
 * (content_metadata key "x_post"): its text, account, time, the account the video came from ("From
 * Anime Zone"), a community note and the replies, the uploader's own answers first. The caption AI
 * reads it as its source, the editor suggests the credit from it, and the content's origin (resmi,
 * fan made, AI) is suggested from it: a "Yep" from the uploader to "Is this ai?" says AI.
 */

export interface SourcePostAccount { handle: string; name: string }
export interface SourcePostReply {
  handle: string;
  text: string;
  /** Written by the post's own account. */
  byAuthor: boolean;
  /** The reply it answers, when it answers one in the list. */
  answers?: { handle: string; text: string } | null;
}
export interface SourcePost {
  platform: "x";
  url: string;
  id: string;
  text: string;
  lang?: string | null;
  createdAt?: string | null;
  author: SourcePostAccount;
  /** The account the video was first posted by (X's "From …" under a reposted video). */
  publisher?: SourcePostAccount | null;
  communityNote?: string | null;
  durationSeconds?: number | null;
  replies: SourcePostReply[];
}

export const SOURCE_POST_KEY = "x_post";

export type ContentOrigin = "resmi" | "fan_made" | "ai_generated" | "tidak_jelas";
export const CONTENT_ORIGINS: ReadonlyArray<{ id: ContentOrigin; label: string; hint: string }> = [
  { id: "resmi", label: "Resmi", hint: "Dari studio, penerbit, atau akun resmi." },
  { id: "fan_made", label: "Fan made", hint: "Dibuat fans: edit, animasi, cover. Wajib disebut di judul dan caption." },
  { id: "ai_generated", label: "AI-generated", hint: "Dibuat dengan AI. Wajib disebut di judul dan caption." },
  { id: "tidak_jelas", label: "Tidak jelas", hint: "Belum dipastikan; ada peringatan sebelum publikasi." },
];
export const CONTENT_ORIGIN_KEY = "content_origin";
export const isContentOrigin = (value: unknown): value is ContentOrigin => CONTENT_ORIGINS.some((origin) => origin.id === value);

const str = (value: unknown, max = 600) => (typeof value === "string" ? value.replace(/\s+\n/g, "\n").trim().slice(0, max) : "");
const account = (value: any): SourcePostAccount | null => {
  const handle = str(value?.screen_name ?? value?.handle, 60).replace(/^@/, "");
  return handle ? { handle, name: str(value?.name, 120) || handle } : null;
};
/** Replies start with the @handles they answer ("@ImjJarnail Is this ai?"): the words only. */
const replyText = (text: string) => text.replace(/^(?:@\w+\s+)+/, "").trim();

/**
 * fxtwitter's answer (v2 /conversation: { status, replies }; v1 /status: { tweet }) as a SourcePost.
 * Null when it holds no post.
 */
export function sourcePostFromFxtwitter(data: any, url = ""): SourcePost | null {
  const status = data?.status ?? data?.tweet;
  if (!status || typeof status !== "object") return null;
  const author = account(status.author);
  if (!author) return null;
  const media: any[] = [...(status.media?.videos ?? []), ...(status.media?.all ?? [])];
  const video = media.find((item) => item?.type === "video" || item?.duration);
  const created = status.created_timestamp ? new Date(Number(status.created_timestamp) * 1000) : status.created_at ? new Date(status.created_at) : null;
  const raw: any[] = Array.isArray(data?.replies) ? data.replies : [];
  const byId = new Map(raw.map((reply) => [String(reply?.id ?? ""), reply]));
  const replies: SourcePostReply[] = raw.map((reply): SourcePostReply | null => {
    const who = account(reply?.author);
    const text = replyText(str(reply?.text, 400));
    if (!who || !text) return null;
    const parent = byId.get(String(reply?.replying_to_status ?? reply?.replying_to?.status ?? ""));
    const parentWho = parent ? account(parent.author) : null;
    return {
      handle: who.handle, text, byAuthor: who.handle.toLowerCase() === author.handle.toLowerCase(),
      answers: parent && parentWho ? { handle: parentWho.handle, text: replyText(str(parent.text, 300)) } : null,
    };
  }).filter((reply): reply is SourcePostReply => reply !== null).slice(0, 40);
  const note = status.community_note;
  return {
    platform: "x",
    url: str(status.url, 300) || url,
    id: str(String(status.id ?? ""), 40),
    text: str(status.raw_text?.text ?? status.text, 2000).replace(/\s*https:\/\/t\.co\/\S+$/, ""),
    lang: str(status.lang, 12) || null,
    createdAt: created && !Number.isNaN(created.getTime()) ? created.toISOString() : null,
    author,
    publisher: (() => { const who = account(video?.publisher); return who && who.handle.toLowerCase() !== author.handle.toLowerCase() ? who : null; })(),
    communityNote: str(typeof note === "string" ? note : note?.text, 600) || null,
    durationSeconds: Number(video?.duration) > 0 ? Math.round(Number(video.duration) * 10) / 10 : null,
    replies,
  };
}

/** The stored post (content_metadata "x_post" value), or null. */
export function parseSourcePost(value: unknown): SourcePost | null {
  try {
    const data = typeof value === "string" ? JSON.parse(value) : value;
    return data && typeof data === "object" && data.platform === "x" && data.author?.handle ? data as SourcePost : null;
  } catch {
    return null;
  }
}

export function sourcePostFromMetadata(rows: Array<{ key: string; value: string; createdAt?: unknown }>): SourcePost | null {
  const row = [...rows].filter((r) => r.key === SOURCE_POST_KEY).sort((a, b) => +new Date(String(b.createdAt ?? 0)) - +new Date(String(a.createdAt ?? 0)))[0];
  return row ? parseSourcePost(row.value) : null;
}

const AI_QUESTION = /\b(?:is (?:this|it) (?:an? )?ai|ai\s*(?:generated|gen)?\s*\?|made (?:with|by) ai|pakai ai|ini ai)\b/i;
const YES = /^(?:y(?:e[sp]|a|ap|up)?|ya+|iya+|yep+|yup+|correct|true|it(?:'s| is) ai|ai)\b/i;
const NO = /^(?:no+|nope|nah|bukan|tidak|enggak|gak)\b/i;
const AI_WORDS = /#?\b(?:ai[- ]?(?:generated|art|animation|video|anime)|made (?:with|using) ai|generated (?:with|by) ai|sora|veo ?3|kling|midjourney)\b/i;
const FAN_WORDS = /#?\b(?:fan[- ]?(?:made|art|animation|edit)|fanmade|fanart|amv|\bedit\b|reanimat\w*)\b/i;

/**
 * A suggestion for the content's origin from the post: the uploader confirming AI in the replies,
 * AI or fan words in the post or its note. Null when nothing points either way (the person decides).
 */
export function suggestContentOrigin(post: SourcePost | null | undefined): { origin: ContentOrigin; reason: string } | null {
  if (!post) return null;
  for (const reply of post.replies) {
    if (!reply.byAuthor || !reply.answers || !AI_QUESTION.test(reply.answers.text)) continue;
    if (YES.test(reply.text)) return { origin: "ai_generated", reason: `Pengunggah menjawab "${reply.text.slice(0, 40)}" untuk "${reply.answers.text.slice(0, 60)}".` };
    if (NO.test(reply.text)) return { origin: "tidak_jelas", reason: `Pengunggah menjawab "${reply.text.slice(0, 40)}" untuk "${reply.answers.text.slice(0, 60)}"; pastikan sendiri.` };
  }
  const text = [post.text, post.communityNote ?? ""].join("\n");
  if (AI_WORDS.test(text)) return { origin: "ai_generated", reason: "Post atau catatannya menyebut AI." };
  if (FAN_WORDS.test(text)) return { origin: "fan_made", reason: "Post menyebut fan made / edit." };
  // Replies that merely mention AI say nothing (a post about an AI character gets those too).
  return null;
}

/** "Sumber: X / @AnimeZoneg6" (the account the video came from), else the post's account. */
export function sourceCreditSuggestion(post: SourcePost | null | undefined): string {
  if (!post) return "";
  const who = post.publisher ?? post.author;
  return `Sumber: X / @${who.handle}`;
}

/**
 * "Sumber: <karya>" from the work a caption names ("Anime/Film: …"), offered under Sumber like the
 * post's account: a third of the reels had it written by hand (24 Dec 2026). A name in another
 * script in brackets is left out; "" when the caption names no work.
 */
export function workCreditLine(title: unknown): string {
  const name = (typeof title === "string" ? title : "").replace(/\s+/g, " ").replace(/\s*\([^()]*[^\u0000-\u024F()][^()]*\)\s*$/, "").trim();
  return !name || /^(?:-|tba|tbd|belum (?:diumumkan|diketahui)|tidak (?:ada|diketahui))$/i.test(name) ? "" : `Sumber: ${name}`;
}

/** Whether a text says the content is AI or fan made (as its origin requires). */
export function mentionsOrigin(text: string, origin: ContentOrigin | null | undefined): boolean {
  if (origin === "ai_generated") return /\bAI\b|kecerdasan buatan|artificial intelligence/i.test(text);
  if (origin === "fan_made") return /\bfans?\b|fan[- ]?made|penggemar|buatan fan/i.test(text);
  return true;
}

/** How the caption must name the content's origin (AI, fan made); empty for resmi or unknown. */
export function originInstruction(origin: ContentOrigin | null | undefined): string {
  if (origin === "ai_generated") return "Asal konten: DIBUAT DENGAN AI (bukan adegan resmi). WAJIB disebut jelas di HEADLINE dan HOOK, mis. \"Seorang fan membuat video AI …\"; jangan menyebutnya dianimasikan studio atau canon.";
  if (origin === "fan_made") return "Asal konten: BUATAN FAN (bukan rilis resmi). WAJIB disebut jelas di HEADLINE dan HOOK, mis. \"Fans membuat …\".";
  return origin === "resmi" ? "Asal konten: resmi." : "";
}

/** The post as a prompt block: the source the caption is written from, and how to treat its claims. */
export function formatSourcePostForPrompt(post: SourcePost | null | undefined, origin?: ContentOrigin | null): string {
  if (!post) return "";
  const date = post.createdAt ? new Date(post.createdAt).toISOString().slice(0, 10) : "";
  const fromAuthor = post.replies.filter((reply) => reply.byAuthor && reply.answers).slice(0, 6)
    .map((reply) => `- @${reply.answers!.handle}: "${reply.answers!.text}" → pengunggah: "${reply.text}"`);
  const others = post.replies.filter((reply) => !reply.byAuthor).slice(0, 8).map((reply) => `- @${reply.handle}: "${reply.text}"`);
  const originLine = originInstruction(origin);
  return [
    `Post sumber (X) dari @${post.author.handle} (${post.author.name})${date ? `, ${date}` : ""}: "${post.text}"`,
    post.publisher ? `Video di post ini berasal dari akun @${post.publisher.handle} (${post.publisher.name}).` : "",
    post.communityNote ? `Catatan komunitas X: "${post.communityNote}"` : "",
    fromAuthor.length ? `Jawaban pengunggah di balasan:\n${fromAuthor.join("\n")}` : "",
    others.length ? `Balasan lain (opini, bukan fakta):\n${others.join("\n")}` : "",
    originLine,
    "Klaim post bisa keliru: bila jawaban pengunggah atau catatan komunitas mengoreksinya (mis. videonya buatan AI), ikuti koreksi itu dan jangan ulangi klaim post. Reaksi di balasan bukan fakta; jangan tulis \"komunitas terbelah\" atau pujian yang tidak tertulis di sumber.",
  ].filter(Boolean).join("\n");
}

/** The content's origin: the person's choice ("manual") first, else the import's suggestion ("auto"); with where it came from. */
export function contentOriginFromMetadata(rows: Array<{ key: string; value: string; sourceName?: string | null; createdAt?: unknown }>): { origin: ContentOrigin; confirmed: boolean } | null {
  const newest = (source: string) => [...rows].filter((r) => r.key === CONTENT_ORIGIN_KEY && r.sourceName === source && isContentOrigin(r.value))
    .sort((a, b) => +new Date(String(b.createdAt ?? 0)) - +new Date(String(a.createdAt ?? 0)))[0];
  const manual = newest("manual");
  if (manual) return { origin: manual.value as ContentOrigin, confirmed: true };
  const auto = newest("auto");
  return auto ? { origin: auto.value as ContentOrigin, confirmed: false } : null;
}

/** "Post X dari @handle (Nama), 2026-11-02: …\nVideo dari @publisher." (empty without a post). */
export function contextFromSourcePost(post: SourcePost | null): string {
  if (!post) return "";
  const date = post.createdAt ? post.createdAt.slice(0, 10) : "";
  return [
    `Post X dari @${post.author.handle} (${post.author.name})${date ? `, ${date}` : ""}: ${post.text}`,
    post.publisher ? `Video dari akun @${post.publisher.handle} (${post.publisher.name}).` : "",
  ].filter(Boolean).join("\n");
}
