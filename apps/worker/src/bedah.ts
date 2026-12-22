import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { db, schema, getAiConfig } from "@ngomten/database";
import { and, asc, desc, eq } from "drizzle-orm";
import { ContentStatus, EMPTY_CONTENT_BRIEF, JobType, siteNameFromUrl, type ContentBrief } from "@ngomten/shared";
import { fetchArticle, fetchImage, type ArticlePage, type MonitorFetchDeps } from "@ngomten/source-adapters";
import { publicFetch } from "@ngomten/shared/src/public-fetch";
import { searchWebForCaption, type WebGrounding } from "@ngomten/caption-engine";
import { chatJson, extractJson, type LyricsAiConfig } from "@ngomten/lyrics";
import { contentEngine } from "@ngomten/content-engine";
import { getStorageProvider, StoragePath } from "@ngomten/storage";
import { arcadeLayoutFor, cahayaLayoutFor, cahayaTakesCredit, cleanLayoutFor, imageDesignForTemplate, stikerLayoutFor, bincangLayoutFor } from "../../../packages/template-engine/src/index";
import { runRenderProcess } from "../../video-renderer/src/process";
import { editorRole } from "@ngomten/shared";
import { workspaceBrand } from "@ngomten/content-engine";

/**
 * Bedah: read a content's source article (Draft sumber), check it on the web (Tavily), let the AI
 * write a brief and the copy of the content's image outputs, take the article's pictures as
 * content images, then hand over to CONTENT_PROCESS for the caption. The brief (content_briefs)
 * stays apart from the caption as material to develop the content with.
 */

const SOURCE_LINE = /^Sumber:\s*(https?:\/\/\S+)\s*$/m;
const MAX_IMAGES = 4;

