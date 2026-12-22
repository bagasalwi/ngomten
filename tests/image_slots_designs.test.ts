import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { IMAGE_DESIGNS, IMAGE_SLOT_PLACEHOLDER, parseSlideSlot, renderImageSlideHtml, slideSlotId, type ImageSlideInput } from "../packages/template-engine/src";
import { designCases } from "./image_slots_designs.fixtures";

/** The slots a preview document marks: id, then ":empty" and ":optional" flags, in document order. */
const slotsOf = (html: string) => [...html.matchAll(/data-slot="([^"]+)"([^>]*)>/g)]
  .map((m) => `${m[1]}${m[2].includes(" data-slot-empty") ? ":empty" : ""}${m[2].includes(" data-slot-optional") ? ":optional" : ""}`);
const placeholders = (html: string) => html.split(IMAGE_SLOT_PLACEHOLDER).length - 1;
const preview = (input: ImageSlideInput) => renderImageSlideHtml({ ...input, imageSlots: true, slideId: "sld_17_2_ab" });
const S = (key: string) => `slides.sld_17_2_ab.${key}`;
const cases = new Map(designCases().map((c) => [c.name, c.input]));
const at = (name: string) => cases.get(name)!;

describe("slide slot ids", () => {
  test("address the slide and key, and parse back", () => {
    expect(slideSlotId("sld_1700000000_1_x9z", "image")).toBe("slides.sld_1700000000_1_x9z.image");
    expect(slideSlotId("sld_1", "secondaryImage")).toBe("slides.sld_1.secondaryImage");
    // Without a usable slide id the slot is the bare key.
    expect(slideSlotId(undefined, "tertiaryImage")).toBe("tertiaryImage");
    expect(slideSlotId("bad id.with dots", "image")).toBe("image");
    expect(parseSlideSlot("slides.sld_1.footer")).toEqual({ slideId: "sld_1", key: "footer" });
    expect(parseSlideSlot("image")).toEqual({ slideId: null, key: "image" });
    for (const bad of ["rows.1.still", "slides.sld_1.cover", "slides..image", "slides.sld_1.image.x", "", null]) expect(parseSlideSlot(bad as any)).toBeNull();
  });
});

