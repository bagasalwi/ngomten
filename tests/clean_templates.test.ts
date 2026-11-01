import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { CLEAN_TEMPLATES, IMAGE_DESIGNS, cleanPageNeedsPhoto, parseRundownLine, cleanPhotoGrid, cleanTextDefaults, getBuiltInTemplateDefaults, imageDesignForTemplate, photoArrangeOf, photoSplitOf, renderImageSlideHtml, slideEditorialCopy, templatePreviewSample, templateRegistry, validateEditorialStyleOverrides } from "../packages/template-engine/src";

const style = (id: string) => { const d = getBuiltInTemplateDefaults(id) as any; return { ...d, ...(d.editorialStyle || {}) }; };
const render = (id: string, content: Record<string, any>, images: Record<string, string> = {}, extra: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "clean", slideType: "cover", content, images, style: style(id), logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any, ...extra } as any);

describe("Kutipan + Gambar and Judul Foto", () => {
  it("are two 4:5 templates of the clean design, single or carousel, enabled for Mokultur by 0034", () => {
    expect(CLEAN_TEMPLATES.map((t) => t.id)).toEqual(["tmpl_mokultur_kutipan_gambar", "tmpl_mokultur_judul_foto"]);
    for (const t of CLEAN_TEMPLATES) {
      expect(imageDesignForTemplate(t.id)).toBe("clean");
      expect(templateRegistry.get(t.slug)?.dimensions).toEqual({ width: 1080, height: 1350 });
      expect(IMAGE_DESIGNS.find((d) => d.id === t.id)?.allowedModes).toEqual(["single", "carousel"]);
      expect(templateRegistry.createDefaultSlide(t.slug, "cover", 1).content?.badge).toBe("");
    }
    const sql = readFileSync("packages/database/drizzle/0034_mokultur_clean_templates.sql", "utf8");
    expect(sql).toContain("JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'");
  });

  it("Kutipan: the quote between curly marks with bold phrases, one or two framed pictures", () => {
    const one = render("tmpl_mokultur_kutipan_gambar", { title: "Kalau **deketnya gampang**, nanti **asingnya juga gampang.**" }, { primary: "/a.jpg" });
    expect(one).toContain('<span class="mark">“</span>Kalau <strong>deketnya gampang</strong>');
    expect(one).toContain('<span class="mark mark--close">”</span>');
    expect(one).toContain("font-family:'Plus Jakarta Sans'");
    expect(one).toContain('<div class="pics" style="position:relative">');
    const two = render("tmpl_mokultur_kutipan_gambar", { title: "“Sudah dikutip”" }, { primary: "/a.jpg", secondary: "/b.jpg" });
    expect(two).toContain('class="pics pics--two"');
    expect(two).toContain('src="/b.jpg"');
    expect(two).not.toContain('class="mark"');
    // Without a picture the quote stands alone.
    expect(render("tmpl_mokultur_kutipan_gambar", { title: "Hanya kutipan" })).not.toContain('class="pics');
    // In the editor an empty second picture is an add button, not a frame.
    const slots = render("tmpl_mokultur_kutipan_gambar", { title: "x" }, { primary: "/a.jpg" }, { imageSlots: true, slideId: "sld_1_1_ab" });
    expect(slots).toContain("ms-slot-add");
  });

  it("Judul Foto: the photo on top, the credit, a lead line and the headline with its highlight word", () => {
    const html = render("tmpl_mokultur_judul_foto", { title: "Punya Karier **Bagus**", subtitle: "Belajar dari Gye Su-Jeong…", source: "Foto: Instagram/sbsdrama.official" }, { primary: "/a.jpg" });
    expect(html).toContain('class="pic photo pic--top"');
    expect(html).toContain('<p class="credit">Foto: Instagram/sbsdrama.official</p>');
    expect(html).toContain('<p class="lead summary">Belajar dari Gye Su-Jeong…</p>');
    expect(html).toContain(".judul strong,.judul b{font-weight:800;color:#F1FF32}");
    expect(html).toContain('<img src="/logo.png"');
  });

  it("checks its style and shows its own samples in pickers", () => {
    expect(validateEditorialStyleOverrides({ cleanLayout: "judul-foto" } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ cleanLayout: "lain" } as any)).toBe("Tata letak tidak dikenal.");
    expect(templatePreviewSample("tmpl_mokultur_kutipan_gambar", { headline: "x", category: "KULTUR" }).category).toBe("");
    expect(templatePreviewSample("tmpl_mokultur_judul_foto", { headline: "x" }).headline).toContain("Karier");
  });

  it("draws a page nobody changed without override rules, and no category until one is typed", () => {
    const html = render("tmpl_mokultur_judul_foto", { title: "Judul", badge: "" }, { primary: "/a.jpg" });
    expect(html).not.toContain("!important");
    expect(html).not.toContain('class="tag');
    const tagged = render("tmpl_mokultur_kutipan_gambar", { title: "Kutipan", badge: "Kata Mereka" });
    expect(tagged).toContain('<span class="tag category">Kata Mereka</span>');
    // categoryVisible: false hides it without losing the text.
    expect(renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "x", badge: "Karier" }, images: {}, style: { ...style("tmpl_mokultur_kutipan_gambar"), categoryVisible: false } } as any)).not.toContain('class="tag');
  });

  it("lets every text, the category, the logo, the picture and each element's place be changed", () => {
    const changed = renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "Punya **Karier**", subtitle: "Lead", source: "Foto: X", badge: "Karier" }, images: { primary: "/a.jpg" }, logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any,
      style: { ...style("tmpl_mokultur_judul_foto"),
        headline: { fontFamily: "georgia", fontSize: 90, fontWeight: 700, color: "#FF0000", textAlign: "center", emphasisColor: "#00FF00", letterSpacing: 0, lineHeight: 1.2 },
        summary: { fontFamily: "space-grotesk", fontSize: 40, color: "#EEEEEE" },
        source: { fontSize: 30, color: "#AAAAAA", textAlign: "left" },
        category: { backgroundColor: "#123456", color: "#FFFFFF", fontFamily: "archivo", backgroundRadius: 100 },
        backgroundColor: "#112233", logoScale: 1.5, logoPosition: "center", mediaSize: 80, gradientStrength: 30,
        elementOffsets: { logo: { x: 0, y: 54 }, text: { x: -108, y: 0 }, category: { x: 10, y: 0 }, source: { x: 0, y: -20 }, media: { x: 0, y: 27 } } } } as any);
    expect(changed).toContain(".quote,.judul{font-family:Georgia, 'Times New Roman', serif!important;font-size:calc(var(--k, 1) * 8.3333cqw)!important;font-weight:700!important;color:#FF0000!important;line-height:1.2!important;letter-spacing:0cqw!important;text-align:center!important}");
    expect(changed).toContain(".quote strong,.judul strong,.quote b,.judul b{color:#00FF00!important}");
    // Space Grotesk and Archivo travel with the document once they are used.
    expect(changed).toContain("font-family:'Space Grotesk'");
    expect(changed).toContain("@font-face{font-family:'Space Grotesk'");
    expect(changed).toContain("font-family:'Archivo'");
    expect(changed).toContain(".tag{font-family:Archivo, 'Arial Black', Arial, sans-serif!important;color:#FFFFFF!important;background:#123456!important;border-radius:999px!important}");
    expect(changed).toContain(".clean-kutipan,.clean-judul{background:#112233}");
    expect(changed).toContain(".logos{left:10cqw!important;right:10cqw;justify-content:center}");
    expect(changed).toContain(".pic--top{height:66.6667cqw}");
    expect(changed).toContain(".logos{translate:0cqw 5cqw!important}");
    expect(changed).toContain(".fitbox{translate:-10cqw 0cqw!important}");
    expect(changed).toContain(".pics,.pic--top,.fade{translate:0cqw 2.5cqw!important}");
    // The text follows the smaller photo up.
    expect(changed).toContain(`top:${+((720 - 240) / 10.8).toFixed(4)}cqw`);
    // "Tanpa logo" is logoVisible: false.
    expect(renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "x" }, images: {}, logoUrl: "/logo.png", style: { ...style("tmpl_mokultur_kutipan_gambar"), logoVisible: false } } as any)).not.toContain('class="logos');
  });

  it("rounds the pictures of both layouts", () => {
    for (const id of ["tmpl_mokultur_kutipan_gambar", "tmpl_mokultur_judul_foto"]) {
      const html = renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "x" }, images: { primary: "/a.jpg" }, style: { ...style(id), mediaRadius: 54 } } as any);
      expect(html).toContain(".pic{border-radius:5cqw}");
    }
    expect(render("tmpl_mokultur_kutipan_gambar", { title: "x" }, { primary: "/a.jpg" })).not.toContain("border-radius:5cqw");
  });

  it("checks the new keys", () => {
    expect(validateEditorialStyleOverrides({ elementOffsets: { logo: { x: 10, y: -20 } }, mediaSize: 120, mediaBorder: 0, categoryVisible: false } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ elementOffsets: { kepala: { x: 1 } } } as any)).toBe("Elemen tidak dikenal.");
    expect(validateEditorialStyleOverrides({ elementOffsets: { logo: { x: 5000 } } } as any)).toContain("maksimal");
    expect(validateEditorialStyleOverrides({ mediaSize: 10 } as any)).toContain("Ukuran gambar");
    expect(validateEditorialStyleOverrides({ headline: { fontFamily: "plus-jakarta-sans" } } as any)).toBeNull();
  });
});

