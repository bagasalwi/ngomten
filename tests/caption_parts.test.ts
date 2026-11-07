import { describe, expect, it } from "bun:test";
import {
  applyCaptionEdit,
  applyCaptionPart,
  buildPartRewriteMessages,
  captionFromStored,
  captionPartNotes,
  cleanRewrittenPart,
  CaptionRewriteError,
  normalizeHashtags,
  parseRenderedCaption,
  renderStructuredCaption,
  rewriteCaptionPart,
  rewriteInstruction,
  sanitizeStructuredCaption,
  type ChatMessage,
} from "../packages/caption-engine/src";
import type { StructuredCaption } from "../packages/shared/src";

const DISCLAIMER = "Konten ini dibuat untuk informasi dan hiburan.";
const BASE: StructuredCaption = (() => {
  const caption: StructuredCaption = {
    headline: "Frieren Season 2 Resmi Tayang",
    hook: "Perjalanan Frieren berlanjut Januari nanti.",
    body: "Musim kedua kembali digarap Madhouse.\n\nCeritanya melanjutkan ujian penyihir kelas satu.",
    metadata: { title: "Frieren: Beyond Journey's End", studio: "Madhouse", genreStatus: "Fantasy / Upcoming", release: "Januari 2026" },
    engagement: "Momen mana yang paling kamu tunggu?",
    copyright: ["© Kanehito Yamada, Tsukasa Abe / Shogakukan / Frieren Production Committee"],
    disclaimer: DISCLAIMER,
    hashtags: ["#frieren", "#anime", "#madhouse", "#fantasy", "#mokultur"],
    renderedCaption: "",
  };
  caption.renderedCaption = renderStructuredCaption(caption);
  return caption;
})();

describe("per-part merge keeps text and parts the same caption", () => {
  it("replacing one part re-renders the copy-paste text; the rest is untouched", () => {
    const next = applyCaptionPart(BASE, "hook", "Frieren balik lagi — dan kali ini lebih emosional.");
    expect(next.hook).toBe("Frieren balik lagi , dan kali ini lebih emosional.");
    expect(next.body).toBe(BASE.body);
    expect(next.renderedCaption).toBe(renderStructuredCaption(next));
    expect(next.renderedCaption.startsWith("Frieren balik lagi")).toBe(true);
    expect(next.renderedCaption).toContain("Anime/Film: Frieren: Beyond Journey's End");
  });

  it("metadata merges field by field; copyright and hashtags take text", () => {
    const meta = applyCaptionPart(BASE, "metadata", { release: "10 Januari 2026" });
    expect(meta.metadata).toEqual({ ...BASE.metadata, release: "10 Januari 2026" });
    const tags = applyCaptionPart(BASE, "hashtags", "#Frieren, anime  #MADHOUSE #frieren");
    expect(tags.hashtags).toEqual(["#frieren", "#anime", "#madhouse"]);
    expect(captionPartNotes(tags).hashtags).toBe("Ada 3 hashtag; profil caption meminta tepat 5.");
    const rights = applyCaptionPart(BASE, "copyright", "© Satu\n\n  © Dua  ");
    expect(rights.copyright).toEqual(["© Satu", "© Dua"]);
    expect(rights.renderedCaption).toContain("© Satu\n© Dua");
  });

  it("the headline never enters the copy-paste text", () => {
    const next = applyCaptionPart(BASE, "headline", "## Judul Baru\nbaris dua");
    expect(next.headline).toBe("## Judul Baru baris dua");
    expect(next.renderedCaption).not.toContain("Judul Baru");
  });

  it("normalizeHashtags: lowercase, #, no punctuation, once each", () => {
    expect(normalizeHashtags(["#Anime!", "anime", "Ánime2026", ""])).toEqual(["#anime", "#ánime2026"]);
  });

  it("sanitize fills missing fields from the stored caption and types everything", () => {
    const next = sanitizeStructuredCaption({ hook: 42, hashtags: "#a #b" }, BASE);
    expect(next.hook).toBe("42");
    expect(next.body).toBe(BASE.body);
    expect(next.hashtags).toEqual(["#a", "#b"]);
    expect(next.renderedCaption).toBe(renderStructuredCaption(next));
  });
});

describe("free text read back into parts", () => {
  it("parse(render(caption)) gives the same parts", () => {
    const parsed = parseRenderedCaption(BASE.renderedCaption, BASE);
    expect(parsed).toMatchObject({ hook: BASE.hook, body: BASE.body, engagement: BASE.engagement, copyright: BASE.copyright, disclaimer: DISCLAIMER, hashtags: BASE.hashtags, metadata: BASE.metadata, headline: BASE.headline });
    expect(parsed.renderedCaption).toBe(BASE.renderedCaption);
  });

  it("an edited text: new paragraph in the body, a second question, TBA as empty", () => {
    const text = BASE.renderedCaption
      .replace("Ceritanya melanjutkan", "Paragraf tambahan.\n\nCeritanya melanjutkan")
      .replace("Release: Januari 2026", "Release: TBA");
    const parsed = parseRenderedCaption(text, BASE);
    expect(parsed.body.split("\n\n")).toHaveLength(3);
    expect(parsed.metadata.release).toBe("");
    // An unknown field is left out of the text (no "Release: TBA" line).
    expect(renderStructuredCaption(parsed)).toBe(text.replace("\nRelease: TBA", ""));
  });

  it("a text without a data block: first paragraph is the hook, last of three the question", () => {
    const parsed = parseRenderedCaption("Satu.\n\nDua.\n\nTiga?\n\n#a #b", { headline: "H" });
    expect(parsed).toMatchObject({ headline: "H", hook: "Satu.", body: "Dua.", engagement: "Tiga?", hashtags: ["#a", "#b"] });
  });

  it("captionFromStored: matching parts are used; a text edited after them wins", () => {
    expect(captionFromStored(BASE, BASE.renderedCaption).hook).toBe(BASE.hook);
    expect(captionFromStored(JSON.stringify(BASE), BASE.renderedCaption).hook).toBe(BASE.hook);
    const edited = BASE.renderedCaption.replace(BASE.hook, "Pembuka yang ditulis ulang manual.");
    const fromText = captionFromStored(BASE, edited);
    expect(fromText.hook).toBe("Pembuka yang ditulis ulang manual.");
    expect(fromText.headline).toBe(BASE.headline);
    // A legacy caption without parts.
    expect(captionFromStored({}, BASE.renderedCaption).engagement).toBe(BASE.engagement);
  });
});

