import { describe, expect, it } from "bun:test";
import { EXTRA_PAGE_TYPES, STIKER_PAGE_TITLE, STIKER_THEMES, stikerPageTextDefaults, renderImageSlideHtml, templateRegistry } from "../packages/template-engine/src";

const style = { mkLayout: "berita", mkRubrik: "berita", mkTheme: "kertas", headline: { autoFit: true } };
const draw = (slideType: string, content: Record<string, any>, images: Record<string, string> = {}, extra: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "stiker", slideType, content, images, style, logoUrl: "/logo.png", ...extra } as any);
const kertas = STIKER_THEMES.kertas;

describe("Mokultur kit: the extra pages in its own look", () => {
  it("are page types of its feed templates, not of its Reels cover", () => {
    for (const id of ["tmpl_stiker_berita", "tmpl_stiker_kyc", "tmpl_stiker_ulasan", "tmpl_stiker_hottake"]) {
      const types = templateRegistry.get(id)?.slideTypes || {};
      expect(EXTRA_PAGE_TYPES.every((type) => type in types)).toBe(true);
      // Its own claim card and CTA page too.
      expect(["cover", "textImage", "quote", "closing"].every((type) => type in types)).toBe(true);
    }
    expect(Object.keys(templateRegistry.get("tmpl_stiker_reels_cover")?.slideTypes || {})).toEqual(["cover", "textImage", "fullImage"]);
  });

  it("draws every page with the kit's logo slot, Archivo and the kuning emphasis block", () => {
    for (const type of EXTRA_PAGE_TYPES) {
      const html = draw(type, { heading: "Judul **kata**", badge: "Label" }, { primary: "/a.jpg" }, { slideNumber: 2, slideCount: 3 });
      expect(html).toContain(`class="mk mk-page mk-${type}" data-design="stiker"`);
      expect(html).toContain('<img class="logo"');
      expect(html).toContain("font-family:Archivo");
      expect(html).toContain("background:#EEFF33;color:#141414;padding:0 .14em");
      expect(html).not.toContain("Plus Jakarta Sans'");
      expect(html).toContain('class="geser"');
      if (type !== "photos") expect(html).toContain("Judul <strong>kata</strong>");
    }
  });

  it("puts the label top right in the rubrik colour, else the page's position, and leaves Geser off the last page", () => {
    expect(draw("textPhotos", { heading: "x", badge: "Galeri" }, { primary: "/a.jpg" })).toContain('<span class="tag category" style="background:#EEFF33">Galeri</span>');
    const numbered = draw("textPhotos", { heading: "x" }, { primary: "/a.jpg" }, { slideNumber: 3, slideCount: 3 });
    expect(numbered).toContain('<span class="tag tag--posisi">3/3</span>');
    expect(numbered).not.toContain('class="geser"');
    // A single page shows the rubrik; a hidden tag hides it.
    expect(draw("eventStats", { heading: "x" }, {}, { slideNumber: 1, slideCount: 1 })).toContain(">Berita</span>");
    const hidden = renderImageSlideHtml({ design: "stiker", slideType: "eventStats", content: { heading: "x", badge: "Hari 1" }, images: {}, style: { ...style, categoryVisible: false }, slideNumber: 1, slideCount: 1 } as any);
    expect(hidden).not.toContain('class="tag category');
  });

  it("Gambar saja and Rekap foto: kartu sharing the area, the split line and the next photo's button in the editor", () => {
    const two = draw("photos", { source: "Foto: Tim" }, { primary: "/a.jpg", secondary: "/b.jpg" });
    expect(two).toContain('class="pgrid" style="grid-template-columns:1fr;grid-template-rows:50fr 50fr"');
    expect(two).toContain(`border:${+(3 / 10.8).toFixed(4)}cqw solid ${kertas.garis};border-radius:${+(20 / 10.8).toFixed(4)}cqw`);
    expect(two).toContain(">Foto: Tim</p>");
    const recap = draw("eventRecap", { heading: "Malam **terakhir**" }, { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg" }, { imageSlots: true, slideId: "sld_1_1_ab" });
    expect(recap).toContain("pic--tall");
    expect(recap).toContain('data-slide="sld_1_1_ab" data-split-axis="x" data-split-tracks="2"');
    expect(recap).toContain("ms-slot-add");
    expect(recap).toContain("data-photo-split");
  });

  it("Sampul event on its photo, Angka event on kartu, Rundown with kuning time pills, Sorotan and Produk", () => {
    const cover = draw("eventCover", { badge: "Liputan", heading: "Kultur Fest **2026**", eventDate: "1–3 Nov", eventPlace: "JIExpo" }, { primary: "/e.jpg" });
    expect(cover).toContain('class="pic bleed"');
    expect(cover).toContain('<i class="dot" aria-hidden="true"></i>Liputan</span>');
    expect(cover).toContain('<span class="evalue sm summary">1–3 Nov</span>');
    // The white logo on the photo.
    expect(cover).not.toBe(draw("eventCover", { heading: "x" }, { primary: "/e.jpg" }));
    const stats = draw("eventStats", { heading: "Dalam angka", stats: [{ value: "12.400", label: "pengunjung" }, { value: "86", label: "booth" }] });
    expect(stats).toContain('<div class="estats estats--2"><div class="estat"><strong class="enum">12.400</strong><span class="estat-label">pengunjung</span></div>');
    const rundown = draw("eventRundown", { heading: "Rundown", body: "10.00 Pintu dibuka\nAfter party" });
    expect(rundown).toContain('<span class="etime"><b>10.00</b></span><span class="eact sm summary">Pintu dibuka</span>');
    expect(rundown).toContain('<span class="etime"></span><span class="eact sm summary">After party</span>');
    const spot = draw("eventSpotlight", { badge: "Cosplayer", heading: "Nama", handle: "@akun" }, { primary: "/c.jpg" });
    expect(spot).toContain('<span class="akun">@akun</span>');
    const product = draw("product", { heading: "Ita-bag", body: "Kanvas", productInfo: "Rp 350.000" }, { primary: "/p.jpg" });
    expect(product).toContain('<span class="harga">Rp 350.000</span>');
    const moment = draw("eventMoment", { momentLabel: "Hari 1 · 19.40", heading: "Momen" }, { primary: "/m.jpg" });
    expect(moment).toContain('class="tag category momen"');
  });

  it("follows the theme, rubrik, emphasis and the person's own type", () => {
    const tinta = renderImageSlideHtml({ design: "stiker", slideType: "textPhotos", content: { heading: "x **y**" }, images: { primary: "/a.jpg" }, style: { ...style, mkTheme: "tinta", mkRubrik: "ulasan", mkEmphasis: "italic", headline: { fontSize: 70, color: "#FF0000" } } } as any);
    expect(tinta).toContain(`background:${STIKER_THEMES.tinta.surface};color:${STIKER_THEMES.tinta.ink}`);
    expect(tinta).toContain("font-style:italic;font-weight:900;background:none");
    expect(tinta).toContain(".hl{font-size:calc(var(--k, 1) * 6.4815cqw)!important;color:#FF0000!important}");
    // On the page colour Ulasan draws the same logo as Berita (the dark version is for photos).
    const ulasan = renderImageSlideHtml({ design: "stiker", slideType: "eventRundown", content: { heading: "x" }, images: {}, style: { mkLayout: "ulasan" }, logoUrl: "/logo.png" } as any);
    const berita = renderImageSlideHtml({ design: "stiker", slideType: "eventRundown", content: { heading: "x" }, images: {}, style: { mkLayout: "berita" }, logoUrl: "/logo.png" } as any);
    expect(ulasan.match(/<img class="logo" src="([^"]+)"/)?.[1]).toBe(berita.match(/<img class="logo" src="([^"]+)"/)?.[1]);
  });

  it("keeps an emphasised word readable when the kuning block is off", () => {
    const off = renderImageSlideHtml({ design: "stiker", slideType: "eventCover", content: { heading: "Nama **Event**" }, images: { primary: "/e.jpg" }, style: { ...style, headline: { emphasisBackgroundEnabled: false } } } as any);
    expect(off).toContain(".hl strong,.hl em{color:inherit}");
    expect(off).toContain("background:none!important");
    expect(draw("eventCover", { heading: "Nama **Event**" }, { primary: "/e.jpg" })).not.toContain("color:inherit}");
  });

  it("gives the editor each page's own type as defaults", () => {
    expect(stikerPageTextDefaults(style, "berita", "eventCover").headline).toMatchObject({ fontSize: STIKER_PAGE_TITLE.eventCover.px, fontWeight: 900, color: "#FFFFFA" });
    expect(stikerPageTextDefaults(style, "berita", "product").headline).toMatchObject({ fontSize: 64, fontWeight: 800, color: kertas.ink });
    expect(stikerPageTextDefaults({ ...style, mkTheme: "tinta" }, "berita", "eventRundown").backgroundColor).toBe(STIKER_THEMES.tinta.surface);
  });

  it("leaves the kit's own pages as they were", () => {
    const cover = renderImageSlideHtml({ design: "stiker", slideType: "cover", content: { title: "x" }, images: { primary: "/a.jpg" }, style } as any);
    expect(cover).toContain('class="mk mk-berita mk-cover"');
    expect(cover).not.toContain("mk-page");
  });
});
