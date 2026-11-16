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
        .filter((type) => !(["tmpl_nk_hottake", "tmpl_nk_peringkat", "tmpl_nk_versus"].includes(definition.id) || (definition.id === "tmpl_nk_carousel" && ["cover", "quote", "closing"].includes(type))))
        // The Mokultur kit: Hot Take, quote and CTA pages draw no photo.
        .filter((type) => !(definition.id === "tmpl_mk_hottake" || (definition.id.startsWith("tmpl_mk_") && ["quote", "closing"].includes(type))))
        // Tweet: the photo is optional (a "+ Tambah foto" button, see "the slots per design").
        .filter(() => definition.id !== "tmpl_mokultur_tweet_card");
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
      // Tweet: a tweet without a photo offers "+ Tambah foto" instead of a placeholder.
      "tmpl_mokultur_tweet_card/cover/full": [S("image")],
      "tmpl_mokultur_tweet_card/cover/empty": [`${S("image")}:empty:optional`],
      "tmpl_mokultur_tweet_card/cover/custom-footer": [S("image"), S("footer")],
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
 * stay byte for byte what they were before the designs had slots. Hashes recorded at 676e1f3; Classic White re-recorded for its refreshed header and headline, then for its bold-word weight (headline.emphasisWeight) and photo layouts (mediaLayout); its quote and closing pages for their own layouts (classic-layouts.ts), then for photo-layout CSS only on pages that use it. Kutipan (quote card) and Tweet (tweet card) recorded when they were added; the Ngobrolin designs (tmpl_nk_*), the Mokultur kit (tmpl_mk_*) and Kutipan + Gambar / Judul Foto likewise.
 */