describe("saving an edit (PATCH body)", () => {
  it("parts: merged over the stored caption, text rendered from them", () => {
    const result = applyCaptionEdit({ structuredContent: { engagement: "Kamu tim Fern atau Stark?" } }, BASE);
    if ("error" in result) throw new Error(result.error);
    expect(result.caption.engagement).toBe("Kamu tim Fern atau Stark?");
    expect(result.caption.hook).toBe(BASE.hook);
    expect(result.caption.renderedCaption).toBe(renderStructuredCaption(result.caption));
  });

  it("whole text: kept as typed, parts read from it, headline from the parts sent", () => {
    const text = BASE.renderedCaption.replace(BASE.engagement, "Siapa karakter favoritmu?");
    const result = applyCaptionEdit({ renderedContent: text, structuredContent: { headline: "Judul Baru" } }, BASE);
    if ("error" in result) throw new Error(result.error);
    expect(result.caption.renderedCaption).toBe(text);
    expect(result.caption.engagement).toBe("Siapa karakter favoritmu?");
    expect(result.caption.headline).toBe("Judul Baru");
    expect(renderStructuredCaption(result.caption)).toBe(text);
  });

  it("refuses empty, oversized and missing edits with Indonesian messages", () => {
    expect(applyCaptionEdit({ renderedContent: "   " }, BASE)).toEqual({ error: "Caption tidak boleh kosong." });
    expect(applyCaptionEdit({}, BASE)).toEqual({ error: "Tidak ada perubahan caption yang dikirim." });
    expect(applyCaptionEdit({ renderedContent: "a ".repeat(3000) }, BASE)).toEqual({ error: "Caption maksimal 5000 karakter." });
  });
});

describe("Tulis ulang bagian ini", () => {
  it("messages carry the whole caption as context and ask for one part only", () => {
    const messages = buildPartRewriteMessages({ caption: BASE, part: "hook", instruction: rewriteInstruction("singkat", ""), styleGuide: "Gaya santai.", language: "id" });
    expect(messages).toHaveLength(2);
    expect(messages[0].content).toContain("SATU bagian");
    expect(messages[1].content).toContain(`## ${BASE.headline}`);
    expect(messages[1].content).toContain(BASE.renderedCaption);
    expect(messages[1].content).toContain("BAGIAN YANG DITULIS ULANG: Pembuka");
    expect(messages[1].content).toContain(`TEKS BAGIAN INI SEKARANG:\n${BASE.hook}`);
    expect(messages[1].content).toContain("separuh panjang semula");
    expect(messages[1].content).toContain("PANDUAN GAYA WORKSPACE");
  });

  it("instructions: chips and own words combine; nothing given asks for another version", () => {
    expect(rewriteInstruction("santai", "sebut tanggalnya")).toContain("santai");
    expect(rewriteInstruction("santai", "sebut tanggalnya")).toContain("sebut tanggalnya");
    expect(rewriteInstruction("tidak-ada", "")).toContain("versi lain");
  });

  it("cleans labels, quotes, thinking and headline marks from the answer", () => {
    expect(cleanRewrittenPart("hook", "<think>x</think>Pembuka baru: \"Frieren kembali — lebih hangat.\"")).toBe("Frieren kembali , lebih hangat.");
    expect(cleanRewrittenPart("headline", "## Frieren Pulang ke Layar.\nPenjelasan tambahan")).toBe("Frieren Pulang ke Layar");
    expect(cleanRewrittenPart("engagement", "**Ajakan:** Kamu tim siapa?")).toBe("Kamu tim siapa?");
    expect(cleanRewrittenPart("body", "Paragraf satu.\n\n\n\nParagraf dua.")).toBe("Paragraf satu.\n\nParagraf dua.");
  });

  it("one chat call; the new text merges into the draft and re-renders", async () => {
    const calls: ChatMessage[][] = [];
    const text = await rewriteCaptionPart({ caption: BASE, part: "engagement", instruction: "Lebih santai." }, async (messages) => { calls.push(messages); return "Ajakan: Kamu paling nunggu adegan apa?"; });
    expect(calls).toHaveLength(1);
    expect(text).toBe("Kamu paling nunggu adegan apa?");
    const merged = applyCaptionPart(BASE, "engagement", text);
    expect(merged.renderedCaption).toContain("Kamu paling nunggu adegan apa?");
    expect(merged.renderedCaption).not.toContain(BASE.engagement);
  });

  it("no AI, no answer or an empty answer: an Indonesian error", async () => {
    await expect(rewriteCaptionPart({ caption: BASE, part: "hook", instruction: "x" }, null)).rejects.toThrow(CaptionRewriteError);
    await expect(rewriteCaptionPart({ caption: BASE, part: "hook", instruction: "x" }, async () => null)).rejects.toThrow("AI tidak menjawab");
    await expect(rewriteCaptionPart({ caption: BASE, part: "hook", instruction: "x" }, async () => "  \"\"  ")).rejects.toThrow("AI tidak memberi teks baru");
  });
});
