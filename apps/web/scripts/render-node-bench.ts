/**
 * Uji encode on a render node (docs/windows-desktop.md, stage 2): the same source clip encoded with
 * x264 and with the node's GPU encoder at several settings, timed, sized and compared (SSIM against
 * x264 medium). The results choose DEFAULT_TUNING in packages/shared/src/video-encoder.ts.
 *
 *   bun --env-file=../../.env scripts/render-node-bench.ts --node "PC Bagas" [--source file.mp4] [--seconds 30] [--encoder amf]
 *
 * Without a source it takes the video of the most recent node encode. The named node (1.1.0+) must
 * be online: it claims the task within 20 s. The script waits for the results and prints them.
 */
import { db, schema } from "@mokusocial/database";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { BENCH_ID, createBenchTask, sha256File } from "@mokusocial/video-renderer/src/render-nodes";
import { translateEncodeArgs } from "@mokusocial/shared/src/video-encoder";

/** The heavy part of a reel (blurred backdrop + scaled foreground), like reels-card / overlay reels. */
export function reelGraph(): string {
  return "[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30[base];[base]split[fg0][bg0];"
    + "[bg0]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=3:2,scale=1080:1920:flags=bilinear[bg];"
    + "[fg0]scale=1620:2880:force_original_aspect_ratio=decrease:flags=lanczos[fg];"
    + "[bg][fg]overlay=x=(W-w)/2:y=(H-h)/2-50:shortest=1[out]";
}

/** The same graph with the foreground scaled on the GPU (Vulkan), for stage 6. */
export function reelGraphVulkan(fgWidth: number, fgHeight: number): string {
  return "[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30[base];[base]split[fg0][bg0];"
    + "[bg0]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=3:2,scale=1080:1920:flags=bilinear[bg];"
    + `[fg0]format=yuv420p,hwupload,scale_vulkan=w=${fgWidth}:h=${fgHeight},hwdownload,format=yuv420p[fg];`
    + "[bg][fg]overlay=x=(W-w)/2:y=(H-h)/2-50:shortest=1[out]";
}

/** The foreground size for a source: fitted inside 1620×2880, even numbers. */
export function fitForeground(width: number, height: number): [number, number] {
  const scale = Math.min(1620 / width, 2880 / height);
  const even = (value: number) => Math.max(2, Math.floor(value * scale / 2) * 2);
  return [even(width), even(height)];
}

export interface BenchVariant { name: string; args: string[]; compareTo?: string }

/** x264 at medium (reference) and veryfast, then the GPU encoder at several settings. */
export function benchVariants(seconds: number, source: { width: number; height: number }, encoder: "amf" | "nvenc" | "qsv" = "amf"): BenchVariant[] {
  const x264 = (name: string, preset: string, graph = reelGraph(), pre: string[] = []) => [
    "-y", ...pre, "-i", "in/media.mp4", "-filter_complex", graph, "-map", "[out]", "-map", "0:a?", "-t", String(seconds),
    "-c:v", "libx264", "-preset", preset, "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart", `work/${name}.mp4`,
  ];
  const gpu = (name: string, preset: string, qpOffset: number, hwaccel = "", graph = reelGraph(), pre: string[] = []) =>
    translateEncodeArgs(x264(name, preset, graph, pre), encoder, { qpOffset, hwaccel });
  const [fw, fh] = fitForeground(source.width, source.height);
  const vulkan = ["-init_hw_device", "vulkan=vk:0", "-filter_hw_device", "vk"];
  return [
    { name: "x264-medium", args: x264("x264-medium", "medium") },
    { name: "x264-veryfast", args: x264("x264-veryfast", "veryfast"), compareTo: "x264-medium" },
    { name: `${encoder}-balanced-qp22`, args: gpu(`${encoder}-balanced-qp22`, "veryfast", 2), compareTo: "x264-medium" },
    { name: `${encoder}-quality-qp22`, args: gpu(`${encoder}-quality-qp22`, "medium", 2), compareTo: "x264-medium" },
    { name: `${encoder}-quality-qp20`, args: gpu(`${encoder}-quality-qp20`, "medium", 0), compareTo: "x264-medium" },
    { name: `${encoder}-quality-qp24`, args: gpu(`${encoder}-quality-qp24`, "medium", 4), compareTo: "x264-medium" },
    { name: `${encoder}-qp22-d3d11va`, args: gpu(`${encoder}-qp22-d3d11va`, "medium", 2, "d3d11va"), compareTo: "x264-medium" },
    { name: `${encoder}-qp22-vulkan-scale`, args: gpu(`${encoder}-qp22-vulkan-scale`, "medium", 2, "", reelGraphVulkan(fw, fh), vulkan), compareTo: "x264-medium" },
  ];
}