describe("image slots in every single-image and carousel design (preview only)", () => {
  const designs = [...new Map(IMAGE_DESIGNS.filter((d) => d.design !== "ranking-list").map((d) => [d.id, d])).values()];

  test("every design marks the slide's main image on every slide type, with a placeholder only when empty", () => {
    for (const definition of designs) {
      // Classic White's closing page (logo, call to action, handle) has no photo at all.
      const types = (definition.allowedModes.includes("carousel") ? ["cover", "textImage", "quote", "closing", "fullImage"] : ["cover"])
        .filter((type) => !(definition.id === "tmpl_classic_white_images" && type === "closing"))
        // Bincang draws a photo only in Kabar kultur, Kutipan (the speaker) and the carousel's items.
        .filter((type) => !(["tmpl_bincang_hottake", "tmpl_bincang_peringkat", "tmpl_bincang_versus"].includes(definition.id) || (definition.id === "tmpl_bincang_carousel" && ["cover", "quote", "closing"].includes(type))))
        // The Stiker kit: Hot Take, quote and CTA pages draw no photo.
        .filter((type) => !(definition.id === "tmpl_stiker_hottake" || (definition.id.startsWith("tmpl_stiker_") && ["quote", "closing"].includes(type))))
        // Cahaya: its closing page draws no photo.
        .filter((type) => !(definition.design === "cahaya" && type === "closing"))
        // Tweet: the photo is optional (a "+ Tambah foto" button, see "the slots per design").
        .filter(() => definition.id !== "tmpl_tweet_card");
      for (const type of types) {
        const full = preview(at(`${definition.id}/${type}/full`));
        const empty = preview(at(`${definition.id}/${type}/empty`));
        expect(slotsOf(full)[0]).toBe(S("image"));
        expect(slotsOf(empty)[0]).toBe(`${S("image")}:empty`);
        expect(placeholders(full)).toBe(0);
        expect(placeholders(empty)).toBe(1);
        expect(full.indexOf("<script data-image-slots>")).toBeLessThan(full.indexOf("</head>"));
        expect(full.indexOf("<script data-image-slots>")).toBeGreaterThan(0);
      }
    }
  });

  test("renders and exports carry no slot markup", () => {
    for (const c of designCases()) {
      const html = renderImageSlideHtml({ ...c.input, slideId: "sld_17_2_ab" });
      expect(html).not.toContain("data-slot");
      expect(html).not.toContain("ms-slot");
      expect(html).not.toContain(IMAGE_SLOT_PLACEHOLDER);
    }
  });

  test("the slots per design", () => {
    const expected: Record<string, string[]> = {
      "tmpl_single_image/cover/full": [S("image")],
          "tmpl_quote_card/cover/full": [S("image")],
      "tmpl_quote_card/cover/custom-footer": [S("image"), S("footer")],
      // Tweet: a tweet without a photo offers "+ Tambah foto" instead of a placeholder.
      "tmpl_tweet_card/cover/full": [S("image")],
      "tmpl_tweet_card/cover/empty": [`${S("image")}:empty:optional`],
      "tmpl_tweet_card/cover/custom-footer": [S("image"), S("footer")],
  "tmpl_news_poster_images/cover/full": [S("image")],
      "tmpl_classic_white_images/cover/full": [S("image")],
      // Spotlight and Editorial V1: the inset, or a "+ Foto inset" button without one.
      "tmpl_spotlight_images/cover/full": [S("image"), S("secondaryImage")],
      "tmpl_spotlight_images/cover/primary-only": [S("image"), `${S("secondaryImage")}:empty:optional`],
      "tmpl_carousel_editorial_v1/textImage/full": [S("image"), S("secondaryImage")],
      "tmpl_carousel_editorial_v1/fullImage/full": [S("image")],
      "tmpl_news_new_images/cover/full": [S("image"), S("secondaryImage"), S("tertiaryImage")],
      "tmpl_fact_card_images/cover/full": [S("image")],
      "tmpl_cinema_images/cover/full": [S("image")],
      "tmpl_notes_images/closing/full": [S("image")],
      // A custom footer: its slot (a placeholder until uploaded) in the designs that draw a footer.
      "tmpl_single_image/cover/custom-footer": [S("image"), S("footer")],
      "tmpl_classic_white_images/cover/custom-footer-empty": [S("image"), `${S("footer")}:empty:optional`],
      "tmpl_news_new_images/cover/custom-footer-empty": [S("image"), S("secondaryImage"), S("tertiaryImage"), `${S("footer")}:empty:optional`],
      "tmpl_spotlight_images/cover/custom-footer-empty": [S("image"), S("secondaryImage")],
    };
    for (const [name, slots] of Object.entries(expected)) expect([name, slotsOf(preview(at(name)))]).toEqual([name, slots]);
    expect(placeholders(preview(at("tmpl_classic_white_images/cover/custom-footer-empty")))).toBe(1);
  });

  test("News New: each source keeps its own slot when another is empty", () => {
    const expected: Record<number, string[]> = {
      0: [`${S("image")}:empty`, `${S("secondaryImage")}:empty:optional`, `${S("tertiaryImage")}:empty:optional`],
      1: [S("image"), `${S("secondaryImage")}:empty:optional`, `${S("tertiaryImage")}:empty:optional`],
      // Only the second source: it fills the first panel but stays "Gambar 2"; Gambar 1 is required.
      2: [S("secondaryImage"), `${S("image")}:empty`, `${S("tertiaryImage")}:empty:optional`],
      5: [S("image"), S("tertiaryImage"), `${S("secondaryImage")}:empty:optional`],
      7: [S("image"), S("secondaryImage"), S("tertiaryImage")],
    };
    for (const [mask, slots] of Object.entries(expected)) expect(slotsOf(preview(at(`news-new/mask-${mask}`)))).toEqual(slots);
    const html = preview(at("news-new/mask-2"));
    expect(html).toContain('data-slot-label="Gambar 2"');
    expect(html).toContain("panel panel-1");
    expect(html).not.toContain("panel panel-2");
  });

  test("the preview keeps the render's composition", () => {
    // Same layout classes and images as the render; only slot markup is added.
    const strip = (html: string) => html.replace(/<style data-image-slots>[\s\S]*?<\/script>/, "").replace(/ data-slot[a-z-]*(="[^"]*")?/g, "").replace(/<div class="ms-slot-adds"[\s\S]*?<\/div><\/div>/g, "").replace(' style="position:relative"', "");
    for (const name of ["tmpl_single_image/cover/full", "tmpl_classic_white_images/cover/full", "tmpl_spotlight_images/cover/full", "news-new/mask-5", "tmpl_fact_card_images/cover/full", "tmpl_cinema_images/cover/full", "tmpl_news_poster_images/fullImage/full"]) {
      expect([name, strip(preview(at(name)))]).toEqual([name, renderImageSlideHtml({ ...at(name), slideId: "sld_17_2_ab" })]);
    }
  });
});

/**
 * Image slots in every single-image and carousel design: renders and exports (no imageSlots flag)
 * stay byte for byte what they were before the designs had slots. Hashes recorded at 676e1f3 (Stiker and
 * Bincang retaken 9 Dec 2026 for the generic names: identical to the old HTML but for data-design and,
 * in Bincang, the logo slot drawn from the workspace name); Classic White re-recorded for its refreshed header and headline, then for its bold-word weight (headline.emphasisWeight) and photo layouts (mediaLayout); its quote and closing pages for their own layouts (classic-layouts.ts), then for photo-layout CSS only on pages that use it. Kutipan (quote card) and Tweet (tweet card) recorded when they were added; the Ngobrolin designs (tmpl_nk_*), the Mokultur kit (tmpl_mk_*) and Kutipan + Gambar / Judul Foto likewise.
 */
const sha = (html: string) => createHash("sha256").update(html).digest("hex");
const RECORDED: Record<string, string> = {
  "tmpl_tweet_card/cover/full": "7c6f963da4eea1df0766625ef579137767342b57baecf70b23cf09aa27c65f87",
  "tmpl_tweet_card/cover/empty": "180b904032720889e5756b729cb0e625c4bd15bd35f7638b60ddb494d06e713e",
  "tmpl_tweet_card/cover/primary-only": "7c6f963da4eea1df0766625ef579137767342b57baecf70b23cf09aa27c65f87",
  "tmpl_tweet_card/cover/custom-footer": "a8988bc63a8a16a9a6eddc78aa4a6ddfc9de60e8e725f6755c731c584cc53e3c",
  "tmpl_tweet_card/cover/custom-footer-empty": "b98e69c53daebcb7efb8df2edfdcff11e568210eba5fafd05ea0cad9c5af9828",
  "tmpl_tweet_card/cover/resolved-footer": "f049a0f83bdd04d18f39822d35eb2d7178b8c828812887284d12fbcdad900cb1",
  "tmpl_single_image/cover/full": "3affb5548b31aa051e489ad0be7fa2c6ff40719ccb6def3780432b9185ca5e84",
  "tmpl_single_image/cover/empty": "5f99a62b2ec847fe444296f07270139a272805212b8d44c4f17a95c65d0e0c15",
  "tmpl_single_image/cover/primary-only": "3affb5548b31aa051e489ad0be7fa2c6ff40719ccb6def3780432b9185ca5e84",
  "tmpl_single_image/cover/custom-footer": "cab419f45659df3f13b2320f967a5e440cf878bd8508c21db4ae7dca1eb45b50",
  "tmpl_single_image/cover/custom-footer-empty": "3affb5548b31aa051e489ad0be7fa2c6ff40719ccb6def3780432b9185ca5e84",
  "tmpl_single_image/cover/resolved-footer": "51a96576212db63792f2258b19485d9e301252974aa3eba387bb210308104f5d",
  "tmpl_quote_card/cover/full": "d8034114af7ac2db7bcf9fdf2890af8d89ace57730466823bf59993ca182b4b1",
  "tmpl_quote_card/cover/empty": "ad6bd450ef7d4209b15c75e41ab14fba914a405c32204bce2d1452fff30330c6",
  "tmpl_quote_card/cover/primary-only": "d8034114af7ac2db7bcf9fdf2890af8d89ace57730466823bf59993ca182b4b1",
  "tmpl_quote_card/cover/custom-footer": "fc9089bcff92fa276292fe57ce1911bab242fc4c33d756099deb71ac07ea60b6",
  "tmpl_quote_card/cover/custom-footer-empty": "c4bb9f6b5b571fd03103cf1571d3d5faa2de933d22a43d501d9cabfb4c0cc7f0",
  "tmpl_quote_card/cover/resolved-footer": "33be87090f0b6f94c9f715d1ba6183817a0cc0c9f8363318f561f1dc138ab105",
  "tmpl_bincang_kabar/cover/full": "af54840da3cfefae9f2ff3deb0f949615d18b0a42260259408599f75013d5df4",
  "tmpl_bincang_kabar/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_kabar/cover/primary-only": "af54840da3cfefae9f2ff3deb0f949615d18b0a42260259408599f75013d5df4",
  "tmpl_bincang_kabar/cover/custom-footer": "af54840da3cfefae9f2ff3deb0f949615d18b0a42260259408599f75013d5df4",
  "tmpl_bincang_kabar/cover/custom-footer-empty": "af54840da3cfefae9f2ff3deb0f949615d18b0a42260259408599f75013d5df4",
  "tmpl_bincang_kabar/cover/resolved-footer": "af54840da3cfefae9f2ff3deb0f949615d18b0a42260259408599f75013d5df4",
  "tmpl_bincang_kutipan/cover/full": "aba30bbbc6b346fd38e76d4b4f0541bed236811176954ed0aa2eef35e698a2b7",
  "tmpl_bincang_kutipan/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_kutipan/cover/primary-only": "aba30bbbc6b346fd38e76d4b4f0541bed236811176954ed0aa2eef35e698a2b7",
  "tmpl_bincang_kutipan/cover/custom-footer": "aba30bbbc6b346fd38e76d4b4f0541bed236811176954ed0aa2eef35e698a2b7",
  "tmpl_bincang_kutipan/cover/custom-footer-empty": "aba30bbbc6b346fd38e76d4b4f0541bed236811176954ed0aa2eef35e698a2b7",
  "tmpl_bincang_kutipan/cover/resolved-footer": "aba30bbbc6b346fd38e76d4b4f0541bed236811176954ed0aa2eef35e698a2b7",
  "tmpl_bincang_hottake/cover/full": "a552118133cc27912bf5e6e4be620012ef4d543284f321d31ef4f7a28a411b3a",
  "tmpl_bincang_hottake/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_hottake/cover/primary-only": "a552118133cc27912bf5e6e4be620012ef4d543284f321d31ef4f7a28a411b3a",
  "tmpl_bincang_hottake/cover/custom-footer": "a552118133cc27912bf5e6e4be620012ef4d543284f321d31ef4f7a28a411b3a",
  "tmpl_bincang_hottake/cover/custom-footer-empty": "a552118133cc27912bf5e6e4be620012ef4d543284f321d31ef4f7a28a411b3a",
  "tmpl_bincang_hottake/cover/resolved-footer": "a552118133cc27912bf5e6e4be620012ef4d543284f321d31ef4f7a28a411b3a",
  "tmpl_bincang_peringkat/cover/full": "2fff029e10cde4a07b98d1464bdca2eae42c6dc8483df6d8690c2077995dcff3",
  "tmpl_bincang_peringkat/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_peringkat/cover/primary-only": "2fff029e10cde4a07b98d1464bdca2eae42c6dc8483df6d8690c2077995dcff3",
  "tmpl_bincang_peringkat/cover/custom-footer": "2fff029e10cde4a07b98d1464bdca2eae42c6dc8483df6d8690c2077995dcff3",
  "tmpl_bincang_peringkat/cover/custom-footer-empty": "2fff029e10cde4a07b98d1464bdca2eae42c6dc8483df6d8690c2077995dcff3",
  "tmpl_bincang_peringkat/cover/resolved-footer": "2fff029e10cde4a07b98d1464bdca2eae42c6dc8483df6d8690c2077995dcff3",
  "tmpl_bincang_versus/cover/full": "e1f5ba97b253c2434451e5fb19264f402ccea16f1cd9f8bea5eda49f86f9b441",
  "tmpl_bincang_versus/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_versus/cover/primary-only": "e1f5ba97b253c2434451e5fb19264f402ccea16f1cd9f8bea5eda49f86f9b441",
  "tmpl_bincang_versus/cover/custom-footer": "e1f5ba97b253c2434451e5fb19264f402ccea16f1cd9f8bea5eda49f86f9b441",
  "tmpl_bincang_versus/cover/custom-footer-empty": "e1f5ba97b253c2434451e5fb19264f402ccea16f1cd9f8bea5eda49f86f9b441",
  "tmpl_bincang_versus/cover/resolved-footer": "e1f5ba97b253c2434451e5fb19264f402ccea16f1cd9f8bea5eda49f86f9b441",
  "tmpl_bincang_carousel/cover/full": "f7a49cd2be467df78d1c9522ad89020f188d8d513723a76d29bd49c298134181",
  "tmpl_bincang_carousel/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel/textImage/full": "69306c667d35e627ae2b3d243708f08ebe8fd1ee51428c188703489ce28916c3",
  "tmpl_bincang_carousel/textImage/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel/quote/full": "14911c4797a4c6cca14cd69c1eff2f5de3e732e555549e15d3739da6e1c9f2b4",
  "tmpl_bincang_carousel/quote/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel/closing/full": "2ef17e7a557b84b7e27910067caf353571ceeb9099a9173d478050ecae7b48fc",
  "tmpl_bincang_carousel/closing/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel/fullImage/full": "6d5dc03ed773293d1a3055fd86812350b1c73d6e37c6495d3161bf4561f38696",
  "tmpl_bincang_carousel/fullImage/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel/cover/primary-only": "f7a49cd2be467df78d1c9522ad89020f188d8d513723a76d29bd49c298134181",
  "tmpl_bincang_carousel/cover/custom-footer": "f7a49cd2be467df78d1c9522ad89020f188d8d513723a76d29bd49c298134181",
  "tmpl_bincang_carousel/cover/custom-footer-empty": "f7a49cd2be467df78d1c9522ad89020f188d8d513723a76d29bd49c298134181",
  "tmpl_bincang_carousel/cover/resolved-footer": "f7a49cd2be467df78d1c9522ad89020f188d8d513723a76d29bd49c298134181",
  "tmpl_bincang_berita_penuh/cover/full": "9058219724943ea69b8ab784472de758b95e179a01b736917332c55eb1a76406",
  "tmpl_bincang_berita_penuh/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_berita_penuh/cover/primary-only": "9058219724943ea69b8ab784472de758b95e179a01b736917332c55eb1a76406",
  "tmpl_bincang_berita_penuh/cover/custom-footer": "9058219724943ea69b8ab784472de758b95e179a01b736917332c55eb1a76406",
  "tmpl_bincang_berita_penuh/cover/custom-footer-empty": "9058219724943ea69b8ab784472de758b95e179a01b736917332c55eb1a76406",
  "tmpl_bincang_berita_penuh/cover/resolved-footer": "9058219724943ea69b8ab784472de758b95e179a01b736917332c55eb1a76406",
  "tmpl_bincang_berita_atas/cover/full": "8cfdc313512c0744c57b0e18e48cc4506600fdaf1d1b755dbe5afeb82561436a",
  "tmpl_bincang_berita_atas/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_berita_atas/cover/primary-only": "8cfdc313512c0744c57b0e18e48cc4506600fdaf1d1b755dbe5afeb82561436a",
  "tmpl_bincang_berita_atas/cover/custom-footer": "8cfdc313512c0744c57b0e18e48cc4506600fdaf1d1b755dbe5afeb82561436a",
  "tmpl_bincang_berita_atas/cover/custom-footer-empty": "8cfdc313512c0744c57b0e18e48cc4506600fdaf1d1b755dbe5afeb82561436a",
  "tmpl_bincang_berita_atas/cover/resolved-footer": "8cfdc313512c0744c57b0e18e48cc4506600fdaf1d1b755dbe5afeb82561436a",
  "tmpl_bincang_fakta_angka/cover/full": "e5cf5a7371a2be12550c2df8583f6f1d469160ea6c15b5722ee8ac63f49d74fa",
  "tmpl_bincang_fakta_angka/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_fakta_angka/cover/primary-only": "e5cf5a7371a2be12550c2df8583f6f1d469160ea6c15b5722ee8ac63f49d74fa",
  "tmpl_bincang_fakta_angka/cover/custom-footer": "e5cf5a7371a2be12550c2df8583f6f1d469160ea6c15b5722ee8ac63f49d74fa",
  "tmpl_bincang_fakta_angka/cover/custom-footer-empty": "e5cf5a7371a2be12550c2df8583f6f1d469160ea6c15b5722ee8ac63f49d74fa",
  "tmpl_bincang_fakta_angka/cover/resolved-footer": "e5cf5a7371a2be12550c2df8583f6f1d469160ea6c15b5722ee8ac63f49d74fa",
  "tmpl_bincang_fakta_gelembung/cover/full": "1c558591b2c72e77afa2a7a0a41f77633c19e84034009abcdf5e8bf2d81e3146",
  "tmpl_bincang_fakta_gelembung/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_fakta_gelembung/cover/primary-only": "1c558591b2c72e77afa2a7a0a41f77633c19e84034009abcdf5e8bf2d81e3146",
  "tmpl_bincang_fakta_gelembung/cover/custom-footer": "1c558591b2c72e77afa2a7a0a41f77633c19e84034009abcdf5e8bf2d81e3146",
  "tmpl_bincang_fakta_gelembung/cover/custom-footer-empty": "1c558591b2c72e77afa2a7a0a41f77633c19e84034009abcdf5e8bf2d81e3146",
  "tmpl_bincang_fakta_gelembung/cover/resolved-footer": "1c558591b2c72e77afa2a7a0a41f77633c19e84034009abcdf5e8bf2d81e3146",
  "tmpl_bincang_dulu_sekarang/cover/full": "31e6ce2c648b020d92a81c1e9a27b02d929fbd1c825e7d633eda9491531fcc0a",
  "tmpl_bincang_dulu_sekarang/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_dulu_sekarang/cover/primary-only": "3e7af360a99b20f2c1d345a414df700063b7b62d5f53b2f853f0988a6f4615a0",
  "tmpl_bincang_dulu_sekarang/cover/custom-footer": "31e6ce2c648b020d92a81c1e9a27b02d929fbd1c825e7d633eda9491531fcc0a",
  "tmpl_bincang_dulu_sekarang/cover/custom-footer-empty": "31e6ce2c648b020d92a81c1e9a27b02d929fbd1c825e7d633eda9491531fcc0a",
  "tmpl_bincang_dulu_sekarang/cover/resolved-footer": "31e6ce2c648b020d92a81c1e9a27b02d929fbd1c825e7d633eda9491531fcc0a",
  "tmpl_bincang_carousel_foto/cover/full": "37e39870c9fd5b0f6feeaf8de8eb7abccf16707ac5feec16c6120ca673b5ea8f",
  "tmpl_bincang_carousel_foto/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel_foto/textImage/full": "ab4d0bc477c34c532994cfafdc0d40c47905f329c368a3c453e79ca9d8523877",
  "tmpl_bincang_carousel_foto/textImage/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel_foto/quote/full": "277b05e8ad4e4d83bc8c36dd02accb166dbcc4a668e9552eb64a5676034ea377",
  "tmpl_bincang_carousel_foto/quote/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel_foto/closing/full": "9825b51e04a5596de84c6cc7efe748acb28fdfa7c6a8ebda2633c4368464073c",
  "tmpl_bincang_carousel_foto/closing/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel_foto/fullImage/full": "ea6d18cee8cba7e0b96e6138613f06280ad3ad023689a5bf33c29373116a57a0",
  "tmpl_bincang_carousel_foto/fullImage/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_carousel_foto/cover/primary-only": "37e39870c9fd5b0f6feeaf8de8eb7abccf16707ac5feec16c6120ca673b5ea8f",
  "tmpl_bincang_carousel_foto/cover/custom-footer": "37e39870c9fd5b0f6feeaf8de8eb7abccf16707ac5feec16c6120ca673b5ea8f",
  "tmpl_bincang_carousel_foto/cover/custom-footer-empty": "37e39870c9fd5b0f6feeaf8de8eb7abccf16707ac5feec16c6120ca673b5ea8f",
  "tmpl_bincang_carousel_foto/cover/resolved-footer": "37e39870c9fd5b0f6feeaf8de8eb7abccf16707ac5feec16c6120ca673b5ea8f",
  "tmpl_bincang_reels_review/cover/full": "57e9270421196c837c6b965b04bd51144f8fdf4a65437518d9bffc3d4562c867",
  "tmpl_bincang_reels_review/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_reels_review/cover/primary-only": "57e9270421196c837c6b965b04bd51144f8fdf4a65437518d9bffc3d4562c867",
  "tmpl_bincang_reels_review/cover/custom-footer": "57e9270421196c837c6b965b04bd51144f8fdf4a65437518d9bffc3d4562c867",
  "tmpl_bincang_reels_review/cover/custom-footer-empty": "57e9270421196c837c6b965b04bd51144f8fdf4a65437518d9bffc3d4562c867",
  "tmpl_bincang_reels_review/cover/resolved-footer": "57e9270421196c837c6b965b04bd51144f8fdf4a65437518d9bffc3d4562c867",
  "tmpl_bincang_reels_ngobrol/cover/full": "8e94aa34c805fb1f67b558a8bf9fe493eae43956409bfea2d68f66ecd658bd96",
  "tmpl_bincang_reels_ngobrol/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_reels_ngobrol/cover/primary-only": "8e94aa34c805fb1f67b558a8bf9fe493eae43956409bfea2d68f66ecd658bd96",
  "tmpl_bincang_reels_ngobrol/cover/custom-footer": "8e94aa34c805fb1f67b558a8bf9fe493eae43956409bfea2d68f66ecd658bd96",
  "tmpl_bincang_reels_ngobrol/cover/custom-footer-empty": "8e94aa34c805fb1f67b558a8bf9fe493eae43956409bfea2d68f66ecd658bd96",
  "tmpl_bincang_reels_ngobrol/cover/resolved-footer": "8e94aa34c805fb1f67b558a8bf9fe493eae43956409bfea2d68f66ecd658bd96",
  "tmpl_bincang_reels_kenapa/cover/full": "16433c329a4969c11720c1ebdea594a65acfee0611e65984a45ba72cc72f96bd",
  "tmpl_bincang_reels_kenapa/cover/empty": "7fe9ac1eea1a278ca8dd8623e70056ac03e5cc4de12b1b15b69f0b6036b4536b",
  "tmpl_bincang_reels_kenapa/cover/primary-only": "16433c329a4969c11720c1ebdea594a65acfee0611e65984a45ba72cc72f96bd",
  "tmpl_bincang_reels_kenapa/cover/custom-footer": "16433c329a4969c11720c1ebdea594a65acfee0611e65984a45ba72cc72f96bd",
  "tmpl_bincang_reels_kenapa/cover/custom-footer-empty": "16433c329a4969c11720c1ebdea594a65acfee0611e65984a45ba72cc72f96bd",
  "tmpl_bincang_reels_kenapa/cover/resolved-footer": "16433c329a4969c11720c1ebdea594a65acfee0611e65984a45ba72cc72f96bd",
  "tmpl_news_poster_images/cover/full": "7f01239726ab6c9a07f849c8a4fd94264ce16e7bd7ba55bd8a7be55b6df21e83",
  "tmpl_news_poster_images/cover/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_news_poster_images/textImage/full": "ce8e132751aaf14916ac7231fe9429b18340c4e7adf2589d6520f5b7ee29fef6",
  "tmpl_news_poster_images/textImage/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_news_poster_images/quote/full": "a5330423d07598a0e8f77155484a1ca13fc2a16127a15486b1e05a37a948a75d",
  "tmpl_news_poster_images/quote/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_news_poster_images/closing/full": "a560740be0b0d42e492d36a728915bcae4a5f04f65d944cb432520227b4f7e09",
  "tmpl_news_poster_images/closing/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_news_poster_images/fullImage/full": "b95b7454878235c1b159ee3a980615e2b79afd706e83f100340178914efb52f4",
  "tmpl_news_poster_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_news_poster_images/cover/primary-only": "7f01239726ab6c9a07f849c8a4fd94264ce16e7bd7ba55bd8a7be55b6df21e83",
  "tmpl_news_poster_images/cover/custom-footer": "a140f0e30c18ba4bc399bbb544358ae842f84647b8a54bff999cba1595b3f57b",
  "tmpl_news_poster_images/cover/custom-footer-empty": "672c730f281fbc87a10803a4df3735825335ebbc5398f9e3170b2922209ccc78",
  "tmpl_news_poster_images/cover/resolved-footer": "8c73e3a97855c00ebdeffee840688450b3bcf8349e9309135d27a135c84c46f6",
  "tmpl_classic_white_images/cover/full": "83ab5c585c4c482dd113d0f28d51d6a268556562cb3bd9bdcfde9e37914e7437",
  "tmpl_classic_white_images/cover/empty": "240c0a2fb9cedb1d1c806ca0faa8b690db3797683a2bd3621c560cfb0d5fcc51",
  "tmpl_classic_white_images/textImage/full": "223f08c95390a0ced506bffc70da081359cef5fa5c7ebec8a19b0ade525dcc25",
  "tmpl_classic_white_images/textImage/empty": "240c0a2fb9cedb1d1c806ca0faa8b690db3797683a2bd3621c560cfb0d5fcc51",
  "tmpl_classic_white_images/quote/full": "cf9bb4260debecc0ec4861bdd73de7b5200bda994cc05aa69e0b968e8cc25e7a",
  "tmpl_classic_white_images/quote/empty": "af953c3dbf7697a869131d7d94fa87d513aa54816d816d42431c6011711b1996",
  "tmpl_classic_white_images/closing/full": "ee435282679c1259ad8100865f6c380c0c3b50ff591cc2e5a109d9028f6421fa",
  "tmpl_classic_white_images/closing/empty": "5d1e3c1a2b0005f1d2520d7d0f3f38d45cc2dd317ced1e56262484f5c283e1b8",
  "tmpl_classic_white_images/fullImage/full": "172fc47620f0a93f166146b60767ca11df32537077cae451efc32d5f25bef4e8",
  "tmpl_classic_white_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_classic_white_images/cover/primary-only": "83ab5c585c4c482dd113d0f28d51d6a268556562cb3bd9bdcfde9e37914e7437",
  "tmpl_classic_white_images/cover/custom-footer": "7090fbf7c27ac03c641b4affba2cc57d1865c13db0934689a49f5c9cf9ba20e7",
  "tmpl_classic_white_images/cover/custom-footer-empty": "4374e2a86f9422f2d9b8e10c1a009fab92e1e3481fd39705488a9cec49fd0b78",
  "tmpl_classic_white_images/cover/resolved-footer": "c18ecdf5c2b00e10c8ccc218b56d8314c41943bfea4108b0fbe1b0b525e89c6b",
  "tmpl_spotlight_images/cover/full": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_spotlight_images/cover/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_spotlight_images/textImage/full": "74c98d31700e3c7a4aeec35b2f75f87f93965d4d9e33417c31059e720087d3a9",
  "tmpl_spotlight_images/textImage/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_spotlight_images/quote/full": "49d0760085bb1db00333aa6913eca186952ddfc3081ea9ed0041abfb58c8fdf7",
  "tmpl_spotlight_images/quote/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_spotlight_images/closing/full": "fbfa3a116d555c70a98a069c385fb5216b2dcd27752a4f901f6d5b4182354600",
  "tmpl_spotlight_images/closing/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_spotlight_images/fullImage/full": "172fc47620f0a93f166146b60767ca11df32537077cae451efc32d5f25bef4e8",
  "tmpl_spotlight_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_spotlight_images/cover/primary-only": "483fff293b375bc604d61ea9aa4fd14b2a61b739079e0daa1bc90cd95a85a135",
  "tmpl_spotlight_images/cover/custom-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_spotlight_images/cover/custom-footer-empty": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_spotlight_images/cover/resolved-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_news_new_images/cover/full": "66c144a0ed8f1636c7f5cf85b3fa9a7f34952118ac9e8eb6f8dc8af322536343",
  "tmpl_news_new_images/cover/empty": "21344221ca9b85b15722035740100a5d84aa0aaa5f776c118bb7e00f3dba9c35",
  "tmpl_news_new_images/cover/primary-only": "5f72b57d5a60c08b44da487a6ad1f18e1ca7e03d74b5b444a55f8ec39a3b1ada",
  "tmpl_news_new_images/cover/custom-footer": "7aa664bcc98175883f4862ce047396c7abd9178385334b9c62851071917801bc",
  "tmpl_news_new_images/cover/custom-footer-empty": "651a400baebef4a135e19645e479692bdc254119614997b9cddff87cdec7b940",
  "tmpl_news_new_images/cover/resolved-footer": "499e2806182f2876b30e0451ba5f6d39b99043daa8f29d28e72be30975b45705",
  "tmpl_fact_card_images/cover/full": "93dd278e909ace56187d39c3f9e2dd59309c5374ffc52c248e0f509b89f27551",
  "tmpl_fact_card_images/cover/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_fact_card_images/textImage/full": "99c9ad040796b1be1246e70b4055b41d6bc005ec21a015c837a6d37f1048ff1b",
  "tmpl_fact_card_images/textImage/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_fact_card_images/quote/full": "16c293caf1bea2a0282dbabc338159f547f9cb60c41a0c89af75c051d0533efe",
  "tmpl_fact_card_images/quote/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_fact_card_images/closing/full": "4a65cc0951cece1729148ddc9c3914f6863b316726e1c899d9bfa4cd82e6404e",
  "tmpl_fact_card_images/closing/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_fact_card_images/fullImage/full": "f575e56f0c979cf2ae156c218af7180bf2b5c12de8bf8def8954ddfb8522c565",
  "tmpl_fact_card_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_fact_card_images/cover/primary-only": "93dd278e909ace56187d39c3f9e2dd59309c5374ffc52c248e0f509b89f27551",
  "tmpl_fact_card_images/cover/custom-footer": "b53b4b18dee8158cd6c15ad1ff8d3cc479f89ef9037ed8cd591d1dac57a415ed",
  "tmpl_fact_card_images/cover/custom-footer-empty": "73c5f8631940b131c1aba34349ae71d65591db4987088734897e0bb0a2f825b6",
  "tmpl_fact_card_images/cover/resolved-footer": "d5672cf0fc2eeb0b16e55185e49c921571a75fca00252f7ecd3cb0299abaaa8c",
  "tmpl_cinema_images/cover/full": "ae2c9b7ba8cf9dcb25009d8448f8e45d116529dbde8d43aa172d53a8e53f7732",
  "tmpl_cinema_images/cover/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_cinema_images/textImage/full": "95d976a7ccbf313b6676d040245fd2bf91e606103354c89090b0b1e0a51dd52d",
  "tmpl_cinema_images/textImage/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_cinema_images/quote/full": "0c9ab68261d4c443f36a81cd29e78c83c429d7f0c007584cadbe0acb24b97390",
  "tmpl_cinema_images/quote/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_cinema_images/closing/full": "e368cd4f37a20cab4dc7259d30f363c1253030a187f12b7d8d81261c2c234851",
  "tmpl_cinema_images/closing/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_cinema_images/fullImage/full": "6e86eb2f3fdddbb1cf4d72b20d362f5ad8577c99fbf7b6e5ecc2967093141801",
  "tmpl_cinema_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_cinema_images/cover/primary-only": "ae2c9b7ba8cf9dcb25009d8448f8e45d116529dbde8d43aa172d53a8e53f7732",
  "tmpl_cinema_images/cover/custom-footer": "eb55da9fda1a1564e7b1393742206febaa635d825a923768e1e684bd7c1c537c",
  "tmpl_cinema_images/cover/custom-footer-empty": "ae2c9b7ba8cf9dcb25009d8448f8e45d116529dbde8d43aa172d53a8e53f7732",
  "tmpl_cinema_images/cover/resolved-footer": "9c4da09af8a67bec6f78ff0c2643aa16e8547f603a3a3ad2f1196f3743fccf22",
  "tmpl_notes_images/cover/full": "08ee2f766b98f2ba83f058ec1fa24af068bc1c9c6dec5b915aa90c57973dc79a",
  "tmpl_notes_images/cover/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_notes_images/textImage/full": "76c028ebf4160cea918840086546efd1ca2a5305417b53258a5bc268e7dc9b00",
  "tmpl_notes_images/textImage/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_notes_images/quote/full": "19eab5fb9ec08bb7bd44b7db391d8eeed85a31f164227ef6551cc012909b1b45",
  "tmpl_notes_images/quote/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_notes_images/closing/full": "2b2c863b303e3e7aabd21ba756ceda5d2ace3d9049833fad2fb87b81bee85beb",
  "tmpl_notes_images/closing/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_notes_images/fullImage/full": "f35d6b9d1e2397d671de935f341710f5103b1592647867da37e54c7d3f7bec88",
  "tmpl_notes_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_notes_images/cover/primary-only": "08ee2f766b98f2ba83f058ec1fa24af068bc1c9c6dec5b915aa90c57973dc79a",
  "tmpl_notes_images/cover/custom-footer": "ed71f7e309a67bcd6d11ea27667e222c8a99152fe176121eeb2f9a56dbadc584",
  "tmpl_notes_images/cover/custom-footer-empty": "08ee2f766b98f2ba83f058ec1fa24af068bc1c9c6dec5b915aa90c57973dc79a",
  "tmpl_notes_images/cover/resolved-footer": "ff7611cd438dc8b2cf7d6e4a664e770917f478b93170ca903a7558bca8f09460",
  "tmpl_carousel_editorial_v1/cover/full": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_carousel_editorial_v1/cover/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_editorial_v1/textImage/full": "74c98d31700e3c7a4aeec35b2f75f87f93965d4d9e33417c31059e720087d3a9",
  "tmpl_carousel_editorial_v1/textImage/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_editorial_v1/quote/full": "49d0760085bb1db00333aa6913eca186952ddfc3081ea9ed0041abfb58c8fdf7",
  "tmpl_carousel_editorial_v1/quote/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_editorial_v1/closing/full": "fbfa3a116d555c70a98a069c385fb5216b2dcd27752a4f901f6d5b4182354600",
  "tmpl_carousel_editorial_v1/closing/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_editorial_v1/fullImage/full": "172fc47620f0a93f166146b60767ca11df32537077cae451efc32d5f25bef4e8",
  "tmpl_carousel_editorial_v1/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_carousel_editorial_v1/cover/primary-only": "483fff293b375bc604d61ea9aa4fd14b2a61b739079e0daa1bc90cd95a85a135",
  "tmpl_carousel_editorial_v1/cover/custom-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_carousel_editorial_v1/cover/custom-footer-empty": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_carousel_editorial_v1/cover/resolved-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "classic/variant/headline-first": "d04d0ee056c44e5603d9c38ca03c2800eaa227e5445ef32c2e46c91358677ab2",
  "classic/variant/photo-focus": "1e7af72e242fcbae69d8147d61a52a9498fb01baf168466a43a3924af14c9908",
  "classic/variant/editorial-summary": "de3f8488063d67163378e8c55a9f787570f4ca35c5806018d5e9dfa1787e502b",
  "news-new/mask-0": "fa55f1e6feaaabdeef1a83b6dc90b3cc703c348c2355488b0193697b17bf462b",
  "news-new/mask-1": "c8d34e817a8e09836ae0d0447146df4837dc240c8a82a36568c263ea40827afc",
  "news-new/mask-2": "6cecc9e2394428bde5b386e9416d1df927316d5d120f23889af6772f97437355",
  "news-new/mask-3": "6953d80c12bc9eda8b3cb0cf7854e33acfb055eedcde945beb2779600c25ad96",
  "news-new/mask-4": "80d7cc2cee3d4942e2ee58db0333d8388e334d0680d947a31da5f11040f23150",
  "news-new/mask-5": "2660102ab0618372da4fc5e4125f50642dc56b7ecf1644afb48b509d32cefafc",
  "news-new/mask-6": "0fd18769523d0c40b18ae5016e1e5e74e835efa474ef80b6b099439ca78dbda8",
  "news-new/mask-7": "84fa6e35f4803196f0d73554ddaaccf68fb59fb1b96f9131519979a56331daa1",
  "spotlight/no-inset": "483fff293b375bc604d61ea9aa4fd14b2a61b739079e0daa1bc90cd95a85a135",
  "tmpl_stiker_berita/cover/full": "ea782ec870108a7aead028030ebd78d5a63a952847a0bb083846ed16671fcb83",
  "tmpl_stiker_berita/cover/empty": "cd60cbecddc7212cad68ddcf263ce3a1ec2cee106224b38a56c7af33ee31e431",
  "tmpl_stiker_berita/cover/primary-only": "ea782ec870108a7aead028030ebd78d5a63a952847a0bb083846ed16671fcb83",
  "tmpl_stiker_berita/cover/custom-footer": "ea782ec870108a7aead028030ebd78d5a63a952847a0bb083846ed16671fcb83",
  "tmpl_stiker_berita/cover/custom-footer-empty": "ea782ec870108a7aead028030ebd78d5a63a952847a0bb083846ed16671fcb83",
  "tmpl_stiker_berita/cover/resolved-footer": "ea782ec870108a7aead028030ebd78d5a63a952847a0bb083846ed16671fcb83",
  "tmpl_stiker_kyc/cover/full": "e0fc264f9e9198a5caebfdc14c99518db172668b6524f1a2e0510d1507f399b4",
  "tmpl_stiker_kyc/cover/empty": "cd60cbecddc7212cad68ddcf263ce3a1ec2cee106224b38a56c7af33ee31e431",
  "tmpl_stiker_kyc/textImage/full": "be10581b5ee08b7e6a25c24acb4be4ece9725d5ae8896962ac84e0053c905ade",
  "tmpl_stiker_kyc/textImage/empty": "1de12f381f7bfb96096a8cd177d2e0f541753b572f8dad952c47f27a295fc9bc",
  "tmpl_stiker_kyc/quote/full": "d36651c6b7ae4c7c5649b420c1dd9f7a678b24c2142797e15a3cebf9eeb66650",
  "tmpl_stiker_kyc/quote/empty": "d3be772d439db3017ec6e969a13bfc455eb66d0b026ad7d20011cdd5edf529ad",
  "tmpl_stiker_kyc/closing/full": "468b1776528965850023f1abc48e7cc2ab6c9febe46d8e8827666599b8614d24",
  "tmpl_stiker_kyc/closing/empty": "2dd97cd9721eae1c8eae582ea2ae4dfde67916c1b483ea95c885190f7396ff9a",
  "tmpl_stiker_kyc/fullImage/full": "25ddd02698dca7296880f026da9be38384e5a80b37c11480a4cef1d58408d4b0",
  "tmpl_stiker_kyc/fullImage/empty": "cd60cbecddc7212cad68ddcf263ce3a1ec2cee106224b38a56c7af33ee31e431",
  "tmpl_stiker_kyc/cover/primary-only": "e0fc264f9e9198a5caebfdc14c99518db172668b6524f1a2e0510d1507f399b4",
  "tmpl_stiker_kyc/cover/custom-footer": "e0fc264f9e9198a5caebfdc14c99518db172668b6524f1a2e0510d1507f399b4",
  "tmpl_stiker_kyc/cover/custom-footer-empty": "e0fc264f9e9198a5caebfdc14c99518db172668b6524f1a2e0510d1507f399b4",
  "tmpl_stiker_kyc/cover/resolved-footer": "e0fc264f9e9198a5caebfdc14c99518db172668b6524f1a2e0510d1507f399b4",
  "tmpl_stiker_ulasan/cover/full": "257e9cfd2b4688cfd657bbde1196af5e99071b8772155aad1d3def329769dffb",
  "tmpl_stiker_ulasan/cover/empty": "cd60cbecddc7212cad68ddcf263ce3a1ec2cee106224b38a56c7af33ee31e431",
  "tmpl_stiker_ulasan/cover/primary-only": "257e9cfd2b4688cfd657bbde1196af5e99071b8772155aad1d3def329769dffb",
  "tmpl_stiker_ulasan/cover/custom-footer": "257e9cfd2b4688cfd657bbde1196af5e99071b8772155aad1d3def329769dffb",
  "tmpl_stiker_ulasan/cover/custom-footer-empty": "257e9cfd2b4688cfd657bbde1196af5e99071b8772155aad1d3def329769dffb",
  "tmpl_stiker_ulasan/cover/resolved-footer": "257e9cfd2b4688cfd657bbde1196af5e99071b8772155aad1d3def329769dffb",
  "tmpl_stiker_hottake/cover/full": "c0f1bc1ec11e492584b8605c4fb1d85180456303d2ccd0092372de1df8dc67cf",
  "tmpl_stiker_hottake/cover/empty": "cd60cbecddc7212cad68ddcf263ce3a1ec2cee106224b38a56c7af33ee31e431",
  "tmpl_stiker_hottake/cover/primary-only": "c0f1bc1ec11e492584b8605c4fb1d85180456303d2ccd0092372de1df8dc67cf",
  "tmpl_stiker_hottake/cover/custom-footer": "c0f1bc1ec11e492584b8605c4fb1d85180456303d2ccd0092372de1df8dc67cf",
  "tmpl_stiker_hottake/cover/custom-footer-empty": "c0f1bc1ec11e492584b8605c4fb1d85180456303d2ccd0092372de1df8dc67cf",
  "tmpl_stiker_hottake/cover/resolved-footer": "c0f1bc1ec11e492584b8605c4fb1d85180456303d2ccd0092372de1df8dc67cf",
  "tmpl_stiker_reels_cover/cover/full": "656325b13a11668f9c6a0382688615a9b88d10f1394db7ef55bf8052b66e00c9",
  "tmpl_stiker_reels_cover/cover/empty": "cd60cbecddc7212cad68ddcf263ce3a1ec2cee106224b38a56c7af33ee31e431",
  "tmpl_stiker_reels_cover/cover/primary-only": "656325b13a11668f9c6a0382688615a9b88d10f1394db7ef55bf8052b66e00c9",
  "tmpl_stiker_reels_cover/cover/custom-footer": "656325b13a11668f9c6a0382688615a9b88d10f1394db7ef55bf8052b66e00c9",
  "tmpl_stiker_reels_cover/cover/custom-footer-empty": "656325b13a11668f9c6a0382688615a9b88d10f1394db7ef55bf8052b66e00c9",
  "tmpl_stiker_reels_cover/cover/resolved-footer": "656325b13a11668f9c6a0382688615a9b88d10f1394db7ef55bf8052b66e00c9",
  "tmpl_cahaya_berita/cover/full": "0141b22f78e96a27c28333844935a02115869ad650d1b49ecd9fbbb891cdc663",
  "tmpl_cahaya_berita/cover/empty": "b3dd4649041f8ae83382a7d1113919d8afbc2c8017210011ec839648e18d08ea",
  "tmpl_cahaya_berita/cover/primary-only": "0141b22f78e96a27c28333844935a02115869ad650d1b49ecd9fbbb891cdc663",
  "tmpl_cahaya_berita/cover/custom-footer": "0141b22f78e96a27c28333844935a02115869ad650d1b49ecd9fbbb891cdc663",
  "tmpl_cahaya_berita/cover/custom-footer-empty": "0141b22f78e96a27c28333844935a02115869ad650d1b49ecd9fbbb891cdc663",
  "tmpl_cahaya_berita/cover/resolved-footer": "0141b22f78e96a27c28333844935a02115869ad650d1b49ecd9fbbb891cdc663",
  "tmpl_cahaya_berita_kaca/cover/full": "ae26a2facd36bb06f13b9fe616077870a9045af9c38c97e690dbcba37181d67a",
  "tmpl_cahaya_berita_kaca/cover/empty": "b3dd4649041f8ae83382a7d1113919d8afbc2c8017210011ec839648e18d08ea",
  "tmpl_cahaya_berita_kaca/cover/primary-only": "ae26a2facd36bb06f13b9fe616077870a9045af9c38c97e690dbcba37181d67a",
  "tmpl_cahaya_berita_kaca/cover/custom-footer": "ae26a2facd36bb06f13b9fe616077870a9045af9c38c97e690dbcba37181d67a",
  "tmpl_cahaya_berita_kaca/cover/custom-footer-empty": "ae26a2facd36bb06f13b9fe616077870a9045af9c38c97e690dbcba37181d67a",
  "tmpl_cahaya_berita_kaca/cover/resolved-footer": "ae26a2facd36bb06f13b9fe616077870a9045af9c38c97e690dbcba37181d67a",
  "tmpl_cahaya_kyc/cover/full": "7a35fe52954899488f761ab60bf10fae6d6b18ae7f8376d6a9759e65183b0d5f",
  "tmpl_cahaya_kyc/cover/empty": "b3dd4649041f8ae83382a7d1113919d8afbc2c8017210011ec839648e18d08ea",
  "tmpl_cahaya_kyc/textImage/full": "36d3de0f9185c48e00e6a4c82069b7510c0322857e5055ab478cc5619245e6ea",
  "tmpl_cahaya_kyc/textImage/empty": "69346abf75d167c9c56043f1e0d5b0d90ef97cf386274dc022a60ca5122334b8",
  "tmpl_cahaya_kyc/quote/full": "0c4cb42e5fd731d88eeb87f00f986bc8505ce8753b881955c669ca662a4e08d2",
  "tmpl_cahaya_kyc/quote/empty": "b3dd4649041f8ae83382a7d1113919d8afbc2c8017210011ec839648e18d08ea",
  "tmpl_cahaya_kyc/closing/full": "a796fd4c6bd769eb1b6932442475459212cd5b52a7fc821e73c845726d016a16",
  "tmpl_cahaya_kyc/closing/empty": "c0d1315d926d1b24bfdcede723ce06cf211dfd003e453f5db2b2ea3e88500690",
  "tmpl_cahaya_kyc/fullImage/full": "d50a53e218cdad1e88a4abbbcc0e3beead4354deaeb342987b1cad403f733948",
  "tmpl_cahaya_kyc/fullImage/empty": "b3dd4649041f8ae83382a7d1113919d8afbc2c8017210011ec839648e18d08ea",
  "tmpl_cahaya_kyc/cover/primary-only": "7a35fe52954899488f761ab60bf10fae6d6b18ae7f8376d6a9759e65183b0d5f",
  "tmpl_cahaya_kyc/cover/custom-footer": "7a35fe52954899488f761ab60bf10fae6d6b18ae7f8376d6a9759e65183b0d5f",
  "tmpl_cahaya_kyc/cover/custom-footer-empty": "7a35fe52954899488f761ab60bf10fae6d6b18ae7f8376d6a9759e65183b0d5f",
  "tmpl_cahaya_kyc/cover/resolved-footer": "7a35fe52954899488f761ab60bf10fae6d6b18ae7f8376d6a9759e65183b0d5f",
  "tmpl_arcade_berita/cover/full": "288fed7c0c48798869c958dbf1e902f029a48b52e697a79947b856748943f8c8",
  "tmpl_arcade_berita/cover/empty": "ab2503bfbd9435a2d99c71a2a72c5c2a0dac592b425d11f80152412aeafe3ae0",
  "tmpl_arcade_berita/cover/primary-only": "288fed7c0c48798869c958dbf1e902f029a48b52e697a79947b856748943f8c8",
  "tmpl_arcade_berita/cover/custom-footer": "288fed7c0c48798869c958dbf1e902f029a48b52e697a79947b856748943f8c8",
  "tmpl_arcade_berita/cover/custom-footer-empty": "288fed7c0c48798869c958dbf1e902f029a48b52e697a79947b856748943f8c8",
  "tmpl_arcade_berita/cover/resolved-footer": "288fed7c0c48798869c958dbf1e902f029a48b52e697a79947b856748943f8c8",
  "tmpl_kutipan_gambar/cover/full": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_kutipan_gambar/cover/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_kutipan_gambar/textImage/full": "7afee59274b8cd07e8173ebfaea657084d333f0220bf0b9f407e6ce1c50c5ea1",
  "tmpl_kutipan_gambar/textImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_kutipan_gambar/quote/full": "cf327be68d8bff1e746f8237ea7bc5b275cfb29c85debd17db61decd139fccf4",
  "tmpl_kutipan_gambar/quote/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_kutipan_gambar/closing/full": "8f206242ad95c3f16be2919709a9ba1c623036609b2d6766ac8569472c002ff4",
  "tmpl_kutipan_gambar/closing/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_kutipan_gambar/fullImage/full": "019f8f09a23ca9d88c73b6eda3c0e31933c9cfef5b85c58b9ac53be6447d2de8",
  "tmpl_kutipan_gambar/fullImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_kutipan_gambar/cover/primary-only": "146e2170aef68a21df4e32cadf4c7d76be990665f39f07c216ec928367523419",
  "tmpl_kutipan_gambar/cover/custom-footer": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_kutipan_gambar/cover/custom-footer-empty": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_kutipan_gambar/cover/resolved-footer": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_judul_foto/cover/full": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_judul_foto/cover/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_judul_foto/textImage/full": "4ffb1b56393daef87c50b63beb27fd5dd02f83bdcd9ad2707afab94c8311802b",
  "tmpl_judul_foto/textImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_judul_foto/quote/full": "2a4470160bb191e917017401eea8db2106e1e100da34cf73c7f8327f9e135a38",
  "tmpl_judul_foto/quote/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_judul_foto/closing/full": "9e2bb7cd2e6de6a222aa27f45c77e0beef6233bbfc3363223a07bc6d294010a2",
  "tmpl_judul_foto/closing/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_judul_foto/fullImage/full": "449ea868662d2de370c60e2ab1f29a9dc931dda1ac6dd8f498bffc80e7296b49",
  "tmpl_judul_foto/fullImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_judul_foto/cover/primary-only": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_judul_foto/cover/custom-footer": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_judul_foto/cover/custom-footer-empty": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_judul_foto/cover/resolved-footer": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "single-image/top-logos": "3815188cf89770859e82ed9cca7dcd3797ccefd3e8dae800cd53427c8308f70f"
};

describe("image designs render unchanged without the preview flag", () => {
  const cases = designCases();
  test("every recorded case is still rendered", () => {
    expect(cases.map((c) => c.name).sort()).toEqual(Object.keys(RECORDED).sort());
  });
  for (const c of cases) {
    test(c.name, () => {
      expect(sha(renderImageSlideHtml(c.input))).toBe(RECORDED[c.name]);
      expect(sha(renderImageSlideHtml({ ...c.input, imageSlots: false }))).toBe(RECORDED[c.name]);
    });
  }
});
