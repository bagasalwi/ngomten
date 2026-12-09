import { describe, expect, it } from "bun:test";
import { EXTRA_PAGE_TYPES, BINCANG_PALETTES, bincangHeadlineSize, normalizeBrand, renderImageSlideHtml, templateRegistry } from "../packages/template-engine/src";

const brand = normalizeBrand({}, "Ngobrolin Kultur");

const style = { nkLayout: "carousel-foto", nkPalette: "sambal", nkLogo: "ikon", headline: { autoFit: true } };
const draw = (slideType: string, content: Record<string, any>, images: Record<string, string> = {}, extra: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "bincang", slideType, content, images, style, brand, ...extra } as any);
const sambal = BINCANG_PALETTES.sambal;

describe("Bincang: the extra pages in its own look", () => {
  it("are page types of its feed and carousel templates, not of its Reels covers", () => {
    for (const id of ["tmpl_bincang_carousel_foto", "tmpl_bincang_carousel", "tmpl_bincang_kabar", "tmpl_bincang_berita_penuh"]) {
      const types = templateRegistry.get(id)?.slideTypes || {};
      expect(EXTRA_PAGE_TYPES.every((type) => type in types)).toBe(true);
    }
    expect("eventCover" in (templateRegistry.get("tmpl_bincang_reels_review")?.slideTypes || {})).toBe(false);
    expect(bincangHeadlineSize("kabar", "eventCover")).toBe(96);
    expect(bincangHeadlineSize("carousel-foto", "photos")).toBe(0);
  });

  it("draws every page with the logo slot, Bricolage titles with a Garamond word and Inter text", () => {
    for (const type of EXTRA_PAGE_TYPES) {
      const html = draw(type, { heading: "Judul **kata**", badge: "Label" }, { primary: "/a.jpg" });
      expect(html).toContain(`class="nk nk-page nk-${type}"`);
      expect(html).toContain('aria-label="Ngobrolin Kultur"');
      expect(html).toContain("font-family:'EB Garamond',serif;font-style:italic");
      expect(html).not.toContain("Plus Jakarta Sans'");
    }
  });

  it("Sampul event: photo full bleed, the label with a live dot, a red panel with name, date and venue", () => {
    const html = draw("eventCover", { badge: "Liputan", heading: "Kultur Fest **2026**", eventDate: "1–3 Nov", eventPlace: "JIExpo" }, { primary: "/e.jpg" });
    expect(html).toContain(`<span class="label badge" style="background:${sambal.label};color:${sambal.labelText}"><i class="dot" style="background:${sambal.utama}"></i>Liputan</span>`);
    expect(html).toContain(`background:${sambal.utama};color:${sambal.onUtama}`);
    expect(html).toContain('<span class="evalue summary">1–3 Nov</span>');
    expect(html).toContain("Kultur Fest <strong>2026</strong>");
  });

  it("Rekap foto: the mosaic full bleed with charcoal seams, under the title or alone with a credit pill", () => {
    const four = { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg", quaternary: "/d.jpg" };
    const titled = draw("eventRecap", { badge: "Rekap", heading: "Malam **terakhir**" }, four);
    expect(titled).toContain('class="pgrid pgrid--bleed" style="grid-template-columns:1fr 1fr 1fr;grid-template-rows:50fr 50fr');
    expect(titled).toContain("pic--wide");
    const dump = draw("eventRecap", { source: "Foto: Tim" }, { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg" });
    expect(dump).toContain("pic--tall");
    expect(dump).toContain('<span class="credit"');
    // In the editor: the split line and the next photo's add button.
    const editor = draw("eventRecap", {}, { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg" }, { imageSlots: true, slideId: "sld_1_1_ab" });
    expect(editor).toContain('data-slide="sld_1_1_ab" data-split-axis="x" data-split-tracks="2"');
    expect(editor).toContain("ms-slot-add");
    expect(editor).toContain("data-photo-split");
  });

  it("Angka event on red, Sorotan in the speech bubble, Rundown with red time pills, Produk with its button", () => {
    const stats = draw("eventStats", { heading: "Dalam angka", stats: [{ value: "12.400", label: "pengunjung" }, { value: "86", label: "booth" }] });
    expect(stats).toContain(`style="background:${sambal.utama}"`);
    expect(stats).toContain(`<strong class="enum" style="color:${sambal.accentOnUtama}">12.400</strong>`);
    const spot = draw("eventSpotlight", { heading: "Nama", handle: "@akun" }, { primary: "/c.jpg" });
    expect(spot).toContain('class="pic pic-bubble"');
    expect(spot).toContain('<clipPath id="nk-bubble"');
    expect(spot).toContain(">@akun</span>");
    const rundown = draw("eventRundown", { heading: "Rundown", body: "10.00 Pintu dibuka\nAfter party" });
    expect(rundown).toContain(`<b style="background:${sambal.utama};color:${sambal.onUtama}">10.00</b>`);
    expect(rundown).toContain(">After party</span>");
    const product = draw("product", { heading: "Ita-bag", productInfo: "Rp 350.000" }, { primary: "/p.jpg" });
    expect(product).toContain(`<span class="button" style="background:${sambal.utama};color:${sambal.onUtama}">Rp 350.000</span>`);
  });

  it("puts the logo on what is under it and follows the palette, logo and title size", () => {
    // Cream pages take the dark logo (red bubble), photo pages the light one.
    expect(draw("eventRundown", { heading: "x" })).toContain(`<path d="M10.08`);
    expect(draw("eventRundown", { heading: "x" })).toContain(`fill="${sambal.utama}"></path>`);
    expect(draw("eventCover", { heading: "x" }, { primary: "/e.jpg" })).toContain(`fill="${sambal.krem}"></path>`);
    const senja = renderImageSlideHtml({ design: "bincang", slideType: "eventStats", content: { heading: "x" }, images: {}, brand, style: { ...style, nkPalette: "senja", nkLogo: "teks", headline: { fontSize: 120 } } } as any);
    expect(senja).toContain(`style="background:${BINCANG_PALETTES.senja.utama}"`);
    expect(senja).toContain('class="wordmark"');
    expect(senja).toContain(`font-size:calc(var(--k, 1) * ${+(120 / 10.8).toFixed(4)}cqw)`);
    // The carousel number when the page has no label.
    expect(draw("eventMoment", { heading: "x" }, { primary: "/m.jpg" }, { slideNumber: 3, slideCount: 7 })).toContain(">3/7</span>");
  });

  it("Kutipan's quote mark can be turned off; the other Ngobrolin pages are unchanged", () => {
    const kutipan = (extra: Record<string, any> = {}) => renderImageSlideHtml({ design: "bincang", slideType: "cover", content: { title: "Kata" }, images: {}, style: { nkLayout: "kutipan", ...extra } } as any);
    expect(kutipan()).toContain('<span class="mark" aria-hidden="true"');
    expect(kutipan({ quoteMarks: false })).not.toContain('class="mark"');
    expect(renderImageSlideHtml({ design: "bincang", slideType: "cover", content: { title: "x" }, images: {}, style: { nkLayout: "kabar" } } as any)).not.toContain("nk-page");
  });
});
