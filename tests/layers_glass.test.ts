import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  layersReelEffects, layersReelFilter, makeLayer, normalizeLayerDoc, renderLayersHtml, type LayerDoc,
} from "../packages/template-engine/src";

const reel = (layers: ReturnType<typeof makeLayer>[]): LayerDoc => ({ version: 1, format: "9:16", background: "#000000", layers });
const html = (doc: LayerDoc, part: "all" | "under" | "over" | "glass" = "all", primary?: string) =>
  renderLayersHtml({ doc, part, content: { title: "Judul", badge: "Film" }, images: { primary } });
const plain = reel([makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"), makeLayer("text", { bind: "title", x: 80, y: 1200, w: 920, h: 200 }, "t")]);
const lembar = reel([
  makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
  makeLayer("glass", { x: 56, y: 1060, w: 968, h: 420, radius: 64, blur: 46, tint: .2 }, "g"),
  makeLayer("text", { bind: "title", x: 112, y: 1180, w: 856, h: 220, color: "#FFFFFF" }, "t"),
]);
const widget = reel([
  makeLayer("backdrop", { blur: 60, dim: .3 }, "b"),
  makeLayer("rect", { x: 0, y: 0, w: 1080, h: 300, fill: "#00000033" }, "r"),
  makeLayer("video", { x: 56, y: 340, w: 968, h: 540, radius: 64 }, "v"),
  makeLayer("glass", { x: 56, y: 910, w: 968, h: 380, radius: 64, blur: 40, tint: .2 }, "g"),
]);

describe("glass and backdrop layers: the document", () => {
  test("a glass layer keeps its blur and tint, clamped", () => {
    const parsed = normalizeLayerDoc({ version: 1, format: "4:5", background: "#000000", layers: [{ type: "glass", id: "g", x: 10, y: 10, w: 500, h: 300, blur: 999, tint: 5 }, { type: "backdrop", id: "b", blur: 60, dim: .4 }] });
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.doc.layers.map((l) => [l.type, l.blur, l.tint, l.dim])).toEqual([["glass", 200, 1, 0], ["backdrop", 60, 0, .4]]);
  });
  test("a new glass layer has the look of the examples", () => {
    expect(makeLayer("glass")).toMatchObject({ name: "Kaca", blur: 46, tint: .2, radius: 64, fill: "#FFFFFF" });
    expect(makeLayer("backdrop")).toMatchObject({ name: "Latar buram", blur: 60, x: 0, y: 0 });
  });
});

describe("glass and backdrop layers: stills", () => {
  test("glass blurs what is behind it, in canvas units", () => {
    const out = html({ ...lembar, format: "4:5" });
    expect(out).toContain(`data-layer="g"`);
    expect(out).toMatch(/backdrop-filter:blur\(4\.2593cqw\) saturate\(190%\)/);
  });
  test("a backdrop shows the main picture blurred and darkened", () => {
    const out = html({ ...widget, format: "4:5" }, "all", "https://example.test/a.jpg");
    expect(out).toMatch(/data-layer="b"[^>]*>.*?<img src="https:\/\/example\.test\/a\.jpg"[^>]*filter:blur\(5\.5556cqw\) brightness\(0\.7\) saturate\(160%\)/s);
  });
  test("a design without glass is drawn exactly as before", () => {
    expect(html(plain)).not.toContain("backdrop-filter");
  });
});

describe("glass and backdrop layers: Reels", () => {
  test("the top capture carries the glass's tint and rim, not a blur (ffmpeg blurs the video)", () => {
    const over = html(lembar, "over");
    expect(over).toContain(`data-layer="g"`);
    expect(over).not.toContain("backdrop-filter");
  });
  test("the glass mask is white where glass sits above the video and black elsewhere", () => {
    const mask = html(lembar, "glass");
    expect(mask).toContain("background:#000");
    expect(mask).toMatch(/left:5\.1852cqw;top:98\.1481cqw;width:89\.6296cqw;height:38\.8889cqw;border-radius:5\.9259cqw;background:#fff/);
    expect(mask).not.toContain("Judul");
  });
  test("with a backdrop the bottom capture is see-through and leaves the backdrop to ffmpeg", () => {
    const under = html(widget, "under");
    expect(under).toMatch(/<main[^>]*style="background:transparent"/);
    expect(under).not.toContain(`data-layer="b"`);
    expect(under).toContain(`data-layer="r"`);
  });
  test("layersReelEffects reads what ffmpeg has to make", () => {
    expect(layersReelEffects(plain)).toEqual({ backdrop: null, glass: null });
    // The pane (56,1060 968×420) with twice the blur around it, inside the canvas, on even numbers.
    expect(layersReelEffects(lembar)).toEqual({ backdrop: null, glass: { blur: 46, box: { x: 0, y: 968, w: 1080, h: 604 } } });
    expect(layersReelEffects(widget)).toEqual({ backdrop: { blur: 60, dim: .3 }, glass: { blur: 40, box: { x: 0, y: 830, w: 1080, h: 540 } } });
  });
  test("a turned pane is blurred over the whole canvas", () => {
    const turned = reel([makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"), makeLayer("glass", { x: 200, y: 600, w: 600, h: 300, rot: 12 }, "g")]);
    expect(layersReelEffects(turned).glass?.box).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
  });
  test("a design without effects has no blur in its graph and asks for no glass mask", () => {
    const { graph, mask, glassMask } = layersReelFilter(plain);
    expect([mask, glassMask]).toEqual([false, false]);
    expect(graph).not.toContain("gblur");
    expect(graph).toBe("[0:v]crop=w='min(iw,ih*1080/1920)':h='min(ih,iw*1920/1080)':x='(iw-ow)*0.5000':y='(ih-oh)*0.5000',scale=1080:1920,setsar=1[vid];[1:v]format=yuv420p[under];[under][vid]overlay=0:0:format=yuv420[mid];[mid][2:v]overlay=0:0:format=yuv420,format=yuv420p[out]");
  });
  test("glass: the composite is blurred, cut to the mask and laid back before the top layer", () => {
    const { graph, mask, glassMask } = layersReelFilter(lembar);
    expect([mask, glassMask]).toEqual([false, true]);
    expect(graph).toContain("gblur=sigma=11.5");
    // Only the pane's area is cut out, blurred and laid back where it came from.
    expect(graph).toContain("[m2]crop=1080:604:0:968,scale=270:152,gblur=sigma=11.5");
    expect(graph).toContain("[3:v]crop=1080:604:0:968,format=gray[gm]");
    expect(graph).toMatch(/\[gb\]\[gm\]alphamerge\[gl\];\[m1\]\[gl\]overlay=0:968:format=yuv420\[mid2\];\[mid2\]\[2:v\]overlay=0:0:format=yuv420,format=yuv420p\[out\]$/);
  });
  test("backdrop + rounded video + glass: the mask inputs keep their order", () => {
    const { graph, mask, glassMask } = layersReelFilter(widget);
    expect([mask, glassMask]).toEqual([true, true]);
    expect(graph).toContain("[0:v]split=2[src][bsrc]");
    expect(graph).toContain("[3:v]format=gray,scale=968:540[m]");
    expect(graph).toContain("[4:v]crop=1080:540:0:830,format=gray[gm]");
    expect(graph).toContain("lutyuv=y=val*0.7");
  });
  test("ffmpeg accepts the graph and writes a frame of the right size", async () => {
    const dir = await mkdtemp(join(tmpdir(), "glass-graph-"));
    const run = async (args: string[]) => { const p = Bun.spawn(["ffmpeg", "-y", "-v", "error", ...args], { stderr: "pipe" }); const err = await new Response(p.stderr).text(); if (await p.exited) throw new Error(err); };
    const png = (name: string, color: string, size: string) => run(["-f", "lavfi", "-i", `color=c=${color}:s=${size}`, "-frames:v", "1", join(dir, name)]);
    await png("under.png", "black@0", "1080x1920"); await png("over.png", "black@0", "1080x1920"); await png("box.png", "white", "968x540"); await png("glass.png", "white", "1080x1920");
    const { graph } = layersReelFilter(widget);
    await run(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=1", "-i", join(dir, "under.png"), "-i", join(dir, "over.png"), "-i", join(dir, "box.png"), "-i", join(dir, "glass.png"),
      "-filter_complex", graph, "-map", "[out]", "-frames:v", "2", "-c:v", "libx264", "-preset", "ultrafast", join(dir, "out.mp4")]);
    const probe = Bun.spawn(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", join(dir, "out.mp4")], { stdout: "pipe" });
    expect((await new Response(probe.stdout).text()).trim()).toBe("1080,1920");
  }, 60_000);
});

describe("ready designs (Kaca and Kreatif)", () => {
  test("every preset is a valid design in both frames, with its texts inside the area the apps leave free", async () => {
    const { DESIGN_PRESETS, GLASS_PRESETS, GLASS_FORMATS } = await import("../packages/template-engine/src");
    expect(DESIGN_PRESETS.map((p) => p.id)).toEqual(["lembar", "kutipan", "widget", "pemutar", "daftar", "pulau", "banding", "tanggal", "komik", "kartu", "rekaman", "obrolan", "obrolan-putih", "kolase"]);
    for (const preset of DESIGN_PRESETS) for (const { format } of GLASS_FORMATS) {
      const made = preset.make(format);
      const parsed = normalizeLayerDoc(made);
      if ("error" in parsed) throw new Error(`${preset.id} ${format}: ${parsed.error}`);
      expect(parsed.doc).toEqual(made);
      const [top, bottom] = format === "9:16" ? [210, 1480] : [64, 1286];
      // What people read (texts, the category, logos) stays clear of the apps' own controls; decoration may bleed.
      for (const layer of made.layers.filter((l) => ["text", "badge", "logo", "footer"].includes(l.type))) {
        const where = `${preset.id} ${format} ${layer.name}`;
        expect([where, layer.x >= 0 && layer.x + layer.w <= 1080]).toEqual([where, true]);
        expect([where, layer.y >= top && layer.y + layer.h <= bottom]).toEqual([where, true]);
      }
      // A reel has its one video box; a post shows a photo there.
      expect(made.layers.filter((l) => l.type === "video").length).toBe(format === "9:16" ? 1 : 0);
      // No two extra texts of one design share a field by accident.
      const extras = made.layers.filter((l) => l.type === "text" && /^extra/.test(l.bind)).map((l) => l.bind);
      expect(new Set(extras).size).toBe(extras.length);
      if (GLASS_PRESETS.includes(preset)) expect(made.layers.some((l) => l.type === "glass")).toBe(true);
    }
  });
});

describe("builder texts and pictures of one's own (Teks tambahan, Gambar ketiga)", () => {
  const doc = (): LayerDoc => ({ version: 1, format: "4:5", background: "#000000", layers: [
    makeLayer("text", { bind: "extra1", name: "Baris 1", text: "Contoh baris", x: 0, y: 0, w: 500, h: 60 }, "e1"),
    makeLayer("text", { bind: "extra2", name: "Baris 2", text: "", x: 0, y: 80, w: 500, h: 60 }, "e2"),
    makeLayer("text", { bind: "extra1", name: "Baris 1 lagi", text: "x", x: 0, y: 160, w: 500, h: 60 }, "e1b"),
    makeLayer("text", { bind: "title", x: 0, y: 240, w: 500, h: 60 }, "t"),
    makeLayer("image", { media: "tertiaryImage", x: 0, y: 320, w: 200, h: 200 }, "i3"),
  ] });
  test("an extra text shows what the content says, else the design's own sample text", async () => {
    const { layerText } = await import("../packages/template-engine/src");
    const layer = doc().layers[0];
    expect(layerText(layer, {})).toBe("Contoh baris");
    expect(layerText(layer, { extra1: "  " })).toBe("Contoh baris");
    expect(layerText(layer, { extra1: "Cover pertama" })).toBe("Cover pertama");
  });
  test("the editors list each extra text once, named after its layer, in the design's order", async () => {
    const { layerDocExtraFields } = await import("../packages/template-engine/src");
    expect(layerDocExtraFields(doc())).toEqual([{ bind: "extra1", label: "Baris 1", sample: "Contoh baris" }, { bind: "extra2", label: "Baris 2", sample: "" }]);
  });
  test("extra texts and the third picture survive the document check and open the right panel", async () => {
    const { layerPreviewTask } = await import("../packages/template-engine/src");
    const parsed = normalizeLayerDoc(doc());
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.doc.layers.map((l) => l.bind || l.media)).toEqual(["extra1", "extra2", "extra1", "title", "tertiaryImage"]);
    expect(layerPreviewTask(parsed.doc.layers[0])).toBe("teks");
  });
  test("the third picture is drawn from images.tertiary with its own focus point", () => {
    const out = renderLayersHtml({ doc: doc(), content: { tertiaryCropX: 20, tertiaryCropY: 80 }, images: { tertiary: "https://example.test/3.jpg" } });
    expect(out).toMatch(/data-layer="i3"[^>]*><img src="https:\/\/example\.test\/3\.jpg"[^>]*object-position:20% 80%/);
  });
});

describe("creative layers: shapes, patterns, hard shadows, marker and display fonts", () => {
  const page = (layers: ReturnType<typeof makeLayer>[]): LayerDoc => ({ version: 1, format: "4:5", background: "#FFF6DC", layers });
  const draw = (layers: ReturnType<typeof makeLayer>[], content: Record<string, string> = {}) => renderLayersHtml({ doc: page(layers), content, images: {} });
  test("shape, pattern, hard shadow and marker survive the document check; unknown choices fall back", () => {
    const parsed = normalizeLayerDoc(page([
      makeLayer("rect", { shape: "burst", pattern: "halftone", hard: 14 }, "a"),
      { ...makeLayer("rect", {}, "b"), shape: "blob", pattern: "glitter", hard: 999 } as any,
      makeLayer("text", { mark: "#FFE02E", pattern: "chroma", font: "bangers" }, "c"),
    ]));
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.doc.layers.map((l) => [l.shape, l.pattern, l.hard, l.mark, l.font])).toEqual([["burst", "halftone", 14, "transparent", "inter"], ["", "", 60, "transparent", "inter"], ["", "chroma", 0, "#FFE02E", "bangers"]]);
  });
  test("a hard shadow is a solid offset in the outline colour, beside the outline", () => {
    const out = draw([makeLayer("rect", { fill: "#FFFFFF", stroke: "#111111", strokeW: 10, hard: 14, radius: 0 }, "a")]);
    expect(out).toMatch(/data-layer="a"[^>]*box-shadow:inset 0 0 0 0\.9259cqw #111111,1\.2963cqw 1\.2963cqw 0 #111111/);
  });
  test("a burst and a torn strip are cut shapes whose shadow follows the cut", () => {
    const out = draw([makeLayer("rect", { shape: "burst", fill: "#E8312B", hard: 10 }, "a"), makeLayer("rect", { shape: "torn", fill: "#FFFDF6" }, "b")]);
    expect(out).toMatch(/data-layer="a"[^>]*filter:drop-shadow\(0\.9259cqw 0\.9259cqw 0 #000000\)[^>]*><div style="[^"]*clip-path:polygon\(50% 0/);
    expect(out).toMatch(/data-layer="b"[^>]*><div style="[^"]*clip-path:polygon\(0 4%/);
  });
  test("a speech bubble has its tail, and chat bubbles one small corner", () => {
    const out = draw([makeLayer("rect", { shape: "bubble", fill: "#FFFFFF", stroke: "#111111", strokeW: 10, radius: 70 }, "a"), makeLayer("rect", { shape: "chat-in", radius: 46 }, "b"), makeLayer("rect", { shape: "chat-out", radius: 46 }, "c")]);
    expect(out).toMatch(/data-layer="a"[^>]*>.*?border-bottom:[\d.]+cqw solid #111111.*?border-bottom:[\d.]+cqw solid #FFFFFF/s);
    expect(out).toMatch(/data-layer="b"[^>]*border-radius:4\.2593cqw 4\.2593cqw 4\.2593cqw 1\.1111cqw/);
    expect(out).toMatch(/data-layer="c"[^>]*border-radius:4\.2593cqw 4\.2593cqw 1\.1111cqw 4\.2593cqw/);
  });
  test("patterns are drawn over the fill; the foil is its own gradient", () => {
    const out = draw([makeLayer("rect", { pattern: "halftone", fill: "#FFE02E" }, "a"), makeLayer("rect", { pattern: "scanlines", fill: "transparent" }, "b"), makeLayer("rect", { pattern: "foil" }, "c")]);
    expect(out).toMatch(/data-layer="a"[^>]*background:radial-gradient\(circle,rgba\(17,17,17,\.2\)[^;]*,#FFE02E/);
    expect(out).toMatch(/data-layer="b"[^>]*background:repeating-linear-gradient\(0deg,rgba\(0,0,0,\.22\)/);
    expect(out).toMatch(/data-layer="c"[^>]*background:linear-gradient\(135deg,#FFE86A,#FF9BD2/);
  });
  test("the marker paints behind emphasised words, and chroma splits a text's edges", () => {
    const out = draw([makeLayer("text", { bind: "title", mark: "#FFE02E", pattern: "chroma", font: "vt323" }, "t")], { title: "Tahu **tidak** ini" });
    expect(out).toMatch(/<strong style="[^"]*background:linear-gradient\(transparent 14%,#FFE02E 14%,#FFE02E 90%,transparent 90%\)/);
    expect(out).toContain("text-shadow:.3704cqw 0 0 rgba(255,40,80,.75),-.3704cqw 0 0 rgba(40,220,255,.75)");
  });
  test("a display font is embedded only in a document that uses it", () => {
    const comic = draw([makeLayer("text", { text: "Halo", font: "bangers" }, "t")]);
    expect(comic).toContain("font-family:'Bangers'");
    expect(comic).toContain("@font-face{font-family:'Bangers'");
    const plain = draw([makeLayer("text", { text: "Halo" }, "t")]);
    expect(plain).not.toContain("Bangers");
  });
});
