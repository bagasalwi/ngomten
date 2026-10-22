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
        .filter((type) => !(definition.id === "tmpl_mokultur_white_images" && type === "closing"))
        // Ngobrolin draws a photo only in Kabar kultur, Kutipan (the speaker) and the carousel's items.
        .filter((type) => !(["tmpl_nk_hottake", "tmpl_nk_peringkat", "tmpl_nk_versus"].includes(definition.id) || (definition.id === "tmpl_nk_carousel" && ["cover", "quote", "closing"].includes(type))));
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
      "tmpl_mokultur_single_image/cover/full": [S("image")],
          "tmpl_mokultur_quote_card/cover/full": [S("image")],
      "tmpl_mokultur_quote_card/cover/custom-footer": [S("image"), S("footer")],
  "tmpl_mokultur_news_poster_images/cover/full": [S("image")],
      "tmpl_mokultur_white_images/cover/full": [S("image")],
      // Spotlight and Editorial V1: the inset, or a "+ Foto inset" button without one.
      "tmpl_mokultur_spotlight_images/cover/full": [S("image"), S("secondaryImage")],
      "tmpl_mokultur_spotlight_images/cover/primary-only": [S("image"), `${S("secondaryImage")}:empty:optional`],
      "tmpl_carousel_mokultur_v1/textImage/full": [S("image"), S("secondaryImage")],
      "tmpl_carousel_mokultur_v1/fullImage/full": [S("image")],
      "tmpl_mokultur_news_new_images/cover/full": [S("image"), S("secondaryImage"), S("tertiaryImage")],
      "tmpl_mokultur_fact_card_images/cover/full": [S("image")],
      "tmpl_mokultur_cinema_images/cover/full": [S("image")],
      "tmpl_mokultur_notes_images/closing/full": [S("image")],
      // A custom footer: its slot (a placeholder until uploaded) in the designs that draw a footer.
      "tmpl_mokultur_single_image/cover/custom-footer": [S("image"), S("footer")],
      "tmpl_mokultur_white_images/cover/custom-footer-empty": [S("image"), `${S("footer")}:empty:optional`],
      "tmpl_mokultur_news_new_images/cover/custom-footer-empty": [S("image"), S("secondaryImage"), S("tertiaryImage"), `${S("footer")}:empty:optional`],
      "tmpl_mokultur_spotlight_images/cover/custom-footer-empty": [S("image"), S("secondaryImage")],
    };
    for (const [name, slots] of Object.entries(expected)) expect([name, slotsOf(preview(at(name)))]).toEqual([name, slots]);
    expect(placeholders(preview(at("tmpl_mokultur_white_images/cover/custom-footer-empty")))).toBe(1);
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
    for (const name of ["tmpl_mokultur_single_image/cover/full", "tmpl_mokultur_white_images/cover/full", "tmpl_mokultur_spotlight_images/cover/full", "news-new/mask-5", "tmpl_mokultur_fact_card_images/cover/full", "tmpl_mokultur_cinema_images/cover/full", "tmpl_mokultur_news_poster_images/fullImage/full"]) {
      expect([name, strip(preview(at(name)))]).toEqual([name, renderImageSlideHtml({ ...at(name), slideId: "sld_17_2_ab" })]);
    }
  });
});

/**
 * Image slots in every single-image and carousel design: renders and exports (no imageSlots flag)
 * stay byte for byte what they were before the designs had slots. Hashes recorded at 2efcbf3; Classic White re-recorded for its refreshed header and headline, then for its bold-word weight (headline.emphasisWeight) and photo layouts (mediaLayout); its quote and closing pages for their own layouts (classic-layouts.ts), then for photo-layout CSS only on pages that use it. Kutipan (quote card) recorded when it was added; the Ngobrolin designs (tmpl_nk_*) likewise.
 */