/** The article a content came from: its feed item, else the "Sumber: <url>" line of its text. */
export async function articleUrlFor(contentId: string, sourceText?: string | null): Promise<string> {
  const [item] = await db.select({ url: schema.sourceMonitorItems.url }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(and(eq(schema.sourceMonitorItems.contentId, contentId), eq(schema.sourceMonitors.kind, "rss")))
    .orderBy(desc(schema.sourceMonitorItems.createdAt)).limit(1);
  return item?.url || sourceText?.match(SOURCE_LINE)?.[1] || "";
}

/** "Title - Site" / "Title | Site" → "Title". */
export function cleanArticleTitle(title: string, siteName: string): string {
  const trimmed = title.replace(/\s+/g, " ").trim();
  const parts = trimmed.split(/\s+[|–—-]\s+/);
  if (parts.length > 1 && siteName && parts[parts.length - 1].toLowerCase().includes(siteName.toLowerCase().split(" ")[0])) return parts.slice(0, -1).join(" - ");
  return trimmed;
}

// --- prompt and reply ---------------------------------------------------------------------------

export interface BedahInput {
  url: string;
  siteName: string;
  feed: { title: string; summary: string };
  article: ArticlePage | null;
  web?: WebGrounding;
  /** How many content pages (Teks + foto) the outputs want; the AI writes about that many. */
  pages: number;
  /** The workspace's topic (Brand → Topik konten). */
  topic?: string;
}

export function buildBedahMessages(input: BedahInput): { role: "system" | "user"; content: string }[] {
  const topic = input.topic;
  const article = input.article;
  const web = input.web?.supports?.length
    ? input.web.supports.slice(0, 6).map((support, index) => `[web ${index + 1}] ${support.text}`).join("\n")
    : "(tidak ada)";
  return [
    {
      role: "system",
      content: [
        `Kamu ${editorRole(topic)}. Gaya: santai tapi tahu, kritis bukan sinis, Bahasa Indonesia yang enak dibaca.`,
        "Tugas: bedah satu artikel menjadi bahan konten media sosial. Jawab HANYA satu objek JSON valid, tanpa teks lain.",
        "Aturan mutlak: jangan mengarang fakta, angka, nama, tanggal, atau kutipan. Pakai hanya yang ada di artikel atau di hasil cek web. Kalau tidak ada, isi string kosong atau array kosong.",
        "Kutipan harus berasal dari artikel (boleh diterjemahkan ke Bahasa Indonesia), sebutkan siapa yang mengatakan.",
        "Judul: maksimal 8 kata, tepat satu kata kunci diapit **dua bintang**. Teks halaman: judul maksimal 6 kata, isi maksimal 2 kalimat (maks 160 karakter).",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Sumber: ${input.siteName || "(tidak diketahui)"} — ${input.url}`,
        `Judul feed: ${input.feed.title}`,
        `Ringkasan feed: ${input.feed.summary || "(kosong)"}`,
        article ? `Judul artikel: ${article.title}\nTerbit: ${article.publishedAt || "-"}\nDeskripsi: ${article.description || "-"}\n\nIsi artikel:\n${article.text.slice(0, 9000) || "(tidak terbaca)"}` : "Isi artikel: (halaman tidak bisa dibaca; pakai judul dan ringkasan feed saja)",
        `\nCek web (Tavily):\n${web}`,
        `\nTulis JSON dengan bentuk persis ini (${input.pages} halaman isi):`,
        JSON.stringify({
          headline: "judul pendek dengan satu **kata** kunci",
          summary: "dua kalimat inti berita",
          category: "Film | Anime | Game | Musik | Internet",
          points: ["poin penting 1", "poin penting 2", "poin penting 3"],
          facts: [{ label: "Studio", value: "BioWare" }],
          quotes: [{ text: "kutipan dari artikel", by: "nama, jabatan" }],
          keyNumber: { value: "87%", sentence: "kalimat yang menjelaskan angka itu (kosongkan objek bila tidak ada angka penting)" },
          funFact: { opener: "Tahukah kamu?", text: "fakta menarik dari artikel" },
          cover: { label: "Pilar · konteks singkat", title: "judul cover dengan satu **kata**", subtitle: "satu kalimat pengantar" },
          pages: [{ title: "judul halaman", body: "isi singkat halaman" }],
          cta: "ajakan berkomentar dengan satu **kata**",
        }),
      ].join("\n"),
    },
  ];
}

const str = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = <T>(value: unknown, max: number, map: (item: any) => T | null): T[] =>
  (Array.isArray(value) ? value : []).map(map).filter((item): item is T => item !== null).slice(0, max);

/** The model's JSON as a ContentBrief: trimmed, capped, empty where it said nothing. */
export function parseBedahReply(raw: string | null): Omit<ContentBrief, "images" | "webSources" | "article"> | null {
  if (!raw) return null;
  const data = extractJson(raw, "object") as Record<string, any> | null;
  if (!data || typeof data !== "object") return null;
  const keyValue = str(data.keyNumber?.value, 24), keySentence = str(data.keyNumber?.sentence, 200);
  const funText = str(data.funFact?.text, 220);
  return {
    headline: str(data.headline, 120),
    summary: str(data.summary, 400),
    category: str(data.category, 40),
    points: list(data.points, 8, (item) => str(item, 240) || null),
    facts: list(data.facts, 10, (item) => (str(item?.label, 60) && str(item?.value, 160) ? { label: str(item.label, 60), value: str(item.value, 160) } : null)),
    quotes: list(data.quotes, 4, (item) => (str(item?.text, 300) ? { text: str(item.text, 300), by: str(item?.by, 120) } : null)),
    ...(keyValue && keySentence ? { keyNumber: { value: keyValue, sentence: keySentence } } : {}),
    ...(funText ? { funFact: { opener: str(data.funFact?.opener, 60) || "Tahukah kamu?", text: funText } } : {}),
    cover: { label: str(data.cover?.label, 60), title: str(data.cover?.title, 120), subtitle: str(data.cover?.subtitle, 200) },
    pages: list(data.pages, 8, (item) => (str(item?.title, 80) || str(item?.body, 240) ? { title: str(item?.title, 80), body: str(item?.body, 240) } : null)),
    cta: str(data.cta, 120),
  };
}

/** Without the AI: the feed's own words, so the pages are never empty. */
export function fallbackBrief(input: BedahInput): Omit<ContentBrief, "images" | "webSources" | "article"> {
  const summary = (input.article?.description || input.feed.summary || "").slice(0, 400);
  return { ...EMPTY_CONTENT_BRIEF, headline: input.feed.title.slice(0, 120), summary, cover: { label: "", title: input.feed.title.slice(0, 120), subtitle: summary.slice(0, 200) }, pages: summary ? [{ title: "", body: summary.slice(0, 240) }] : [] };
}

// --- filling the pages -----------------------------------------------------------------------------

type SlideType = "cover" | "textImage" | "quote" | "closing";
export interface SlideRow { id: string; position: number; templateSlideType: string; content: Record<string, any>; styleOverrides?: Record<string, any> | null }
/** styleOverrides: only on a page the plan adds (its arrangement). */
export interface PlannedSlide { id?: string; templateSlideType: string; content: Record<string, any>; styleOverrides?: Record<string, unknown> }

const empty = (value: unknown) => value === undefined || value === null || String(value).trim() === "";
/** Only fields still empty take the brief's copy: a person's text is never replaced. */
function fill(content: Record<string, any>, patch: Record<string, unknown>): Record<string, any> {
  const next = { ...content };
  for (const [key, value] of Object.entries(patch)) if (!empty(value) && empty(next[key])) next[key] = value;
  return next;
}

/** The first fact whose label names it, when its value is short enough for one line. Never a score or a rating. */
function factLike(facts: ContentBrief["facts"], label: RegExp, max: number): string | undefined {
  return facts.find((fact) => label.test(fact.label) && !/skor|nilai|rating|score/i.test(fact.label) && fact.value.length <= max)?.value;
}
const WORK_FACT = /^(judul|karya|game|gim|film|anime|serial|series|manga|komik|album|lagu)\b/i;
const DATE_FACT = /tanggal|rilis|tayang|jadwal|premier/i;
const PLACE_FACT = /platform|konsol|tersedia|bioskop|streaming|kanal/i;

/**
 * The output's pages with the brief's copy and the article's images. A carousel gets one content
 * page per brief page (added before the closing page, or empty extra ones removed); a single image
 * takes the copy its layout reads (a Fakta + angka post takes the key number, a Kutipan the quote).
 */
export function planSlides(slides: SlideRow[], input: { templateId: string; imageMode: string; brief: Omit<ContentBrief, "images" | "webSources" | "article">; imageIds: string[]; siteName: string }): PlannedSlide[] {
  const { brief, imageIds, siteName } = input;
  const layout = bincangLayoutFor(input.templateId);
  const mkLayout = stikerLayoutFor(input.templateId);
  const cleanLayout = cleanLayoutFor(input.templateId);
  const cahaya = cahayaLayoutFor(input.templateId);
  const arcade = arcadeLayoutFor(input.templateId);
  const ordered = [...slides].sort((a, b) => a.position - b.position);
  const credit = { source: siteName };
  if (input.imageMode === "single" || ordered.length <= 1) {
    const first = ordered[0];
    if (!first) return [];
    const quote = brief.quotes[0];
    const patch: Record<string, unknown> =
      layout === "fakta-angka" ? { title: brief.keyNumber?.sentence || brief.cover.title || brief.headline, subtitle: brief.keyNumber?.value }
      : layout === "fakta-gelembung" ? { title: brief.funFact?.text || brief.summary, subtitle: brief.funFact?.opener }
      : layout === "kutipan" ? { title: quote?.text || brief.cover.title, subtitle: quote?.by }
      : layout === "peringkat" ? { badge: brief.cover.label || brief.category, title: brief.cover.title || brief.headline, subtitle: brief.points.slice(0, 5).join("\n") }
      : layout === "dulu-sekarang" ? { badge: brief.category }
      // Stiker kit: the badge is a tag label, an episode number or a score, never the brief's category.
      : mkLayout ? { title: brief.cover.title || brief.headline, subtitle: mkLayout === "ulasan" || mkLayout === "hottake" ? brief.summary : brief.cover.subtitle || brief.summary }
      // Berita Kaca: the date and the platforms, when the article gives them; Cahaya and Arcade Berita: the work's name.
      : cahaya === "kaca" ? { title: brief.cover.title || brief.headline, subtitle: factLike(brief.facts, DATE_FACT, 28), source: factLike(brief.facts, PLACE_FACT, 44) }
      : cahaya || arcade ? { title: brief.cover.title || brief.headline, subtitle: cahaya === "kyc" ? "" : factLike(brief.facts, WORK_FACT, 48) }
      // Kutipan + Gambar draws the article's quote; Judul Foto a lead line over its headline.
      : cleanLayout === "kutipan" ? { title: quote?.text || brief.cover.title || brief.headline }
      : cleanLayout ? { title: brief.cover.title || brief.headline, subtitle: brief.cover.subtitle || brief.summary }
      : { badge: brief.cover.label || brief.category, title: brief.cover.title || brief.headline, subtitle: brief.cover.subtitle || brief.summary };
    // The kit's Ulasan and Hot Take use the bottom line for the platform and the call, not the site.
    const keepsSource = mkLayout === "ulasan" || mkLayout === "hottake" || (cahaya !== undefined && !cahayaTakesCredit(cahaya, "cover"));
    return [{ id: first.id, templateSlideType: first.templateSlideType, content: fill(first.content, { ...patch, ...(keepsSource ? {} : credit), image: imageIds[0] }) }];
  }

  const bincangCarousel = layout === "carousel" || layout === "carousel-foto";
  const pages = brief.pages.length ? brief.pages : brief.points.map((point) => ({ title: "", body: point }));
  const items = ordered.filter((slide) => slide.templateSlideType === "textImage");
  const planned: PlannedSlide[] = [];
  let page = 0;
  // Cahaya: glass pages take turns, photo on top then photo below.
  let glassPages = 0;
  const nextItem = (row?: SlideRow): PlannedSlide | null => {
    const copy = pages[page];
    if (!copy && row && empty(row.content.heading) && empty(row.content.body) && empty(row.content.image)) return null;
    const content = fill(row?.content || {}, { heading: copy?.title, body: copy?.body, image: imageIds[page + 1], ...credit });
    page++;
    glassPages++;
    return { id: row?.id, templateSlideType: "textImage", content, ...(cahaya && !row ? { styleOverrides: { chPage: glassPages % 2 ? "bawah" : "atas" } } : {}) };
  };
  /**
   * Cahaya's number page: the article's sentence about its key number, never the number itself (a
   * person types that). Without one an untouched page goes; a page a person wrote on stays as it is.
   */
  const numberPage = (row: SlideRow): PlannedSlide | null => {
    if (["heading", "body", "nkNumber"].some((key) => !empty(row.content[key]))) return { id: row.id, templateSlideType: "textImage", content: row.content };
    return brief.keyNumber ? { id: row.id, templateSlideType: "textImage", content: fill(row.content, { body: brief.keyNumber.sentence, ...credit }) } : null;
  };
  for (const row of ordered) {
    const type = row.templateSlideType as SlideType;
    if (type === "textImage") {
      const item = cahaya && row.styleOverrides?.chPage === "angka" ? numberPage(row) : nextItem(row);
      if (item) planned.push(item);
      // After the last existing content page, the brief's remaining pages follow it.
      if (row === items[items.length - 1]) while (page < Math.min(pages.length, 8)) planned.push(nextItem()!);
      continue;
    }
    if (type === "cover") planned.push({ id: row.id, templateSlideType: type, content: fill(row.content, { ...(mkLayout || cleanLayout || cahaya ? {} : { badge: brief.cover.label || brief.category }), title: brief.cover.title || brief.headline, ...(bincangCarousel || mkLayout || cahaya ? {} : { subtitle: brief.cover.subtitle }), image: imageIds[0], ...(cahaya && !cahayaTakesCredit(cahaya, "cover") ? {} : credit) }) });
    else if (type === "quote") planned.push({ id: row.id, templateSlideType: type, content: fill(row.content, { quote: brief.funFact?.text || brief.quotes[0]?.text, note: brief.funFact ? brief.funFact.opener : brief.quotes[0]?.by }) });
    else if (type === "closing") {
      // No content page at all yet: the brief's pages go before the closing page.
      if (!items.length) while (page < Math.min(pages.length, 8)) planned.push(nextItem()!);
      planned.push({ id: row.id, templateSlideType: type, content: fill(row.content, { cta: brief.cta }) });
    } else planned.push({ id: row.id, templateSlideType: row.templateSlideType, content: row.content });
  }
  if (!items.length && !ordered.some((slide) => slide.templateSlideType === "closing")) while (page < Math.min(pages.length, 8)) planned.push(nextItem()!);
  return planned;
}

// --- the job ---------------------------------------------------------------------------------------

export interface BedahDeps {
  fetchDeps: MonitorFetchDeps;
  ai: (messages: { role: "system" | "user"; content: string }[]) => Promise<string | null>;
  search: (query: string) => Promise<WebGrounding | undefined>;
}

export async function defaultBedahDeps(): Promise<BedahDeps> {
  const settings = await getAiConfig();
  const ai: LyricsAiConfig | null = settings.apiKey ? { provider: settings.provider, apiBase: settings.apiBaseUrl, apiKey: settings.apiKey, model: settings.model, fallbackModel: settings.fallbackModel, maxTokens: settings.maxTokens } : null;
  return {
    // publicFetch: each request goes to the public address it checked (no DNS rebinding inward).
    fetchDeps: { fetch: publicFetch as unknown as typeof fetch, resolveHost: async (host) => (await lookup(host, { all: true })).map((entry) => entry.address) },
    ai: (messages) => chatJson(ai, messages, { timeoutMs: 120_000, maxTokens: 4096 }),
    search: (query) => (settings.apiKey ? searchWebForCaption(settings.apiBaseUrl, settings.apiKey, query, 15_000, settings.searchApiKey || undefined) : Promise.resolve(undefined)),
  };
}

async function saveBrief(contentId: string, patch: { status: string; sourceUrl?: string; siteName?: string; data?: ContentBrief; error?: string | null }) {
  const [existing] = await db.select({ id: schema.contentBriefs.id }).from(schema.contentBriefs).where(eq(schema.contentBriefs.contentId, contentId)).limit(1);
  const values = { ...patch, updatedAt: new Date() } as Record<string, any>;
  if (existing) await db.update(schema.contentBriefs).set(values).where(eq(schema.contentBriefs.id, existing.id));
  else await db.insert(schema.contentBriefs).values({ id: `brf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, contentId, ...values } as any);
}

/** The article's pictures as content images (deduplicated by checksum), in the article's order. */
async function importImages(contentId: string, urls: string[], deps: BedahDeps): Promise<Array<{ url: string; assetId?: string }>> {
  const storage = getStorageProvider();
  const existing = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId));
  const result: Array<{ url: string; assetId?: string }> = [];
  for (const [index, url] of urls.slice(0, MAX_IMAGES).entries()) {
    try {
      const image = await fetchImage(url, deps.fetchDeps);
      const checksum = createHash("sha256").update(image.bytes).digest("hex");
      const known = existing.find((asset) => (asset.metadata as any)?.sourceChecksum === checksum);
      if (known) { result.push({ url, assetId: known.id }); continue; }
      const avif = image.mimeType === "image/avif";
      const ext = avif ? "jpg" : image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
      const mimeType = avif ? "image/jpeg" : image.mimeType;
      const filename = `artikel-${index + 1}-${checksum.slice(0, 10)}.${ext}`;
      const tmp = path.join(os.tmpdir(), `bedah-${checksum.slice(0, 16)}.${ext}`);
      const raw = path.join(os.tmpdir(), `bedah-${checksum.slice(0, 16)}.avif`);
      try {
        // AVIF (what some CDNs send anyway) becomes a JPEG every renderer reads.
        if (avif) {
          await fs.writeFile(raw, image.bytes);
          await runRenderProcess("ffmpeg", ["-y", "-i", raw, "-frames:v", "1", "-q:v", "2", tmp], { timeoutMs: 60_000 });
        } else await fs.writeFile(tmp, image.bytes);
        const storageKey = StoragePath.sourceMedia(contentId, filename);
        await storage.putFile(storageKey, tmp, mimeType);
        const id = `ast_${Date.now()}_bdh_${index}`;
        await db.insert(schema.mediaAssets).values({
          id, contentId, role: "source", type: "image", mimeType, storageKey, originalFilename: filename,
          metadata: { provider: "bedah", sourceUrl: image.url, sourceChecksum: checksum, byteSize: image.bytes.byteLength, importedAt: new Date().toISOString() },
        });
        result.push({ url, assetId: id });
      } finally {
        await fs.rm(tmp, { force: true });
        await fs.rm(raw, { force: true });
      }
    } catch (error) {
      console.warn(`[bedah] image skipped (${url}):`, error instanceof Error ? error.message : error);
      result.push({ url });
    }
  }
  return result;
}