function probe(file: string): { width: number; height: number; duration: number } {
  const result = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  const data = JSON.parse(result.stdout || "{}");
  return { width: Number(data.streams?.[0]?.width) || 1080, height: Number(data.streams?.[0]?.height) || 1920, duration: Number(data.format?.duration) || 0 };
}

const arg = (name: string) => { const at = process.argv.indexOf(`--${name}`); return at > 0 ? process.argv[at + 1] : undefined; };

async function main() {
  const nodeName = arg("node");
  if (!nodeName) throw new Error('Sebutkan mesinnya: --node "PC Bagas".');
  const [node] = await db.select().from(schema.renderNodes).where(and(eq(schema.renderNodes.name, nodeName), isNull(schema.renderNodes.revokedAt))).orderBy(desc(schema.renderNodes.createdAt)).limit(1);
  if (!node) throw new Error(`Mesin "${nodeName}" tidak ada.`);
  let source = arg("source");
  if (!source) {
    const tasks = await db.select().from(schema.encodeTasks).where(and(eq(schema.encodeTasks.status, "done"), ne(schema.encodeTasks.renderId, BENCH_ID))).orderBy(desc(schema.encodeTasks.createdAt)).limit(20);
    source = tasks.map((task) => (task.serverPaths as Record<string, string>)["in/media.mp4"]).find((file) => file && fs.existsSync(file)) || "";
  }
  if (!source || !fs.existsSync(source)) throw new Error("Tidak ada video sumber: beri path video sebagai argumen.");
  const info = probe(source);
  const seconds = Math.max(5, Math.min(Number(arg("seconds")) || 30, Math.floor(info.duration) || 30));
  const encoder = (arg("encoder") || "amf") as "amf" | "nvenc" | "qsv";
  const variants = benchVariants(seconds, info, encoder);
  const id = await createBenchTask({ files: [{ name: "in/media.mp4", sha256: await sha256File(source), size: fs.statSync(source).size }], duration: seconds, variants, forNode: node.id }, { "in/media.mp4": path.resolve(source) });
  console.log(`[bench] ${id}: ${variants.length} varian, ${seconds} dtk dari ${path.basename(source)} (${info.width}×${info.height}). Menunggu "${node.name}"…`);
  const deadline = Date.now() + 40 * 60_000;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const [task] = await db.select().from(schema.encodeTasks).where(eq(schema.encodeTasks.id, id)).limit(1);
    if (!task) throw new Error("Tugas uji hilang.");
    if (task.status === "queued" && Date.now() - task.createdAt.getTime() > 25_000) {
      await db.update(schema.encodeTasks).set({ status: "cancelled", error: "Tidak ada mesin 1.1.0 yang mengambil.", completedAt: new Date() }).where(eq(schema.encodeTasks.id, id));
      throw new Error("Tidak ada mesin render (1.1.0+) yang mengambil tugas uji dalam 25 detik.");
    }
    if (task.status === "failed" || task.status === "cancelled") throw new Error(`Uji gagal: ${task.error}`);
    if (task.status === "done") {
      const spec = task.spec as any;
      console.log(`[bench] mesin: ${JSON.stringify(spec.node)}`);
      console.table((spec.results || []).map((r: any) => ({ varian: r.name, ok: r.ok, detik: r.seconds, "x realtime": r.ok ? Math.round(seconds / r.seconds * 10) / 10 : "", MB: Math.round(r.bytes / 1e5) / 10, ssim: r.ssim ?? "", error: (r.error || "").slice(-140) })));
      return;
    }
    if (Date.now() > deadline) throw new Error("Uji terlalu lama.");
  }
}

if (import.meta.main) {
  main().then(() => process.exit(0), (error) => { console.error(`[bench] ${error instanceof Error ? error.message : error}`); process.exit(1); });
}
