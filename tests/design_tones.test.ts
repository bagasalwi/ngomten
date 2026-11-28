import { describe, expect, test } from "bun:test";
import {
  DESIGN_PRESETS, GLASS_FORMATS, OBROLAN_TONES, applyDesignTone, applyTone, designTones, layerGroups, logoBacking, moveLayerGroup, normalizeLayerDoc,
  renderLayersHtml, type LayerDoc,
} from "../packages/template-engine/src";

const preset = (id: string) => DESIGN_PRESETS.find((p) => p.id === id)!;
const named = (doc: LayerDoc, name: string) => doc.layers.find((l) => l.name === name)!;
const boxes = (doc: LayerDoc) => doc.layers.map(({ id, x, y, w, h, rot }) => ({ id, x, y, w, h, rot }));

describe("Warna desain (colour sets of a ready design)", () => {
  test("Obrolan offers Gelap and Putih and starts dark; Obrolan Putih is the same design in white", () => {
    for (const { format } of GLASS_FORMATS) {
      const dark = preset("obrolan").make(format), white = preset("obrolan-putih").make(format);
      expect(designTones(dark)).toEqual({ tones: [{ id: "gelap", label: "Gelap" }, { id: "putih", label: "Putih" }], current: "gelap" });
      expect(designTones(white).current).toBe("putih");
      expect(white).toEqual(applyDesignTone(dark, "putih"));
      expect(boxes(white)).toEqual(boxes(dark));
    }
  });

  test("Putih: a plain white page without the blurred picture, light bubbles, dark texts, a marker for bold words", () => {
    const white = preset("obrolan-putih").make("9:16");
    expect(white.background).toBe("#FFFFFF");
    expect(named(white, "Latar buram").hidden).toBe(true);
    for (const bubble of ["Balon pembuka", "Balon judul", "Balon mengetik"]) expect(named(white, bubble).fill).toBe("#E9E9EB");
    for (const text of ["Pesan pembuka", "Judul konten", "Akun sosial"]) expect(named(white, text).color).toBe("#111111");
    expect(named(white, "Judul konten")).toMatchObject({ emph: "#111111", mark: "#FFE86A" });
    // The reply stays a blue bubble with white text in both.
    expect(named(white, "Balon balasan").fill).toBe("#0A84FF");
    expect(named(white, "Balasan").color).toBe("#FFFFFF");
    // No blur under the top bar (nothing behind it but white) and no shadow: a thin grey line ends it.
    expect(named(white, "Bilah atas")).toMatchObject({ blur: 0, tint: 1, shadow: 0 });
    expect(named(white, "Garis bawah")).toMatchObject({ type: "line", fill: "#D9D9DE", hidden: false, group: "Bilah atas" });
  });

  test("switching back to Gelap gives the dark design again, and both survive the document check", () => {
    for (const { format } of GLASS_FORMATS) {
      const dark = preset("obrolan").make(format);
      expect(applyDesignTone(applyDesignTone(dark, "putih"), "gelap")).toEqual(dark);
      const parsed = normalizeLayerDoc(applyDesignTone(dark, "putih"));
      if ("error" in parsed) throw new Error(parsed.error);
      expect(parsed.doc).toEqual(applyDesignTone(dark, "putih"));
    }
  });

  test("a content's moved copy keeps where its parts are when it switches", () => {
    const dark = preset("obrolan").make("9:16");
    const bar = layerGroups(dark).find((g) => g.label === "Bilah atas")!;
    const moved = moveLayerGroup(dark, "", bar.key, 0, 40);
    expect(boxes(applyDesignTone(moved, "putih"))).toEqual(boxes(moved));
  });

  test("designs without colour sets offer none and are left as they are", () => {
    const komik = preset("komik").make("9:16");
    expect(designTones(komik)).toEqual({ tones: [], current: null });
    expect(applyDesignTone(komik, "putih")).toBe(komik);
    expect(applyDesignTone(preset("obrolan").make("9:16"), "biru")).toEqual(preset("obrolan").make("9:16"));
  });

  test("a tone also recolours later pages of a carousel", () => {
    const dark = preset("obrolan").make("4:5");
    const withPage: LayerDoc = { ...dark, pages: [{ id: "p2", name: "Halaman 2", background: "#000000", layers: dark.layers }] };
    const white = applyTone(withPage, OBROLAN_TONES.tones[1]);
    expect(white.pages![0].background).toBe("#FFFFFF");
    expect(white.pages![0].layers.find((l) => l.name === "Balon judul")!.fill).toBe("#E9E9EB");
  });

  test("a white reel draws its under-the-video part on white, with nothing left for ffmpeg's wallpaper", () => {
    const white = preset("obrolan-putih").make("9:16");
    const under = renderLayersHtml({ doc: white, part: "under", content: { title: "Judul" }, images: {} });
    expect(under).toContain('style="background:#FFFFFF"');
  });
});

describe("Obrolan: room around the picture or video", () => {
  test("the video or photo keeps at least 24 px from the bubbles above and below it", () => {
    for (const { format } of GLASS_FORMATS) {
      const doc = preset("obrolan").make(format);
      const media = doc.layers.find((l) => l.type === "video" || l.type === "image")!;
      const title = named(doc, "Balon judul"), reply = named(doc, "Balon balasan");
      expect([format, media.y - (title.y + title.h) >= 24, reply.y - (media.y + media.h) >= 24]).toEqual([format, true, true]);
    }
  });
});

describe("Latar logo (the shape behind a logo)", () => {
  test("Obrolan's logo sits on the white avatar circle in both colour sets", () => {
    for (const id of ["obrolan", "obrolan-putih"]) {
      const doc = preset(id).make("9:16");
      const logo = doc.layers.find((l) => l.type === "logo")!;
      expect(logoBacking(doc, "", logo.id)).toMatchObject({ name: "Lingkar avatar", fill: "#FFFFFF" });
    }
  });

  test("a logo on a large card, on paper or on nothing has no background of its own", () => {
    for (const id of ["kartu", "kolase", "komik", "lembar"]) {
      const doc = preset(id).make("9:16");
      const logo = doc.layers.find((l) => l.type === "logo")!;
      expect([id, logoBacking(doc, "", logo.id)]).toEqual([id, null]);
    }
  });

  test("a hidden circle is still found, so the background can be switched on again", () => {
    const doc = preset("obrolan").make("9:16");
    const hidden = { ...doc, layers: doc.layers.map((l) => (l.name === "Lingkar avatar" ? { ...l, hidden: true } : l)) };
    const logo = doc.layers.find((l) => l.type === "logo")!;
    expect(logoBacking(hidden, "", logo.id)?.name).toBe("Lingkar avatar");
    expect(logoBacking(doc, "", "nope")).toBeNull();
  });
});