const sha = (html: string) => createHash("sha256").update(html).digest("hex");
const RECORDED: Record<string, string> = {
  "tmpl_mokultur_tweet_card/cover/full": "7c6f963da4eea1df0766625ef579137767342b57baecf70b23cf09aa27c65f87",
  "tmpl_mokultur_tweet_card/cover/empty": "180b904032720889e5756b729cb0e625c4bd15bd35f7638b60ddb494d06e713e",
  "tmpl_mokultur_tweet_card/cover/primary-only": "7c6f963da4eea1df0766625ef579137767342b57baecf70b23cf09aa27c65f87",
  "tmpl_mokultur_tweet_card/cover/custom-footer": "a8988bc63a8a16a9a6eddc78aa4a6ddfc9de60e8e725f6755c731c584cc53e3c",
  "tmpl_mokultur_tweet_card/cover/custom-footer-empty": "b98e69c53daebcb7efb8df2edfdcff11e568210eba5fafd05ea0cad9c5af9828",
  "tmpl_mokultur_tweet_card/cover/resolved-footer": "f049a0f83bdd04d18f39822d35eb2d7178b8c828812887284d12fbcdad900cb1",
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
  "tmpl_nk_kabar/cover/full": "3ce5491d3be3fb6a26b0a442be556c256eddea534665e0c8d1d907eef37154ae",
  "tmpl_nk_kabar/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_kabar/cover/primary-only": "3ce5491d3be3fb6a26b0a442be556c256eddea534665e0c8d1d907eef37154ae",
  "tmpl_nk_kabar/cover/custom-footer": "3ce5491d3be3fb6a26b0a442be556c256eddea534665e0c8d1d907eef37154ae",
  "tmpl_nk_kabar/cover/custom-footer-empty": "3ce5491d3be3fb6a26b0a442be556c256eddea534665e0c8d1d907eef37154ae",
  "tmpl_nk_kabar/cover/resolved-footer": "3ce5491d3be3fb6a26b0a442be556c256eddea534665e0c8d1d907eef37154ae",
  "tmpl_nk_kutipan/cover/full": "a668e098a9c90d19032f593afa003ff4c3ad50fe8dba70a0d063a396ba110bb2",
  "tmpl_nk_kutipan/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_kutipan/cover/primary-only": "a668e098a9c90d19032f593afa003ff4c3ad50fe8dba70a0d063a396ba110bb2",
  "tmpl_nk_kutipan/cover/custom-footer": "a668e098a9c90d19032f593afa003ff4c3ad50fe8dba70a0d063a396ba110bb2",
  "tmpl_nk_kutipan/cover/custom-footer-empty": "a668e098a9c90d19032f593afa003ff4c3ad50fe8dba70a0d063a396ba110bb2",
  "tmpl_nk_kutipan/cover/resolved-footer": "a668e098a9c90d19032f593afa003ff4c3ad50fe8dba70a0d063a396ba110bb2",
  "tmpl_nk_hottake/cover/full": "28bf11024431109e605abdaf3f74b7959a1820daa218b24cdce137455adaa3b2",
  "tmpl_nk_hottake/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_hottake/cover/primary-only": "28bf11024431109e605abdaf3f74b7959a1820daa218b24cdce137455adaa3b2",
  "tmpl_nk_hottake/cover/custom-footer": "28bf11024431109e605abdaf3f74b7959a1820daa218b24cdce137455adaa3b2",
  "tmpl_nk_hottake/cover/custom-footer-empty": "28bf11024431109e605abdaf3f74b7959a1820daa218b24cdce137455adaa3b2",
  "tmpl_nk_hottake/cover/resolved-footer": "28bf11024431109e605abdaf3f74b7959a1820daa218b24cdce137455adaa3b2",
  "tmpl_nk_peringkat/cover/full": "71b87be84b701218ec3cbbf23de52dbcd0de099fb878126a5363b4425ab3d50f",
  "tmpl_nk_peringkat/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_peringkat/cover/primary-only": "71b87be84b701218ec3cbbf23de52dbcd0de099fb878126a5363b4425ab3d50f",
  "tmpl_nk_peringkat/cover/custom-footer": "71b87be84b701218ec3cbbf23de52dbcd0de099fb878126a5363b4425ab3d50f",
  "tmpl_nk_peringkat/cover/custom-footer-empty": "71b87be84b701218ec3cbbf23de52dbcd0de099fb878126a5363b4425ab3d50f",
  "tmpl_nk_peringkat/cover/resolved-footer": "71b87be84b701218ec3cbbf23de52dbcd0de099fb878126a5363b4425ab3d50f",
  "tmpl_nk_versus/cover/full": "55738cd231f62cd9acaeced12e29ed60d0590b52049c3e04d36d9e0efba963e8",
  "tmpl_nk_versus/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_versus/cover/primary-only": "55738cd231f62cd9acaeced12e29ed60d0590b52049c3e04d36d9e0efba963e8",
  "tmpl_nk_versus/cover/custom-footer": "55738cd231f62cd9acaeced12e29ed60d0590b52049c3e04d36d9e0efba963e8",
  "tmpl_nk_versus/cover/custom-footer-empty": "55738cd231f62cd9acaeced12e29ed60d0590b52049c3e04d36d9e0efba963e8",
  "tmpl_nk_versus/cover/resolved-footer": "55738cd231f62cd9acaeced12e29ed60d0590b52049c3e04d36d9e0efba963e8",
  "tmpl_nk_carousel/cover/full": "240039fdcc5cde9b06d903ae32bf5e46177e14ac7e1a1e58de45e20b7eb1d104",
  "tmpl_nk_carousel/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel/textImage/full": "6924b8a7d1204ad8a82292c393cac59834f7cf8edcc419aa8b5fa1917a908a07",
  "tmpl_nk_carousel/textImage/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel/quote/full": "eba7e840fde3bc070fe311e55f36349df21c5e439590373686745e270eb2a89e",
  "tmpl_nk_carousel/quote/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel/closing/full": "cebe93a39d7f91c240bc8a96966f46def23f5f9fc89389a5326ebe1a46546617",
  "tmpl_nk_carousel/closing/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel/fullImage/full": "5719f1c519cdf7d9111eb17e7ff212ac72be3b09a9ce37b60278ac9f4831ec99",
  "tmpl_nk_carousel/fullImage/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel/cover/primary-only": "240039fdcc5cde9b06d903ae32bf5e46177e14ac7e1a1e58de45e20b7eb1d104",
  "tmpl_nk_carousel/cover/custom-footer": "240039fdcc5cde9b06d903ae32bf5e46177e14ac7e1a1e58de45e20b7eb1d104",
  "tmpl_nk_carousel/cover/custom-footer-empty": "240039fdcc5cde9b06d903ae32bf5e46177e14ac7e1a1e58de45e20b7eb1d104",
  "tmpl_nk_carousel/cover/resolved-footer": "240039fdcc5cde9b06d903ae32bf5e46177e14ac7e1a1e58de45e20b7eb1d104",
  "tmpl_nk_berita_penuh/cover/full": "4059bd567815a3c9f1a9ab6d66d0e08acc8f8e845597db6af830b16591c56c04",
  "tmpl_nk_berita_penuh/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_berita_penuh/cover/primary-only": "4059bd567815a3c9f1a9ab6d66d0e08acc8f8e845597db6af830b16591c56c04",
  "tmpl_nk_berita_penuh/cover/custom-footer": "4059bd567815a3c9f1a9ab6d66d0e08acc8f8e845597db6af830b16591c56c04",
  "tmpl_nk_berita_penuh/cover/custom-footer-empty": "4059bd567815a3c9f1a9ab6d66d0e08acc8f8e845597db6af830b16591c56c04",
  "tmpl_nk_berita_penuh/cover/resolved-footer": "4059bd567815a3c9f1a9ab6d66d0e08acc8f8e845597db6af830b16591c56c04",
  "tmpl_nk_berita_atas/cover/full": "e06747dfdcd6b54cab8072e076b940170b16b3e77330ed4e8304633bd2f17cb8",
  "tmpl_nk_berita_atas/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_berita_atas/cover/primary-only": "e06747dfdcd6b54cab8072e076b940170b16b3e77330ed4e8304633bd2f17cb8",
  "tmpl_nk_berita_atas/cover/custom-footer": "e06747dfdcd6b54cab8072e076b940170b16b3e77330ed4e8304633bd2f17cb8",
  "tmpl_nk_berita_atas/cover/custom-footer-empty": "e06747dfdcd6b54cab8072e076b940170b16b3e77330ed4e8304633bd2f17cb8",
  "tmpl_nk_berita_atas/cover/resolved-footer": "e06747dfdcd6b54cab8072e076b940170b16b3e77330ed4e8304633bd2f17cb8",
  "tmpl_nk_fakta_angka/cover/full": "3a32294bb10a429e1e5d0d90d38d041158607c29c42249aced6c48e66dd0697f",
  "tmpl_nk_fakta_angka/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_fakta_angka/cover/primary-only": "3a32294bb10a429e1e5d0d90d38d041158607c29c42249aced6c48e66dd0697f",
  "tmpl_nk_fakta_angka/cover/custom-footer": "3a32294bb10a429e1e5d0d90d38d041158607c29c42249aced6c48e66dd0697f",
  "tmpl_nk_fakta_angka/cover/custom-footer-empty": "3a32294bb10a429e1e5d0d90d38d041158607c29c42249aced6c48e66dd0697f",
  "tmpl_nk_fakta_angka/cover/resolved-footer": "3a32294bb10a429e1e5d0d90d38d041158607c29c42249aced6c48e66dd0697f",
  "tmpl_nk_fakta_gelembung/cover/full": "8bb09ed47d53ff6610723024f60b8bbedc90661cc9c82f593a47cf07ec44e85b",
  "tmpl_nk_fakta_gelembung/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_fakta_gelembung/cover/primary-only": "8bb09ed47d53ff6610723024f60b8bbedc90661cc9c82f593a47cf07ec44e85b",
  "tmpl_nk_fakta_gelembung/cover/custom-footer": "8bb09ed47d53ff6610723024f60b8bbedc90661cc9c82f593a47cf07ec44e85b",
  "tmpl_nk_fakta_gelembung/cover/custom-footer-empty": "8bb09ed47d53ff6610723024f60b8bbedc90661cc9c82f593a47cf07ec44e85b",
  "tmpl_nk_fakta_gelembung/cover/resolved-footer": "8bb09ed47d53ff6610723024f60b8bbedc90661cc9c82f593a47cf07ec44e85b",
  "tmpl_nk_dulu_sekarang/cover/full": "c36d5d8ed1249dd62bb51ba47d577da3cbb0085ab5427998ece4a60989613bb1",
  "tmpl_nk_dulu_sekarang/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_dulu_sekarang/cover/primary-only": "b58870f14f8d1d26dd2098cab83ac863531cfc266c8a6fb861c09c4764a700fb",
  "tmpl_nk_dulu_sekarang/cover/custom-footer": "c36d5d8ed1249dd62bb51ba47d577da3cbb0085ab5427998ece4a60989613bb1",
  "tmpl_nk_dulu_sekarang/cover/custom-footer-empty": "c36d5d8ed1249dd62bb51ba47d577da3cbb0085ab5427998ece4a60989613bb1",
  "tmpl_nk_dulu_sekarang/cover/resolved-footer": "c36d5d8ed1249dd62bb51ba47d577da3cbb0085ab5427998ece4a60989613bb1",
  "tmpl_nk_carousel_foto/cover/full": "967338eaa3e71a9945b31cac4a0a13b6f0ef685c625c2ed98cc624d3598892a9",
  "tmpl_nk_carousel_foto/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel_foto/textImage/full": "b70eb37e16c3565a4453ce2d148852c2bad1d576632af267e159048fe87d5d98",
  "tmpl_nk_carousel_foto/textImage/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel_foto/quote/full": "c0d0b46aa5cfe03217e52b06f03e8645a8c2a834e1dcba65d49ee6a60dc83b0d",
  "tmpl_nk_carousel_foto/quote/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel_foto/closing/full": "dfd6537e8fa027c344c0014f40b5451b54aae782427ea15875d401274eb4a20c",
  "tmpl_nk_carousel_foto/closing/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel_foto/fullImage/full": "743008e68c6789a4acf9b381484479e04e6c7d7ebe1cc7e71692fcbf6c725791",
  "tmpl_nk_carousel_foto/fullImage/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_carousel_foto/cover/primary-only": "967338eaa3e71a9945b31cac4a0a13b6f0ef685c625c2ed98cc624d3598892a9",
  "tmpl_nk_carousel_foto/cover/custom-footer": "967338eaa3e71a9945b31cac4a0a13b6f0ef685c625c2ed98cc624d3598892a9",
  "tmpl_nk_carousel_foto/cover/custom-footer-empty": "967338eaa3e71a9945b31cac4a0a13b6f0ef685c625c2ed98cc624d3598892a9",
  "tmpl_nk_carousel_foto/cover/resolved-footer": "967338eaa3e71a9945b31cac4a0a13b6f0ef685c625c2ed98cc624d3598892a9",
  "tmpl_nk_reels_review/cover/full": "fb4832f17fd29a1f31873592b9a0b179d9eacc67cca3565e09bbb24413bd8d87",
  "tmpl_nk_reels_review/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_reels_review/cover/primary-only": "fb4832f17fd29a1f31873592b9a0b179d9eacc67cca3565e09bbb24413bd8d87",
  "tmpl_nk_reels_review/cover/custom-footer": "fb4832f17fd29a1f31873592b9a0b179d9eacc67cca3565e09bbb24413bd8d87",
  "tmpl_nk_reels_review/cover/custom-footer-empty": "fb4832f17fd29a1f31873592b9a0b179d9eacc67cca3565e09bbb24413bd8d87",
  "tmpl_nk_reels_review/cover/resolved-footer": "fb4832f17fd29a1f31873592b9a0b179d9eacc67cca3565e09bbb24413bd8d87",
  "tmpl_nk_reels_ngobrol/cover/full": "e286a9a7ba05cc9d78407eb2c38e6bf40aaffa2ea11f519dd988a7d40d2dd7f1",
  "tmpl_nk_reels_ngobrol/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_reels_ngobrol/cover/primary-only": "e286a9a7ba05cc9d78407eb2c38e6bf40aaffa2ea11f519dd988a7d40d2dd7f1",
  "tmpl_nk_reels_ngobrol/cover/custom-footer": "e286a9a7ba05cc9d78407eb2c38e6bf40aaffa2ea11f519dd988a7d40d2dd7f1",
  "tmpl_nk_reels_ngobrol/cover/custom-footer-empty": "e286a9a7ba05cc9d78407eb2c38e6bf40aaffa2ea11f519dd988a7d40d2dd7f1",
  "tmpl_nk_reels_ngobrol/cover/resolved-footer": "e286a9a7ba05cc9d78407eb2c38e6bf40aaffa2ea11f519dd988a7d40d2dd7f1",
  "tmpl_nk_reels_kenapa/cover/full": "09196efa8192348934bb494fad5e1c4347a035866be43c89c84ef1ed2c768fbd",
  "tmpl_nk_reels_kenapa/cover/empty": "aff401c415b65568f7392ea9798f2befda8d44e227c005f97d319d252949c227",
  "tmpl_nk_reels_kenapa/cover/primary-only": "09196efa8192348934bb494fad5e1c4347a035866be43c89c84ef1ed2c768fbd",
  "tmpl_nk_reels_kenapa/cover/custom-footer": "09196efa8192348934bb494fad5e1c4347a035866be43c89c84ef1ed2c768fbd",
  "tmpl_nk_reels_kenapa/cover/custom-footer-empty": "09196efa8192348934bb494fad5e1c4347a035866be43c89c84ef1ed2c768fbd",
  "tmpl_nk_reels_kenapa/cover/resolved-footer": "09196efa8192348934bb494fad5e1c4347a035866be43c89c84ef1ed2c768fbd",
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
  "tmpl_mk_berita/cover/full": "b7c2510762e6838371f574deb82abbe71049fac606735d562d9c66889b7574e8",
  "tmpl_mk_berita/cover/empty": "4d91bad9490d9ae5c538933ebe57823316ff1dbc77c4ab84da383b9542c41ff1",
  "tmpl_mk_berita/cover/primary-only": "b7c2510762e6838371f574deb82abbe71049fac606735d562d9c66889b7574e8",
  "tmpl_mk_berita/cover/custom-footer": "b7c2510762e6838371f574deb82abbe71049fac606735d562d9c66889b7574e8",
  "tmpl_mk_berita/cover/custom-footer-empty": "b7c2510762e6838371f574deb82abbe71049fac606735d562d9c66889b7574e8",
  "tmpl_mk_berita/cover/resolved-footer": "b7c2510762e6838371f574deb82abbe71049fac606735d562d9c66889b7574e8",
  "tmpl_mk_kyc/cover/full": "b8b6c9700540478b8c3765764e0b0cf03757704a87c7cfb4300cf58537857052",
  "tmpl_mk_kyc/cover/empty": "4d91bad9490d9ae5c538933ebe57823316ff1dbc77c4ab84da383b9542c41ff1",
  "tmpl_mk_kyc/textImage/full": "585cd0c2a8152be4eb68826d41b37f06ab0ab48554ddf8f5866c4dd8679b2daa",
  "tmpl_mk_kyc/textImage/empty": "cfb69e5af530db024560f0bddb6d325d8684fb01168015058e20bf423632d681",
  "tmpl_mk_kyc/quote/full": "ac381319fbbdcedee9727d7225240af95892fe582d599b42a44596685f348827",
  "tmpl_mk_kyc/quote/empty": "e963f36d5d65c5e260b149d8a6d923cf5a264709a26d8e86ae9f3d5406747071",
  "tmpl_mk_kyc/closing/full": "df86edb0d5c46d1675232877a0163b6d8b3c64edd15aca29c5d0e11129d7e91a",
  "tmpl_mk_kyc/closing/empty": "c1f98a08f20055a5350d6cab40e1a2fda5ad0c1cec2da37ba28286dd2faf363d",
  "tmpl_mk_kyc/fullImage/full": "d790c2816f3eae5fb62c1517efee19d7d3980f64a8e53cd646a50939374c860f",
  "tmpl_mk_kyc/fullImage/empty": "4d91bad9490d9ae5c538933ebe57823316ff1dbc77c4ab84da383b9542c41ff1",
  "tmpl_mk_kyc/cover/primary-only": "b8b6c9700540478b8c3765764e0b0cf03757704a87c7cfb4300cf58537857052",
  "tmpl_mk_kyc/cover/custom-footer": "b8b6c9700540478b8c3765764e0b0cf03757704a87c7cfb4300cf58537857052",
  "tmpl_mk_kyc/cover/custom-footer-empty": "b8b6c9700540478b8c3765764e0b0cf03757704a87c7cfb4300cf58537857052",
  "tmpl_mk_kyc/cover/resolved-footer": "b8b6c9700540478b8c3765764e0b0cf03757704a87c7cfb4300cf58537857052",
  "tmpl_mk_ulasan/cover/full": "1860d79912d5e663a12d9846ce6faf239488801b679cfe09d0e2d2b3b33c8a64",
  "tmpl_mk_ulasan/cover/empty": "4d91bad9490d9ae5c538933ebe57823316ff1dbc77c4ab84da383b9542c41ff1",
  "tmpl_mk_ulasan/cover/primary-only": "1860d79912d5e663a12d9846ce6faf239488801b679cfe09d0e2d2b3b33c8a64",
  "tmpl_mk_ulasan/cover/custom-footer": "1860d79912d5e663a12d9846ce6faf239488801b679cfe09d0e2d2b3b33c8a64",
  "tmpl_mk_ulasan/cover/custom-footer-empty": "1860d79912d5e663a12d9846ce6faf239488801b679cfe09d0e2d2b3b33c8a64",
  "tmpl_mk_ulasan/cover/resolved-footer": "1860d79912d5e663a12d9846ce6faf239488801b679cfe09d0e2d2b3b33c8a64",
  "tmpl_mk_hottake/cover/full": "9ae574d0efdee13b49125ae8839b96fdb212b164f025118723d704bc0c8170f9",
  "tmpl_mk_hottake/cover/empty": "4d91bad9490d9ae5c538933ebe57823316ff1dbc77c4ab84da383b9542c41ff1",
  "tmpl_mk_hottake/cover/primary-only": "9ae574d0efdee13b49125ae8839b96fdb212b164f025118723d704bc0c8170f9",
  "tmpl_mk_hottake/cover/custom-footer": "9ae574d0efdee13b49125ae8839b96fdb212b164f025118723d704bc0c8170f9",
  "tmpl_mk_hottake/cover/custom-footer-empty": "9ae574d0efdee13b49125ae8839b96fdb212b164f025118723d704bc0c8170f9",
  "tmpl_mk_hottake/cover/resolved-footer": "9ae574d0efdee13b49125ae8839b96fdb212b164f025118723d704bc0c8170f9",
  "tmpl_mk_reels_cover/cover/full": "ca7242a05a5549d611f23923e533e175e85defeb1251c251d80a327b82cded0f",
  "tmpl_mk_reels_cover/cover/empty": "4d91bad9490d9ae5c538933ebe57823316ff1dbc77c4ab84da383b9542c41ff1",
  "tmpl_mk_reels_cover/cover/primary-only": "ca7242a05a5549d611f23923e533e175e85defeb1251c251d80a327b82cded0f",
  "tmpl_mk_reels_cover/cover/custom-footer": "ca7242a05a5549d611f23923e533e175e85defeb1251c251d80a327b82cded0f",
  "tmpl_mk_reels_cover/cover/custom-footer-empty": "ca7242a05a5549d611f23923e533e175e85defeb1251c251d80a327b82cded0f",
  "tmpl_mk_reels_cover/cover/resolved-footer": "ca7242a05a5549d611f23923e533e175e85defeb1251c251d80a327b82cded0f",
  "tmpl_mokultur_kutipan_gambar/cover/full": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_mokultur_kutipan_gambar/cover/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_kutipan_gambar/textImage/full": "7afee59274b8cd07e8173ebfaea657084d333f0220bf0b9f407e6ce1c50c5ea1",
  "tmpl_mokultur_kutipan_gambar/textImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_kutipan_gambar/quote/full": "cf327be68d8bff1e746f8237ea7bc5b275cfb29c85debd17db61decd139fccf4",
  "tmpl_mokultur_kutipan_gambar/quote/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_kutipan_gambar/closing/full": "8f206242ad95c3f16be2919709a9ba1c623036609b2d6766ac8569472c002ff4",
  "tmpl_mokultur_kutipan_gambar/closing/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_kutipan_gambar/fullImage/full": "019f8f09a23ca9d88c73b6eda3c0e31933c9cfef5b85c58b9ac53be6447d2de8",
  "tmpl_mokultur_kutipan_gambar/fullImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_kutipan_gambar/cover/primary-only": "146e2170aef68a21df4e32cadf4c7d76be990665f39f07c216ec928367523419",
  "tmpl_mokultur_kutipan_gambar/cover/custom-footer": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_mokultur_kutipan_gambar/cover/custom-footer-empty": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_mokultur_kutipan_gambar/cover/resolved-footer": "d87d72d47fff53c3f37f5bcd9fb001e8b9bd2c975b02c7b01510a21e89f36dc7",
  "tmpl_mokultur_judul_foto/cover/full": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_mokultur_judul_foto/cover/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_judul_foto/textImage/full": "4ffb1b56393daef87c50b63beb27fd5dd02f83bdcd9ad2707afab94c8311802b",
  "tmpl_mokultur_judul_foto/textImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_judul_foto/quote/full": "2a4470160bb191e917017401eea8db2106e1e100da34cf73c7f8327f9e135a38",
  "tmpl_mokultur_judul_foto/quote/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_judul_foto/closing/full": "9e2bb7cd2e6de6a222aa27f45c77e0beef6233bbfc3363223a07bc6d294010a2",
  "tmpl_mokultur_judul_foto/closing/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_judul_foto/fullImage/full": "449ea868662d2de370c60e2ab1f29a9dc931dda1ac6dd8f498bffc80e7296b49",
  "tmpl_mokultur_judul_foto/fullImage/empty": "77ea8d95db89bd2e2d1e2965a65c6a80666dafcb2c042c9281a494d896ee9956",
  "tmpl_mokultur_judul_foto/cover/primary-only": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_mokultur_judul_foto/cover/custom-footer": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_mokultur_judul_foto/cover/custom-footer-empty": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
  "tmpl_mokultur_judul_foto/cover/resolved-footer": "63937b82f594ac422c65faf048368a2bc7d190b8edac254475883758e2d6249e",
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
