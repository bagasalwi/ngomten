/**
 * "Cari gambar" on the server (12 Nov 2026): the AI writes the search words from the page being
 * edited, the search engine (Tavily, the key of Pengaturan AI → Pencarian web) answers with
 * pictures and what its AI sees in each, and the picture the person picks is downloaded into the
 * content's images with where it came from.
 *
 * No SvelteKit imports: the routes pass what they load, the tests pass stubs.
 */
import { extractJson } from "@ngomten/lyrics";
import { fallbackImageQuery, IMAGE_QUERY_MAX, parseImageSearchResponse, type FoundImage } from "@ngomten/shared";
import { publicFetch, PublicUrlError, type PublicFetchOptions } from "@ngomten/shared/src/public-fetch";
import { editorRole } from "@ngomten/shared";

/** An error whose message is for the person (Indonesian, says what to do next). */
export class WebImageError extends Error {
  constructor(message: string, readonly status = 422) {
    super(message);
    this.name = "WebImageError";
  }
}

export type ImageChatFn = (messages: { role: "system" | "user"; content: string }[]) => Promise<string | null>;

/** What the AI reads to write the search words: the open page, then the content. */
export interface ImageQueryMaterial {
  /** The workspace's topic (Brand → Topik konten). */
  topic?: string | null;
  /** The page's title (its `**emphasis**` marks are dropped). */
  title?: string | null;
  /** The page's small line under the title ("Via : Comic Batman #134 (published in 2023)"). */
  subtitle?: string | null;
  contentTitle?: string | null;
  /** The content's Referensi. */
  context?: string | null;
  /** The caption's opening and body. */
  caption?: string | null;
}

const one = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");

export function buildImageQueryMessages(material: ImageQueryMaterial): { role: "system" | "user"; content: string }[] {
  const lines = [
    ["Judul halaman", one(material.title, 300)],
    ["Baris sumber di desain", one(material.subtitle, 200)],
    ["Nama konten", one(material.contentTitle, 300)],
    ["Referensi", one(material.context, 700)],
    ["Caption", one(material.caption, 700)],
  ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
  return [
    {
      role: "system",
      content: [
        `Kamu membantu ${editorRole(material.topic)} mencari gambar di web untuk satu halaman desain.`,
        "Dari bahan di bawah, tulis SATU kueri pencarian gambar dalam bahasa Inggris: nama karya atau tokohnya, nomor edisi, episode, atau tahun bila disebut, lalu jenis gambar yang dicari (comic panel, cover, movie still, poster, screenshot).",
        "Paling banyak 12 kata, tanpa tanda kutip, tanpa nama situs, tanpa penjelasan.",
        'Jawab hanya dengan JSON: {"query":"..."}',
      ].join(" "),
    },
    { role: "user", content: lines.join("\n") || "(tidak ada bahan)" },
  ];
}

/** The search words in the AI's answer, on one line; "" when it gave none. */
export function parseImageQuery(raw: string | null | undefined): string {
  if (!raw) return "";
  let value: unknown;
  try { value = extractJson(raw, "object"); } catch { value = null; }
  const query = value && typeof value === "object" ? (value as Record<string, unknown>).query : null;
  return typeof query === "string" ? query.replace(/["“”]/g, "").replace(/\s+/g, " ").trim().slice(0, IMAGE_QUERY_MAX).trim() : "";
}

/** The search words for a page: the AI's, else the page's title and Via line (or the content's name). */
export async function suggestImageQuery(material: ImageQueryMaterial, chat: ImageChatFn | null): Promise<{ query: string; byAI: boolean }> {
  if (chat) {
    const answer = parseImageQuery(await chat(buildImageQueryMessages(material)).catch(() => null));
    if (answer) return { query: answer, byAI: true };
  }
  return { query: fallbackImageQuery({ title: material.title, subtitle: material.subtitle, fallback: material.contentTitle }), byAI: false };
}

const TAVILY_SEARCH_URL = "https://api.tavily.com/search";

/** Pictures for the search words, with what the search engine's AI sees in each. */
export async function searchWebImages(query: string, searchApiKey: string | null | undefined, fetchImpl: typeof fetch = fetch): Promise<FoundImage[]> {
  const words = query.replace(/\s+/g, " ").trim().slice(0, IMAGE_QUERY_MAX);
  if (!searchApiKey?.trim()) throw new WebImageError("Kunci pencarian web belum diisi. App Admin bisa mengisinya di Pengaturan AI → Pencarian web.", 503);
  if (!words) throw new WebImageError("Tulis kata kunci gambar yang dicari.", 400);
  let response: Response;
  try {
    response = await fetchImpl(TAVILY_SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${searchApiKey.trim()}` },
      body: JSON.stringify({ query: words, max_results: 10, include_images: true, include_image_descriptions: true, search_depth: "basic" }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new WebImageError("Pencarian gambar sedang tidak bisa dipakai. Coba lagi sebentar lagi.", 502);
  }
  if (response.status === 401 || response.status === 403) throw new WebImageError("Kunci pencarian web ditolak. App Admin perlu memeriksanya di Pengaturan AI → Pencarian web.", 503);
  if (response.status === 429 || response.status === 432 || response.status === 433) throw new WebImageError("Kuota pencarian web sedang habis. Coba lagi nanti.", 429);
  if (!response.ok) throw new WebImageError("Pencarian gambar sedang tidak bisa dipakai. Coba lagi sebentar lagi.", 502);
  return parseImageSearchResponse(await response.json().catch(() => null));
}

/** As large as an uploaded image may be. */
export const WEB_IMAGE_MAX_BYTES = 20 * 1024 * 1024;

function imageType(bytes: Uint8Array): { mimeType: string; extension: string } | null {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return { mimeType: "image/png", extension: "png" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mimeType: "image/jpeg", extension: "jpg" };
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mimeType: "image/webp", extension: "webp" };
  return null;
}

const TOO_LARGE = "Gambar ini terlalu besar (lebih dari 20 MB). Pilih gambar lain.";
const PASTE_HINT = "Buka gambarnya, salin, lalu tempel di sini.";

/**
 * The picked picture's bytes. Public addresses only (publicFetch), as Ngomten and nothing
 * else: a host that refuses automated downloads is reported, not worked around.
 */
export async function downloadWebImage(url: string, options: PublicFetchOptions = {}): Promise<{ bytes: Uint8Array; mimeType: string; extension: string }> {
  let response: Response;
  try {
    response = await publicFetch(url, { headers: { "User-Agent": "Ngomten/1.0", Accept: "image/jpeg,image/png,image/webp,*/*;q=0.5" }, signal: AbortSignal.timeout(30_000) }, options);
  } catch (cause) {
    if (cause instanceof PublicUrlError) throw new WebImageError("Alamat gambar ini tidak bisa dibuka dari server. Pilih gambar lain.", 400);
    throw new WebImageError(`Gambar ini tidak bisa di-download sekarang. ${PASTE_HINT}`, 502);
  }
  if (response.status === 404 || response.status === 410) throw new WebImageError("Gambar ini sudah tidak ada di situsnya. Pilih gambar lain.");
  if (!response.ok) throw new WebImageError(`Situs ini menolak download otomatis. ${PASTE_HINT}`);
  if (Number(response.headers.get("content-length") || 0) > WEB_IMAGE_MAX_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new WebImageError(TOO_LARGE);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > WEB_IMAGE_MAX_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new WebImageError(TOO_LARGE);
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const type = imageType(bytes);
  if (!type) throw new WebImageError(`Yang di-download bukan gambar JPG, PNG, atau WebP. ${PASTE_HINT}`);
  return { bytes, ...type };
}
