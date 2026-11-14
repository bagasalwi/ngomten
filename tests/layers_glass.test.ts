import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  layersReelEffects, layersReelFilter, makeLayer, normalizeLayerDoc, reelBoxFilter, layersReelVideoBox, renderLayersHtml, type LayerDoc,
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
    expect(layersReelEffects(lembar)).toEqual({ backdrop: null, glass: { blur: 46 } });
    expect(layersReelEffects(widget)).toEqual({ backdrop: { blur: 60, dim: .3 }, glass: { blur: 40 } });
  });
  test("a design without effects keeps the graph it always had", () => {
    expect(layersReelFilter(plain)).toEqual({ ...reelBoxFilter(layersReelVideoBox(plain)), glassMask: false });
  });
  test("glass: the composite is blurred, cut to the mask and laid back before the top layer", () => {
    const { graph, mask, glassMask } = layersReelFilter(lembar);
    expect([mask, glassMask]).toEqual([false, true]);
    expect(graph).toContain("gblur=sigma=11.5");
    expect(graph).toContain("[3:v]format=gray[gm]");
    expect(graph).toMatch(/\[gb\]\[gm\]alphamerge\[gl\];\[m1\]\[gl\]overlay=0:0:format=auto\[mid2\];\[mid2\]\[2:v\]overlay=0:0:format=auto,format=yuv420p\[out\]$/);
  });
  test("backdrop + rounded video + glass: the mask inputs keep their order", () => {
    const { graph, mask, glassMask } = layersReelFilter(widget);
    expect([mask, glassMask]).toEqual([true, true]);
    expect(graph).toContain("[0:v]split=2[src][bsrc]");
    expect(graph).toContain("[3:v]format=gray,scale=968:540[m]");
    expect(graph).toContain("[4:v]format=gray[gm]");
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

describe("Kaca presets", () => {
  test("every preset is a valid design in both frames, and stays inside the area the apps leave free", async () => {
    const { GLASS_PRESETS, GLASS_FORMATS, layerDocSize } = await import("../packages/template-engine/src");
    for (const preset of GLASS_PRESETS) for (const { format } of GLASS_FORMATS) {
      const made = preset.make(format);
      const parsed = normalizeLayerDoc(made);
      if ("error" in parsed) throw new Error(`${preset.id} ${format}: ${parsed.error}`);
      expect(parsed.doc).toEqual(made);
      const { height } = layerDocSize(made);
      const [top, bottom] = format === "9:16" ? [210, 1480] : [64, 1286];
      for (const layer of made.layers) {
        if (layer.type === "backdrop" || (layer.w === 1080 && layer.h === height)) continue;
        expect(layer.x).toBeGreaterThanOrEqual(0);
        expect(layer.x + layer.w).toBeLessThanOrEqual(1080);
        expect(layer.y).toBeGreaterThanOrEqual(top);
        expect(layer.y + layer.h).toBeLessThanOrEqual(bottom);
      }
      // A reel has its video box; a post shows the photo there.
      expect(made.layers.filter((l) => l.type === "video").length).toBe(format === "9:16" ? 1 : 0);
      expect(made.layers.some((l) => l.type === "glass")).toBe(true);
    }
  });
});