/** The text the caption is written from: the article's substance and its link (kept short). */
export function captionSourceText(feedTitle: string, brief: ContentBrief, url: string): string {
  return [
    brief.headline.replace(/\*\*/g, "") || feedTitle,
    brief.summary,
    brief.points.map((point) => `- ${point}`).join("\n"),
    brief.facts.map((fact) => `${fact.label}: ${fact.value}`).join("\n"),
    brief.quotes.map((quote) => `"${quote.text}"${quote.by ? ` — ${quote.by}` : ""}`).join("\n"),
    `Sumber: ${url}`,
  ].filter(Boolean).join("\n\n").slice(0, 4000);
}

export async function runBedah(contentId: string, deps: BedahDeps): Promise<ContentBrief | null> {
  const [content] = await db.select().from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
  if (!content) throw new Error(`Content ${contentId} not found`);
  const url = await articleUrlFor(contentId, content.sourceText);
  const siteName = siteNameFromUrl(url);
  await db.update(schema.contents).set({ contentStatus: ContentStatus.PREPARING, updatedAt: new Date() }).where(eq(schema.contents.id, contentId));
  await saveBrief(contentId, { status: "pending", sourceUrl: url || undefined, siteName: siteName || undefined, error: null });
  try {
    // The feed's words (the text is "title\n\nsummary\n\nSumber: url").
    const [feedTitle, ...rest] = (content.sourceText || content.title || "").split(/\n\n/);
    const feed = { title: (content.title || feedTitle || "").trim(), summary: rest.filter((part) => !SOURCE_LINE.test(part)).join("\n\n").trim() };
    let article: ArticlePage | null = null;
    if (url) article = await fetchArticle(url, deps.fetchDeps).catch((error) => { console.warn(`[bedah] article not read (${url}):`, error?.message || error); return null; });
    // "Dari link" contents start titled with the link itself: the article's own title replaces it.
    if (/^https?:\/\//i.test(feed.title) && !content.titleLocked) {
      const title = cleanArticleTitle(article?.title || "", article?.siteName || siteName) || feed.title;
      feed.title = title;
      if (title !== content.title) await db.update(schema.contents).set({ title: title.slice(0, 500), updatedAt: new Date() }).where(eq(schema.contents.id, contentId));
    }
    const web = await deps.search((article?.title || feed.title).slice(0, 200)).catch(() => undefined);

    const outputs = (await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId)))
      .filter((output) => output.type === "carousel" && imageDesignForTemplate(output.templateId || ""));
    const slidesByOutput = new Map<string, SlideRow[]>();
    for (const output of outputs) {
      slidesByOutput.set(output.id, (await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id)).orderBy(asc(schema.carouselSlides.position))) as any);
    }
    const wanted = Math.max(3, ...[...slidesByOutput.values()].map((slides) => slides.filter((slide) => slide.templateSlideType === "textImage").length));
    const topic = (await workspaceBrand(content.workspaceId).catch(() => null))?.topic || "";
    const input: BedahInput = { url, siteName, feed, article, web, pages: Math.min(wanted, 6), topic };
    const reading = parseBedahReply(await deps.ai(buildBedahMessages(input))) || fallbackBrief(input);
    const images = article ? await importImages(contentId, article.images, deps) : [];
    const brief: ContentBrief = {
      ...reading, images,
      webSources: (web?.sources || []).slice(0, 6).map((source) => ({ title: source.title, url: source.uri })),
      article: { title: article?.title || feed.title, siteName: article?.siteName || siteName, publishedAt: article?.publishedAt, read: Boolean(article?.text), words: article?.text ? article.text.split(/\s+/).length : 0 },
    };
    const imageIds = images.map((image) => image.assetId).filter((id): id is string => Boolean(id));

    for (const output of outputs) {
      const config = (output.config || {}) as Record<string, any>;
      // Copy the system placed at creation (autoSeed: the feed title) is not a person's text.
      const seed = config.autoSeed && !config.aiSynced ? (config.autoSeed as Record<string, any>) : null;
      // The cover's "KULTUR" badge is the editor's own placeholder too.
      const slides = (slidesByOutput.get(output.id) || []).map((slide, index) => index === 0 && seed
        ? { ...slide, content: Object.fromEntries(Object.entries(slide.content || {}).filter(([key, value]) => (!(key in seed) || value !== seed[key] || key === "source") && !(key === "badge" && value === "KULTUR"))) }
        : slide);
      const plan = planSlides(slides, { templateId: output.templateId || "", imageMode: String((output.config as any)?.imageMode || "carousel"), brief, imageIds, siteName });
      const keep = new Set(plan.map((slide) => slide.id).filter(Boolean));
      for (const slide of slides) if (!keep.has(slide.id)) await db.delete(schema.carouselSlides).where(eq(schema.carouselSlides.id, slide.id));
      for (const [index, slide] of plan.entries()) {
        if (slide.id) await db.update(schema.carouselSlides).set({ position: index + 1, content: slide.content, updatedAt: new Date() }).where(eq(schema.carouselSlides.id, slide.id));
        else await db.insert(schema.carouselSlides).values({ id: `sld_${Date.now()}_${index + 1}_${Math.random().toString(36).slice(2, 5)}`, outputId: output.id, position: index + 1, templateSlideType: slide.templateSlideType, content: slide.content, styleOverrides: slide.styleOverrides || {}, createdAt: new Date(), updatedAt: new Date() });
      }
      // Bedah is this output's AI copy: the caption step leaves its pages alone.
      await db.update(schema.contentOutputs).set({ config: { ...config, aiSynced: true }, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, output.id));
    }

    await saveBrief(contentId, { status: "ready", sourceUrl: url || undefined, siteName: brief.article.siteName || siteName || undefined, data: brief, error: null });
    // The caption is written from the article's substance (CONTENT_PROCESS), not from the feed blurb.
    if (brief.summary || brief.points.length) {
      await db.update(schema.contents).set({ sourceText: captionSourceText(feed.title, brief, url || ""), updatedAt: new Date() }).where(eq(schema.contents.id, contentId));
    }
    return brief;
  } catch (error) {
    // Best effort: the content still gets its caption; the brief says what went wrong.
    console.warn(`[bedah] ${contentId} failed:`, error instanceof Error ? error.message : error);
    await saveBrief(contentId, { status: "failed", error: error instanceof Error ? error.message.slice(0, 500) : "Bedah gagal." });
    return null;
  } finally {
    // Captions, metadata and the content's status follow the usual processing.
    await contentEngine.enqueueJob(JobType.CONTENT_PROCESS, { contentId });
  }
}