describe("Kutipan + Gambar picture pages (Gambar saja, Teks + gambar)", () => {
  const page = (slideType: string, content: Record<string, any>, images: Record<string, string>, extra: Record<string, any> = {}, id = "tmpl_mokultur_kutipan_gambar") =>
    renderImageSlideHtml({ design: "clean", slideType, content, images, style: style(id), logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any, ...extra } as any);
  const two = { primary: "/a.jpg", secondary: "/b.jpg" };
  const four = { ...two, tertiary: "/c.jpg", quaternary: "/d.jpg" };

  it("are page types of both clean templates, titled with heading", () => {
    for (const t of CLEAN_TEMPLATES) {
      const types = templateRegistry.get(t.slug)?.slideTypes || {};
      expect(types.photos?.name).toBe("Gambar saja");
      expect(types.textPhotos?.name).toBe("Teks + gambar");
      expect(templateRegistry.createDefaultSlide(t.slug, "textPhotos", 2).content).toMatchObject({ heading: "", quaternaryImage: "" });
    }
    expect(slideEditorialCopy("textPhotos", { heading: "Teks **atas**" }).headline).toBe("Teks **atas**");
  });

  it("Gambar saja: one or two pictures stacked by the split, no text, the next slot an add button in the editor", () => {
    const one = page("photos", { heading: "tidak tampil" }, { primary: "/a.jpg" });
    expect(one).toContain('<div class="pgrid" style="grid-template-columns:1fr;grid-template-rows:1fr">');
    expect(one).not.toContain("tidak tampil");
    expect(page("photos", {}, two)).toContain("grid-template-rows:50fr 50fr");
    expect(page("photos", { photoSplit: 65 }, two)).toContain("grid-template-rows:65fr 35fr");
    // Side by side, and the split is clamped to 20–80.
    expect(page("photos", { photoArrange: "grid", photoSplit: 95 }, two)).toContain("grid-template-columns:80fr 20fr;grid-template-rows:1fr");
    // A third picture never shows on this page.
    expect(page("photos", {}, { ...two, tertiary: "/c.jpg" })).not.toContain("/c.jpg");
    const editor = page("photos", {}, { primary: "/a.jpg" }, { imageSlots: true, slideId: "sld_1_1_ab" });
    expect(editor).toContain("ms-slot-add");
    expect(editor).toContain("Gambar 2");
  });

  it("Teks + gambar: the text above one to four pictures, three as one wide over two, four as 2×2", () => {
    const html = page("textPhotos", { heading: "Siapa sangka **20 tahun**", source: "BLEACH" }, two);
    expect(html).toContain('<p class="ptext headline">Siapa sangka <strong>20 tahun</strong></p>');
    expect(html).toContain('<p class="credit-line source">BLEACH</p>');
    expect(html).toContain("grid-template-rows:50fr 50fr");
    const three = page("textPhotos", { heading: "x" }, { ...two, tertiary: "/c.jpg" });
    expect(three).toContain("grid-template-columns:1fr 1fr;grid-template-rows:50fr 50fr");
    expect(three).toContain("pic--wide");
    const all = page("textPhotos", { heading: "x", photoArrange: "rows", photoSplit: 40 }, four);
    expect(all).toContain("grid-template-rows:40fr 20fr 20fr 20fr");
    expect(all).toContain('src="/d.jpg"');
    // An emptied middle picture closes up.
    expect(page("textPhotos", { heading: "x" }, { primary: "/a.jpg", tertiary: "/c.jpg" })).toContain("grid-template-rows:50fr 50fr");
    // Judul Foto keeps its dark page.
    expect(page("textPhotos", { heading: "x" }, two, {}, "tmpl_mokultur_judul_foto")).toContain('class="clean clean-judul clean-photos"');
  });

  it("draws the split line and its script only in the editor preview", () => {
    const editor = page("textPhotos", { heading: "x", photoSplit: 30 }, two, { imageSlots: true, slideId: "sld_1_1_ab" });
    expect(editor).toContain('class="psplit psplit--y" role="separator"');
    expect(editor).toContain('aria-valuenow="30"');
    expect(editor).toContain('data-slide="sld_1_1_ab" data-split-axis="y" data-split-tracks="2"');
    expect(editor).toContain("mokusocial:photo-split");
    const render = page("textPhotos", { heading: "x" }, two);
    expect(render).not.toContain("psplit\"");
    expect(render).not.toContain("data-photo-split");
    expect(render).not.toContain("data-split-axis");
    // One picture: nothing to split.
    expect(page("photos", {}, { primary: "/a.jpg" }, { imageSlots: true, slideId: "sld_1_1_ab" })).not.toContain('role="separator"');
  });

  it("zooms a picture from its focus point, and leaves unzoomed pictures as they were", () => {
    expect(page("textPhotos", { heading: "x", cropZoom: 1.5, cropX: 30, cropY: 40 }, two)).toContain('style="object-position:30% 40%;transform:scale(1.5);transform-origin:30% 40%"');
    expect(page("photos", { secondaryCropZoom: 9 }, two)).toContain("transform:scale(2.5)");
    expect(render("tmpl_mokultur_kutipan_gambar", { title: "x", cropZoom: 1 }, { primary: "/a.jpg" })).not.toContain("transform:scale");
  });

  it("takes the page's look and text styles, but not Ukuran gambar", () => {
    const html = page("textPhotos", { heading: "x" }, two, { style: { ...style("tmpl_mokultur_kutipan_gambar"), mediaRadius: 20, mediaBorder: 0, mediaSize: 140, headline: { fontSize: 60 }, elementOffsets: { media: { x: 0, y: 27 } } } });
    expect(html).toContain(".pic{border-radius:1.8519cqw}");
    expect(html).toContain(".clean-kutipan .pic{border:0cqw solid #141414}");
    expect(html).toContain(".ptext{font-size:calc(var(--k, 1) * 5.5556cqw)!important}");
    expect(html).toContain(".pgrid{translate:0cqw 2.5cqw!important}");
    expect(html).not.toContain(".pic{height:calc(");
    expect(cleanTextDefaults("kutipan", "#F1FF32", "textPhotos").headline.fontSize).toBe(52);
  });

  it("shares the area by one split for every arrangement", () => {
    expect(photoSplitOf(undefined)).toBe(50);
    expect(photoSplitOf(5)).toBe(20);
    expect(photoArrangeOf(undefined, 2)).toBe("rows");
    expect(photoArrangeOf(undefined, 3)).toBe("grid");
    expect(cleanPhotoGrid(2, "rows", 60).cells).toEqual([{ w: 1, h: 0.6 }, { w: 1, h: 0.4 }]);
    expect(cleanPhotoGrid(2, "grid", 60)).toMatchObject({ axis: "x", columns: "60fr 40fr" });
    expect(cleanPhotoGrid(3, "grid", 50).cells[0]).toEqual({ w: 1, h: 0.5 });
    expect(cleanPhotoGrid(1, "rows", 50).axis).toBeNull();
  });
});