const sha = (html: string) => createHash("sha256").update(html).digest("hex");
const RECORDED: Record<string, string> = {
  "tmpl_mokultur_single_image/cover/full": "3affb5548b31aa051e489ad0be7fa2c6ff40719ccb6def3780432b9185ca5e84",
  "tmpl_mokultur_single_image/cover/empty": "5f99a62b2ec847fe444296f07270139a272805212b8d44c4f17a95c65d0e0c15",
  "tmpl_mokultur_single_image/cover/primary-only": "3affb5548b31aa051e489ad0be7fa2c6ff40719ccb6def3780432b9185ca5e84",
  "tmpl_mokultur_single_image/cover/custom-footer": "cab419f45659df3f13b2320f967a5e440cf878bd8508c21db4ae7dca1eb45b50",
  "tmpl_mokultur_single_image/cover/custom-footer-empty": "3affb5548b31aa051e489ad0be7fa2c6ff40719ccb6def3780432b9185ca5e84",
  "tmpl_mokultur_single_image/cover/resolved-footer": "51a96576212db63792f2258b19485d9e301252974aa3eba387bb210308104f5d",
  "tmpl_mokultur_quote_card/cover/full": "d8034114af7ac2db7bcf9fdf2890af8d89ace57730466823bf59993ca182b4b1",
  "tmpl_mokultur_quote_card/cover/empty": "ad6bd450ef7d4209b15c75e41ab14fba914a405c32204bce2d1452fff30330c6",
  "tmpl_mokultur_quote_card/cover/primary-only": "d8034114af7ac2db7bcf9fdf2890af8d89ace57730466823bf59993ca182b4b1",
  "tmpl_mokultur_quote_card/cover/custom-footer": "fc9089bcff92fa276292fe57ce1911bab242fc4c33d756099deb71ac07ea60b6",
  "tmpl_mokultur_quote_card/cover/custom-footer-empty": "c4bb9f6b5b571fd03103cf1571d3d5faa2de933d22a43d501d9cabfb4c0cc7f0",
  "tmpl_mokultur_quote_card/cover/resolved-footer": "33be87090f0b6f94c9f715d1ba6183817a0cc0c9f8363318f561f1dc138ab105",
  "tmpl_nk_kabar/cover/full": "1da88fd13c25a916e17095bacf9aedea77611ce414fb455a2258ddd9710890bc",
  "tmpl_nk_kabar/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_kabar/cover/primary-only": "1da88fd13c25a916e17095bacf9aedea77611ce414fb455a2258ddd9710890bc",
  "tmpl_nk_kabar/cover/custom-footer": "1da88fd13c25a916e17095bacf9aedea77611ce414fb455a2258ddd9710890bc",
  "tmpl_nk_kabar/cover/custom-footer-empty": "1da88fd13c25a916e17095bacf9aedea77611ce414fb455a2258ddd9710890bc",
  "tmpl_nk_kabar/cover/resolved-footer": "1da88fd13c25a916e17095bacf9aedea77611ce414fb455a2258ddd9710890bc",
  "tmpl_nk_kutipan/cover/full": "44b768923f2e654aa2666c32de5f8b3b0b4632813a2bde930c476ed28a599cd1",
  "tmpl_nk_kutipan/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_kutipan/cover/primary-only": "44b768923f2e654aa2666c32de5f8b3b0b4632813a2bde930c476ed28a599cd1",
  "tmpl_nk_kutipan/cover/custom-footer": "44b768923f2e654aa2666c32de5f8b3b0b4632813a2bde930c476ed28a599cd1",
  "tmpl_nk_kutipan/cover/custom-footer-empty": "44b768923f2e654aa2666c32de5f8b3b0b4632813a2bde930c476ed28a599cd1",
  "tmpl_nk_kutipan/cover/resolved-footer": "44b768923f2e654aa2666c32de5f8b3b0b4632813a2bde930c476ed28a599cd1",
  "tmpl_nk_hottake/cover/full": "a46caa0229071ba98060befd5f076a15c3d7b6e9cd6a00dd9716ba4d84226a0e",
  "tmpl_nk_hottake/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_hottake/cover/primary-only": "a46caa0229071ba98060befd5f076a15c3d7b6e9cd6a00dd9716ba4d84226a0e",
  "tmpl_nk_hottake/cover/custom-footer": "a46caa0229071ba98060befd5f076a15c3d7b6e9cd6a00dd9716ba4d84226a0e",
  "tmpl_nk_hottake/cover/custom-footer-empty": "a46caa0229071ba98060befd5f076a15c3d7b6e9cd6a00dd9716ba4d84226a0e",
  "tmpl_nk_hottake/cover/resolved-footer": "a46caa0229071ba98060befd5f076a15c3d7b6e9cd6a00dd9716ba4d84226a0e",
  "tmpl_nk_peringkat/cover/full": "20e0c066bb194a876373e50b54f7be94c50242cd341030ad7db3ba11558759ff",
  "tmpl_nk_peringkat/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_peringkat/cover/primary-only": "20e0c066bb194a876373e50b54f7be94c50242cd341030ad7db3ba11558759ff",
  "tmpl_nk_peringkat/cover/custom-footer": "20e0c066bb194a876373e50b54f7be94c50242cd341030ad7db3ba11558759ff",
  "tmpl_nk_peringkat/cover/custom-footer-empty": "20e0c066bb194a876373e50b54f7be94c50242cd341030ad7db3ba11558759ff",
  "tmpl_nk_peringkat/cover/resolved-footer": "20e0c066bb194a876373e50b54f7be94c50242cd341030ad7db3ba11558759ff",
  "tmpl_nk_versus/cover/full": "8a5b0a29a2103047d528f1ba3d842f87cd228dea6d0e8eeeb1d8b572cafc6590",
  "tmpl_nk_versus/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_versus/cover/primary-only": "8a5b0a29a2103047d528f1ba3d842f87cd228dea6d0e8eeeb1d8b572cafc6590",
  "tmpl_nk_versus/cover/custom-footer": "8a5b0a29a2103047d528f1ba3d842f87cd228dea6d0e8eeeb1d8b572cafc6590",
  "tmpl_nk_versus/cover/custom-footer-empty": "8a5b0a29a2103047d528f1ba3d842f87cd228dea6d0e8eeeb1d8b572cafc6590",
  "tmpl_nk_versus/cover/resolved-footer": "8a5b0a29a2103047d528f1ba3d842f87cd228dea6d0e8eeeb1d8b572cafc6590",
  "tmpl_nk_carousel/cover/full": "d02a04d4381a49e2cd0cd1353a54eb00712ab5960b81224fae2bd7e78f1323e3",
  "tmpl_nk_carousel/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel/textImage/full": "96292db793f4c35077934e234831ea14a58de3e7b6559f90cda7967931c8df4e",
  "tmpl_nk_carousel/textImage/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel/quote/full": "867894bde82d1a0106ca042bb3021ee3506542c677b9f1ebc098379f5b76ec89",
  "tmpl_nk_carousel/quote/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel/closing/full": "5c12349f665a4fa7b0474999807c9da15277a6aa70290bdf214f6e7627bb0fa6",
  "tmpl_nk_carousel/closing/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel/fullImage/full": "ce50d8e2ae02b673c8939b2dc6c93a509464fa50fd4f6f9c38e113e972bb2cfc",
  "tmpl_nk_carousel/fullImage/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel/cover/primary-only": "d02a04d4381a49e2cd0cd1353a54eb00712ab5960b81224fae2bd7e78f1323e3",
  "tmpl_nk_carousel/cover/custom-footer": "d02a04d4381a49e2cd0cd1353a54eb00712ab5960b81224fae2bd7e78f1323e3",
  "tmpl_nk_carousel/cover/custom-footer-empty": "d02a04d4381a49e2cd0cd1353a54eb00712ab5960b81224fae2bd7e78f1323e3",
  "tmpl_nk_carousel/cover/resolved-footer": "d02a04d4381a49e2cd0cd1353a54eb00712ab5960b81224fae2bd7e78f1323e3",
  "tmpl_nk_berita_penuh/cover/full": "f9f3f5e05436bbcfac922b864767bb7b1e5b892243f9ba66887507bc82e3c675",
  "tmpl_nk_berita_penuh/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_berita_penuh/cover/primary-only": "f9f3f5e05436bbcfac922b864767bb7b1e5b892243f9ba66887507bc82e3c675",
  "tmpl_nk_berita_penuh/cover/custom-footer": "f9f3f5e05436bbcfac922b864767bb7b1e5b892243f9ba66887507bc82e3c675",
  "tmpl_nk_berita_penuh/cover/custom-footer-empty": "f9f3f5e05436bbcfac922b864767bb7b1e5b892243f9ba66887507bc82e3c675",
  "tmpl_nk_berita_penuh/cover/resolved-footer": "f9f3f5e05436bbcfac922b864767bb7b1e5b892243f9ba66887507bc82e3c675",
  "tmpl_nk_berita_atas/cover/full": "e1d9f39c6f903503e81349ff43e09ea0bf324f753497ac9e0d553ec04957e5a1",
  "tmpl_nk_berita_atas/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_berita_atas/cover/primary-only": "e1d9f39c6f903503e81349ff43e09ea0bf324f753497ac9e0d553ec04957e5a1",
  "tmpl_nk_berita_atas/cover/custom-footer": "e1d9f39c6f903503e81349ff43e09ea0bf324f753497ac9e0d553ec04957e5a1",
  "tmpl_nk_berita_atas/cover/custom-footer-empty": "e1d9f39c6f903503e81349ff43e09ea0bf324f753497ac9e0d553ec04957e5a1",
  "tmpl_nk_berita_atas/cover/resolved-footer": "e1d9f39c6f903503e81349ff43e09ea0bf324f753497ac9e0d553ec04957e5a1",
  "tmpl_nk_fakta_angka/cover/full": "3317fde670c283018f024081fa2f673dc7bd55fb353d7557b8b7b82a910fde1f",
  "tmpl_nk_fakta_angka/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_fakta_angka/cover/primary-only": "3317fde670c283018f024081fa2f673dc7bd55fb353d7557b8b7b82a910fde1f",
  "tmpl_nk_fakta_angka/cover/custom-footer": "3317fde670c283018f024081fa2f673dc7bd55fb353d7557b8b7b82a910fde1f",
  "tmpl_nk_fakta_angka/cover/custom-footer-empty": "3317fde670c283018f024081fa2f673dc7bd55fb353d7557b8b7b82a910fde1f",
  "tmpl_nk_fakta_angka/cover/resolved-footer": "3317fde670c283018f024081fa2f673dc7bd55fb353d7557b8b7b82a910fde1f",
  "tmpl_nk_fakta_gelembung/cover/full": "64ff4fd4a5248b2acf1b0b1d9fba71ea28694dbe12a76f8ea38963e41491c7d6",
  "tmpl_nk_fakta_gelembung/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_fakta_gelembung/cover/primary-only": "64ff4fd4a5248b2acf1b0b1d9fba71ea28694dbe12a76f8ea38963e41491c7d6",
  "tmpl_nk_fakta_gelembung/cover/custom-footer": "64ff4fd4a5248b2acf1b0b1d9fba71ea28694dbe12a76f8ea38963e41491c7d6",
  "tmpl_nk_fakta_gelembung/cover/custom-footer-empty": "64ff4fd4a5248b2acf1b0b1d9fba71ea28694dbe12a76f8ea38963e41491c7d6",
  "tmpl_nk_fakta_gelembung/cover/resolved-footer": "64ff4fd4a5248b2acf1b0b1d9fba71ea28694dbe12a76f8ea38963e41491c7d6",
  "tmpl_nk_dulu_sekarang/cover/full": "9d3458b6c12b98584b249dc59b5f0d3411adcebf8f15b2720c3796c69f1eecc7",
  "tmpl_nk_dulu_sekarang/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_dulu_sekarang/cover/primary-only": "7d7e8183a411d591094d36cfd8cdbae9d025f272e797db839c81c5e48a28b848",
  "tmpl_nk_dulu_sekarang/cover/custom-footer": "9d3458b6c12b98584b249dc59b5f0d3411adcebf8f15b2720c3796c69f1eecc7",
  "tmpl_nk_dulu_sekarang/cover/custom-footer-empty": "9d3458b6c12b98584b249dc59b5f0d3411adcebf8f15b2720c3796c69f1eecc7",
  "tmpl_nk_dulu_sekarang/cover/resolved-footer": "9d3458b6c12b98584b249dc59b5f0d3411adcebf8f15b2720c3796c69f1eecc7",
  "tmpl_nk_carousel_foto/cover/full": "df6666208efbd9fdab7a6bf532dfc8256d533786ce5e6206fdfae1bf74abd18d",
  "tmpl_nk_carousel_foto/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel_foto/textImage/full": "306e186d3ed8a30aecc0aad2c75e8b0bd713ee73715aba7e9e0722b9ce8ef72a",
  "tmpl_nk_carousel_foto/textImage/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel_foto/quote/full": "c4fe82e94f9aa1ef2331d476fd325dd11008c4747caffb15a57b81e384388634",
  "tmpl_nk_carousel_foto/quote/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel_foto/closing/full": "a3b2674f01a12bffe5e6d40a11885189c5a047ba381b135ec65f26da44a00059",
  "tmpl_nk_carousel_foto/closing/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel_foto/fullImage/full": "3730f63106739a008af1406157f943d1d74d172918d5e345453c615795b39cf6",
  "tmpl_nk_carousel_foto/fullImage/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_carousel_foto/cover/primary-only": "df6666208efbd9fdab7a6bf532dfc8256d533786ce5e6206fdfae1bf74abd18d",
  "tmpl_nk_carousel_foto/cover/custom-footer": "df6666208efbd9fdab7a6bf532dfc8256d533786ce5e6206fdfae1bf74abd18d",
  "tmpl_nk_carousel_foto/cover/custom-footer-empty": "df6666208efbd9fdab7a6bf532dfc8256d533786ce5e6206fdfae1bf74abd18d",
  "tmpl_nk_carousel_foto/cover/resolved-footer": "df6666208efbd9fdab7a6bf532dfc8256d533786ce5e6206fdfae1bf74abd18d",
  "tmpl_nk_reels_review/cover/full": "393b2eefbe76c4831a258775b9ba6de5e30dc0f25e648b52ea7855da78b90507",
  "tmpl_nk_reels_review/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_reels_review/cover/primary-only": "393b2eefbe76c4831a258775b9ba6de5e30dc0f25e648b52ea7855da78b90507",
  "tmpl_nk_reels_review/cover/custom-footer": "393b2eefbe76c4831a258775b9ba6de5e30dc0f25e648b52ea7855da78b90507",
  "tmpl_nk_reels_review/cover/custom-footer-empty": "393b2eefbe76c4831a258775b9ba6de5e30dc0f25e648b52ea7855da78b90507",
  "tmpl_nk_reels_review/cover/resolved-footer": "393b2eefbe76c4831a258775b9ba6de5e30dc0f25e648b52ea7855da78b90507",
  "tmpl_nk_reels_ngobrol/cover/full": "baa98ee6af8cad31eb4f4b1800f86c5ee420c2e7ef81856f9219144df985d314",
  "tmpl_nk_reels_ngobrol/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_reels_ngobrol/cover/primary-only": "baa98ee6af8cad31eb4f4b1800f86c5ee420c2e7ef81856f9219144df985d314",
  "tmpl_nk_reels_ngobrol/cover/custom-footer": "baa98ee6af8cad31eb4f4b1800f86c5ee420c2e7ef81856f9219144df985d314",
  "tmpl_nk_reels_ngobrol/cover/custom-footer-empty": "baa98ee6af8cad31eb4f4b1800f86c5ee420c2e7ef81856f9219144df985d314",
  "tmpl_nk_reels_ngobrol/cover/resolved-footer": "baa98ee6af8cad31eb4f4b1800f86c5ee420c2e7ef81856f9219144df985d314",
  "tmpl_nk_reels_kenapa/cover/full": "61ecbe5b8bf2eb2b8f0e7d4df69765247368dabd3a0e0e2d11d8ac9ffc1777c9",
  "tmpl_nk_reels_kenapa/cover/empty": "5229e2c4da621bbbd43b653858ca0bb12c6c37c78e6b8ed9e4b58d406d8eb8d7",
  "tmpl_nk_reels_kenapa/cover/primary-only": "61ecbe5b8bf2eb2b8f0e7d4df69765247368dabd3a0e0e2d11d8ac9ffc1777c9",
  "tmpl_nk_reels_kenapa/cover/custom-footer": "61ecbe5b8bf2eb2b8f0e7d4df69765247368dabd3a0e0e2d11d8ac9ffc1777c9",
  "tmpl_nk_reels_kenapa/cover/custom-footer-empty": "61ecbe5b8bf2eb2b8f0e7d4df69765247368dabd3a0e0e2d11d8ac9ffc1777c9",
  "tmpl_nk_reels_kenapa/cover/resolved-footer": "61ecbe5b8bf2eb2b8f0e7d4df69765247368dabd3a0e0e2d11d8ac9ffc1777c9",
  "tmpl_mokultur_news_poster_images/cover/full": "7f01239726ab6c9a07f849c8a4fd94264ce16e7bd7ba55bd8a7be55b6df21e83",
  "tmpl_mokultur_news_poster_images/cover/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_mokultur_news_poster_images/textImage/full": "ce8e132751aaf14916ac7231fe9429b18340c4e7adf2589d6520f5b7ee29fef6",
  "tmpl_mokultur_news_poster_images/textImage/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_mokultur_news_poster_images/quote/full": "a5330423d07598a0e8f77155484a1ca13fc2a16127a15486b1e05a37a948a75d",
  "tmpl_mokultur_news_poster_images/quote/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_mokultur_news_poster_images/closing/full": "a560740be0b0d42e492d36a728915bcae4a5f04f65d944cb432520227b4f7e09",
  "tmpl_mokultur_news_poster_images/closing/empty": "a221744aae61891b948c17d09134b4f7f2b06ea2b06f64065458c51a7a19147a",
  "tmpl_mokultur_news_poster_images/fullImage/full": "b95b7454878235c1b159ee3a980615e2b79afd706e83f100340178914efb52f4",
  "tmpl_mokultur_news_poster_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_mokultur_news_poster_images/cover/primary-only": "7f01239726ab6c9a07f849c8a4fd94264ce16e7bd7ba55bd8a7be55b6df21e83",
  "tmpl_mokultur_news_poster_images/cover/custom-footer": "a140f0e30c18ba4bc399bbb544358ae842f84647b8a54bff999cba1595b3f57b",
  "tmpl_mokultur_news_poster_images/cover/custom-footer-empty": "672c730f281fbc87a10803a4df3735825335ebbc5398f9e3170b2922209ccc78",
  "tmpl_mokultur_news_poster_images/cover/resolved-footer": "8c73e3a97855c00ebdeffee840688450b3bcf8349e9309135d27a135c84c46f6",
  "tmpl_mokultur_white_images/cover/full": "83ab5c585c4c482dd113d0f28d51d6a268556562cb3bd9bdcfde9e37914e7437",
  "tmpl_mokultur_white_images/cover/empty": "240c0a2fb9cedb1d1c806ca0faa8b690db3797683a2bd3621c560cfb0d5fcc51",
  "tmpl_mokultur_white_images/textImage/full": "223f08c95390a0ced506bffc70da081359cef5fa5c7ebec8a19b0ade525dcc25",
  "tmpl_mokultur_white_images/textImage/empty": "240c0a2fb9cedb1d1c806ca0faa8b690db3797683a2bd3621c560cfb0d5fcc51",
  "tmpl_mokultur_white_images/quote/full": "cf9bb4260debecc0ec4861bdd73de7b5200bda994cc05aa69e0b968e8cc25e7a",
  "tmpl_mokultur_white_images/quote/empty": "af953c3dbf7697a869131d7d94fa87d513aa54816d816d42431c6011711b1996",
  "tmpl_mokultur_white_images/closing/full": "ee435282679c1259ad8100865f6c380c0c3b50ff591cc2e5a109d9028f6421fa",
  "tmpl_mokultur_white_images/closing/empty": "5d1e3c1a2b0005f1d2520d7d0f3f38d45cc2dd317ced1e56262484f5c283e1b8",
  "tmpl_mokultur_white_images/fullImage/full": "172fc47620f0a93f166146b60767ca11df32537077cae451efc32d5f25bef4e8",
  "tmpl_mokultur_white_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_mokultur_white_images/cover/primary-only": "83ab5c585c4c482dd113d0f28d51d6a268556562cb3bd9bdcfde9e37914e7437",
  "tmpl_mokultur_white_images/cover/custom-footer": "7090fbf7c27ac03c641b4affba2cc57d1865c13db0934689a49f5c9cf9ba20e7",
  "tmpl_mokultur_white_images/cover/custom-footer-empty": "4374e2a86f9422f2d9b8e10c1a009fab92e1e3481fd39705488a9cec49fd0b78",
  "tmpl_mokultur_white_images/cover/resolved-footer": "c18ecdf5c2b00e10c8ccc218b56d8314c41943bfea4108b0fbe1b0b525e89c6b",
  "tmpl_mokultur_spotlight_images/cover/full": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_mokultur_spotlight_images/cover/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_mokultur_spotlight_images/textImage/full": "74c98d31700e3c7a4aeec35b2f75f87f93965d4d9e33417c31059e720087d3a9",
  "tmpl_mokultur_spotlight_images/textImage/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_mokultur_spotlight_images/quote/full": "49d0760085bb1db00333aa6913eca186952ddfc3081ea9ed0041abfb58c8fdf7",
  "tmpl_mokultur_spotlight_images/quote/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_mokultur_spotlight_images/closing/full": "fbfa3a116d555c70a98a069c385fb5216b2dcd27752a4f901f6d5b4182354600",
  "tmpl_mokultur_spotlight_images/closing/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_mokultur_spotlight_images/fullImage/full": "172fc47620f0a93f166146b60767ca11df32537077cae451efc32d5f25bef4e8",
  "tmpl_mokultur_spotlight_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_mokultur_spotlight_images/cover/primary-only": "483fff293b375bc604d61ea9aa4fd14b2a61b739079e0daa1bc90cd95a85a135",
  "tmpl_mokultur_spotlight_images/cover/custom-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_mokultur_spotlight_images/cover/custom-footer-empty": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_mokultur_spotlight_images/cover/resolved-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_mokultur_news_new_images/cover/full": "66c144a0ed8f1636c7f5cf85b3fa9a7f34952118ac9e8eb6f8dc8af322536343",
  "tmpl_mokultur_news_new_images/cover/empty": "21344221ca9b85b15722035740100a5d84aa0aaa5f776c118bb7e00f3dba9c35",
  "tmpl_mokultur_news_new_images/cover/primary-only": "5f72b57d5a60c08b44da487a6ad1f18e1ca7e03d74b5b444a55f8ec39a3b1ada",
  "tmpl_mokultur_news_new_images/cover/custom-footer": "7aa664bcc98175883f4862ce047396c7abd9178385334b9c62851071917801bc",
  "tmpl_mokultur_news_new_images/cover/custom-footer-empty": "651a400baebef4a135e19645e479692bdc254119614997b9cddff87cdec7b940",
  "tmpl_mokultur_news_new_images/cover/resolved-footer": "499e2806182f2876b30e0451ba5f6d39b99043daa8f29d28e72be30975b45705",
  "tmpl_mokultur_fact_card_images/cover/full": "93dd278e909ace56187d39c3f9e2dd59309c5374ffc52c248e0f509b89f27551",
  "tmpl_mokultur_fact_card_images/cover/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_mokultur_fact_card_images/textImage/full": "99c9ad040796b1be1246e70b4055b41d6bc005ec21a015c837a6d37f1048ff1b",
  "tmpl_mokultur_fact_card_images/textImage/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_mokultur_fact_card_images/quote/full": "16c293caf1bea2a0282dbabc338159f547f9cb60c41a0c89af75c051d0533efe",
  "tmpl_mokultur_fact_card_images/quote/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_mokultur_fact_card_images/closing/full": "4a65cc0951cece1729148ddc9c3914f6863b316726e1c899d9bfa4cd82e6404e",
  "tmpl_mokultur_fact_card_images/closing/empty": "bcfb228953105a6707b465e76a1d4dec46063255366b009ada49ea3f990b4bd5",
  "tmpl_mokultur_fact_card_images/fullImage/full": "f575e56f0c979cf2ae156c218af7180bf2b5c12de8bf8def8954ddfb8522c565",
  "tmpl_mokultur_fact_card_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_mokultur_fact_card_images/cover/primary-only": "93dd278e909ace56187d39c3f9e2dd59309c5374ffc52c248e0f509b89f27551",
  "tmpl_mokultur_fact_card_images/cover/custom-footer": "b53b4b18dee8158cd6c15ad1ff8d3cc479f89ef9037ed8cd591d1dac57a415ed",
  "tmpl_mokultur_fact_card_images/cover/custom-footer-empty": "73c5f8631940b131c1aba34349ae71d65591db4987088734897e0bb0a2f825b6",
  "tmpl_mokultur_fact_card_images/cover/resolved-footer": "d5672cf0fc2eeb0b16e55185e49c921571a75fca00252f7ecd3cb0299abaaa8c",
  "tmpl_mokultur_cinema_images/cover/full": "ae2c9b7ba8cf9dcb25009d8448f8e45d116529dbde8d43aa172d53a8e53f7732",
  "tmpl_mokultur_cinema_images/cover/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_mokultur_cinema_images/textImage/full": "95d976a7ccbf313b6676d040245fd2bf91e606103354c89090b0b1e0a51dd52d",
  "tmpl_mokultur_cinema_images/textImage/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_mokultur_cinema_images/quote/full": "0c9ab68261d4c443f36a81cd29e78c83c429d7f0c007584cadbe0acb24b97390",
  "tmpl_mokultur_cinema_images/quote/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_mokultur_cinema_images/closing/full": "e368cd4f37a20cab4dc7259d30f363c1253030a187f12b7d8d81261c2c234851",
  "tmpl_mokultur_cinema_images/closing/empty": "7cf2882c09c80484fe59da56e9f1c6bf7f96541ac03b23ff1a7a2e79804610e2",
  "tmpl_mokultur_cinema_images/fullImage/full": "6e86eb2f3fdddbb1cf4d72b20d362f5ad8577c99fbf7b6e5ecc2967093141801",
  "tmpl_mokultur_cinema_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_mokultur_cinema_images/cover/primary-only": "ae2c9b7ba8cf9dcb25009d8448f8e45d116529dbde8d43aa172d53a8e53f7732",
  "tmpl_mokultur_cinema_images/cover/custom-footer": "eb55da9fda1a1564e7b1393742206febaa635d825a923768e1e684bd7c1c537c",
  "tmpl_mokultur_cinema_images/cover/custom-footer-empty": "ae2c9b7ba8cf9dcb25009d8448f8e45d116529dbde8d43aa172d53a8e53f7732",
  "tmpl_mokultur_cinema_images/cover/resolved-footer": "9c4da09af8a67bec6f78ff0c2643aa16e8547f603a3a3ad2f1196f3743fccf22",
  "tmpl_mokultur_notes_images/cover/full": "08ee2f766b98f2ba83f058ec1fa24af068bc1c9c6dec5b915aa90c57973dc79a",
  "tmpl_mokultur_notes_images/cover/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_mokultur_notes_images/textImage/full": "76c028ebf4160cea918840086546efd1ca2a5305417b53258a5bc268e7dc9b00",
  "tmpl_mokultur_notes_images/textImage/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_mokultur_notes_images/quote/full": "19eab5fb9ec08bb7bd44b7db391d8eeed85a31f164227ef6551cc012909b1b45",
  "tmpl_mokultur_notes_images/quote/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_mokultur_notes_images/closing/full": "2b2c863b303e3e7aabd21ba756ceda5d2ace3d9049833fad2fb87b81bee85beb",
  "tmpl_mokultur_notes_images/closing/empty": "250007188eb31807dc1b3f47e731c7bc3431c0cc0c47968800d0b0f4c06c2831",
  "tmpl_mokultur_notes_images/fullImage/full": "f35d6b9d1e2397d671de935f341710f5103b1592647867da37e54c7d3f7bec88",
  "tmpl_mokultur_notes_images/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_mokultur_notes_images/cover/primary-only": "08ee2f766b98f2ba83f058ec1fa24af068bc1c9c6dec5b915aa90c57973dc79a",
  "tmpl_mokultur_notes_images/cover/custom-footer": "ed71f7e309a67bcd6d11ea27667e222c8a99152fe176121eeb2f9a56dbadc584",
  "tmpl_mokultur_notes_images/cover/custom-footer-empty": "08ee2f766b98f2ba83f058ec1fa24af068bc1c9c6dec5b915aa90c57973dc79a",
  "tmpl_mokultur_notes_images/cover/resolved-footer": "ff7611cd438dc8b2cf7d6e4a664e770917f478b93170ca903a7558bca8f09460",
  "tmpl_carousel_mokultur_v1/cover/full": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_carousel_mokultur_v1/cover/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_mokultur_v1/textImage/full": "74c98d31700e3c7a4aeec35b2f75f87f93965d4d9e33417c31059e720087d3a9",
  "tmpl_carousel_mokultur_v1/textImage/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_mokultur_v1/quote/full": "49d0760085bb1db00333aa6913eca186952ddfc3081ea9ed0041abfb58c8fdf7",
  "tmpl_carousel_mokultur_v1/quote/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_mokultur_v1/closing/full": "fbfa3a116d555c70a98a069c385fb5216b2dcd27752a4f901f6d5b4182354600",
  "tmpl_carousel_mokultur_v1/closing/empty": "7d18727077fdc298cdec3aecb31aaaec4e1241dfa28ee0bab789dc4e8ad72bd2",
  "tmpl_carousel_mokultur_v1/fullImage/full": "172fc47620f0a93f166146b60767ca11df32537077cae451efc32d5f25bef4e8",
  "tmpl_carousel_mokultur_v1/fullImage/empty": "81f0f004e5769ca0c1eac188a4a4b3b296b9cb0f4bf47dff4d7952a2581b8f17",
  "tmpl_carousel_mokultur_v1/cover/primary-only": "483fff293b375bc604d61ea9aa4fd14b2a61b739079e0daa1bc90cd95a85a135",
  "tmpl_carousel_mokultur_v1/cover/custom-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_carousel_mokultur_v1/cover/custom-footer-empty": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
  "tmpl_carousel_mokultur_v1/cover/resolved-footer": "146d2059b29bb2b272b01d109c8f04f16232e32803b42898a4811ff6e734d107",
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