describe("Kutipan + Gambar: Tanda kutip and Produk", () => {
  const kutipan = style("tmpl_mokultur_kutipan_gambar");
  const draw = (slideType: string, content: Record<string, any>, images: Record<string, string>, extra: Record<string, any> = {}) =>
    renderImageSlideHtml({ design: "clean", slideType, content, images, style: kutipan, logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any, ...extra } as any);

  it("draws the curly marks unless the page turns them off", () => {
    expect(draw("cover", { title: "Kalau **dekat**" }, { primary: "/a.jpg" })).toContain('<span class="mark">“</span>');
    const off = draw("cover", { title: "Kalau **dekat**" }, { primary: "/a.jpg" }, { style: { ...kutipan, quoteMarks: false } });
    expect(off).toContain('<p class="quote headline">Kalau <strong>dekat</strong></p>');
    expect(off).not.toContain('class="mark');
    expect(draw("textImage", { heading: "Isi" }, { primary: "/a.jpg" }, { style: { ...kutipan, quoteMarks: false } })).not.toContain('class="mark');
    expect(validateEditorialStyleOverrides({ quoteMarks: false } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ quoteMarks: "tidak" } as any)).toBe("Tanda kutip harus aktif atau mati.");
  });

  it("Produk: the photo, the category, the name, a short description and the price line", () => {
    expect(templateRegistry.get("tmpl_mokultur_kutipan_gambar")?.slideTypes?.product?.name).toBe("Produk");
    expect(slideEditorialCopy("product", { heading: "Figure", body: "Skala 1/7" })).toEqual({ headline: "Figure", summary: "Skala 1/7" });
    const html = draw("product", { heading: "Figure **Ichigo**", body: "Skala 1/7.\nTinggi 28 cm.", productInfo: "Rp 2.450.000", badge: "Merch", source: "Foto: GSC" }, { primary: "/p.jpg" });
    expect(html).toContain('class="clean clean-kutipan clean-product"');
    expect(html).toContain('src="/p.jpg"');
    expect(html).toContain('<span class="tag category">Merch</span>');
    expect(html).toContain('<h2 class="pname headline">Figure <strong>Ichigo</strong></h2>');
    expect(html).toContain('<p class="pdesc summary">Skala 1/7.\nTinggi 28 cm.</p>');
    expect(html).toContain('<span class="pinfo">Rp 2.450.000</span>');
    expect(html).toContain('<p class="credit-line source">Foto: GSC</p>');
    // No price, no pill; an empty photo is a slot in the editor.
    expect(draw("product", { heading: "x" }, { primary: "/p.jpg" })).not.toContain('class="pinfo');
    expect(draw("product", { heading: "x" }, {}, { imageSlots: true, slideId: "sld_1_1_ab" })).toContain('data-slot="slides.sld_1_1_ab.image"');
    // Its texts take Tipografi; Ukuran gambar does not apply.
    const styled = draw("product", { heading: "x", body: "y" }, { primary: "/p.jpg" }, { style: { ...kutipan, mediaSize: 140, headline: { fontSize: 70 }, summary: { color: "#123456" } } });
    expect(styled).toContain(".pname{font-size:calc(var(--k, 1) * 6.4815cqw)!important}");
    expect(styled).toContain(".pdesc{color:#123456!important}");
    expect(styled).not.toContain(".pic{height:calc(");
    expect(cleanTextDefaults("kutipan", "#F1FF32", "product").headline.fontSize).toBe(56);
  });
});

describe("Kutipan + Gambar event pages", () => {
  const kutipan = style("tmpl_mokultur_kutipan_gambar");
  const draw = (slideType: string, content: Record<string, any>, images: Record<string, string> = {}, extra: Record<string, any> = {}) =>
    renderImageSlideHtml({ design: "clean", slideType, content, images, style: kutipan, logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any, ...extra } as any);

  it("are page types of the clean templates; three need their photo", () => {
    const types = templateRegistry.get("tmpl_mokultur_kutipan_gambar")?.slideTypes || {};
    expect(["eventCover", "eventMoment", "eventStats", "eventSpotlight", "eventRundown"].map((type) => types[type]?.name)).toEqual(["Sampul event", "Momen", "Angka event", "Sorotan", "Rundown"]);
    expect(["eventCover", "eventMoment", "eventSpotlight"].every((type) => cleanPageNeedsPhoto(type))).toBe(true);
    expect(cleanPageNeedsPhoto("eventStats") || cleanPageNeedsPhoto("eventRundown") || cleanPageNeedsPhoto("cover")).toBe(false);
  });

  it("Sampul event: the live chip on the photo, the name, date and venue", () => {
    const html = draw("eventCover", { badge: "Liputan", heading: "Kultur Fest **2026**", eventDate: "1–3 Nov", eventPlace: "JIExpo" }, { primary: "/e.jpg" });
    expect(html).toContain('<span class="tag category echip"><i aria-hidden="true"></i>Liputan</span>');
    expect(html).toContain('<h2 class="ename headline">Kultur Fest <strong>2026</strong></h2>');
    expect(html).toContain('<span class="elabel">Tanggal</span><span class="evalue summary">1–3 Nov</span>');
    expect(html).toContain('<span class="elabel">Lokasi</span><span class="evalue summary">JIExpo</span>');
    expect(draw("eventCover", { heading: "x" }, { primary: "/e.jpg" })).not.toContain('class="einfo"');
  });

  it("Momen: the label chip low on the photo and the story under it", () => {
    const html = draw("eventMoment", { momentLabel: "Hari 1 · 19.40", heading: "Satu hall **nyanyi**" }, { primary: "/m.jpg" });
    expect(html).toContain('<span class="tag category echip echip--low">Hari 1 · 19.40</span>');
    expect(html).toContain('<p class="etext headline">Satu hall <strong>nyanyi</strong></p>');
  });

  it("Angka event: up to four numbers with their labels and the note", () => {
    const html = draw("eventStats", { heading: "Dalam angka", stats: [{ value: "12.400", label: "pengunjung" }, { value: "86", label: "booth" }, { value: "", label: "" }, { value: "6 jam", label: "antre" }, { value: "1", label: "lebih" }, { value: "2", label: "lagi" }], body: "Sementara" });
    expect(html).toContain('class="estats estats--4"');
    expect(html).toContain('<strong class="enum"><span>12.400</span></strong><span class="estat-label">pengunjung</span>');
    expect(html).not.toContain(">lagi<");
    expect(html).toContain('<p class="pdesc summary">Sementara</p>');
    expect(draw("eventStats", { heading: "x", stats: "bukan daftar" })).not.toContain('class="estats');
  });

  it("Sorotan: the portrait photo beside the label, name, description and account", () => {
    const html = draw("eventSpotlight", { badge: "Cosplayer", heading: "Rani", body: "Cosplay Bourbon", handle: "@rani" }, { primary: "/c.jpg" });
    expect(html).toContain('<div class="espot"><div class="pgrid pgrid--spot">');
    expect(html).toContain('<span class="tag category">Cosplayer</span>');
    expect(html).toContain('<span class="pinfo">@rani</span>');
  });

  it("Rundown: one row per line, the time marked when the line starts with one", () => {
    expect(parseRundownLine("13.00–15.00 Lomba cosplay")).toEqual({ time: "13.00–15.00", activity: "Lomba cosplay" });
    expect(parseRundownLine("After party")).toEqual({ time: "", activity: "After party" });
    const html = draw("eventRundown", { heading: "Rundown", body: "10.00 Pintu dibuka\n\nAfter party" });
    expect(html).toContain('<li><span class="etime"><b>10.00</b></span><span class="eact summary">Pintu dibuka</span></li>');
    expect(html).toContain('<li><span class="etime"></span><span class="eact summary">After party</span></li>');
  });

  it("Rekap foto: a label and title over a mosaic of up to four photos", () => {
    const four = draw("eventRecap", { badge: "Rekap", heading: "Malam **terakhir**" }, { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg", quaternary: "/d.jpg" });
    expect(four).toContain('class="clean clean-kutipan clean-photos clean-eventRecap"');
    expect(four).toContain('<span class="tag category">Rekap</span>');
    expect(four).toContain('<p class="ptext headline">Malam <strong>terakhir</strong></p>');
    expect(four).toContain("grid-template-columns:1fr 1fr 1fr;grid-template-rows:50fr 50fr");
    expect(four).toContain("pic--wide");
    const three = draw("eventRecap", {}, { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg" });
    expect(three).toContain("grid-template-columns:50fr 50fr;grid-template-rows:1fr 1fr");
    expect(three).toContain("pic--tall");
    // Two photos sit side by side; a chosen arrangement wins.
    expect(draw("eventRecap", {}, { primary: "/a.jpg", secondary: "/b.jpg" })).toContain("grid-template-columns:50fr 50fr;grid-template-rows:1fr");
    expect(draw("eventRecap", { photoArrange: "rows" }, { primary: "/a.jpg", secondary: "/b.jpg", tertiary: "/c.jpg" })).toContain("grid-template-columns:1fr;grid-template-rows:50fr 25fr 25fr");
    expect(photoArrangeOf("mosaic", 2)).toBe("grid");
    expect(photoArrangeOf(undefined, 4, "eventRecap")).toBe("mosaic");
    expect(cleanPhotoGrid(3, "mosaic", 60)).toMatchObject({ axis: "x", tall: true, cells: [{ w: 0.6, h: 1 }, { w: 0.4, h: 0.5 }, { w: 0.4, h: 0.5 }] });
    expect(cleanPageNeedsPhoto("eventRecap")).toBe(true);
    expect(templateRegistry.get("tmpl_mokultur_kutipan_gambar")?.slideTypes?.eventRecap?.name).toBe("Rekap foto");
  });

  it("takes Tipografi on its own texts and leaves other pages' HTML alone", () => {
    const html = draw("eventCover", { heading: "x", eventDate: "1 Nov" }, { primary: "/e.jpg" }, { style: { ...kutipan, headline: { fontSize: 70 }, summary: { color: "#123456" } } });
    expect(html).toContain(".ename,.etext{font-size:calc(var(--k, 1) * 6.4815cqw)!important}");
    expect(html).toContain(".evalue,.pdesc,.eact{color:#123456!important}");
    expect(render("tmpl_mokultur_kutipan_gambar", { title: "x" }, { primary: "/a.jpg" })).not.toContain(".ename");
  });
});
