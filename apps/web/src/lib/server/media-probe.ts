import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { toolPath } from "@mokusocial/shared/src/platform";

const run = promisify(execFile);

/** Width, height, duration and frame rate of a local media file (system ffprobe; images too). */
export async function probeFile(path: string): Promise<{ width: number | null; height: number | null; duration: number | null; fps: number | null }> {
  try {
    const { stdout } = await run(toolPath("ffprobe"), ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path], { timeout: 30_000, maxBuffer: 2_000_000, windowsHide: true });
    const data = JSON.parse(stdout);
    const video = (data.streams || []).find((stream: any) => stream.codec_type === "video") || {};
    const rotate = Math.abs(Number(video.tags?.rotate || video.side_data_list?.find((s: any) => s.rotation !== undefined)?.rotation || 0)) % 180 === 90;
    const [num, den] = String(video.avg_frame_rate || video.r_frame_rate || "0/1").split("/").map(Number);
    const width = Number(video.width) || null, height = Number(video.height) || null;
    return {
      width: rotate ? height : width,
      height: rotate ? width : height,
      duration: Number(data.format?.duration) || Number(video.duration) || null,
      fps: den ? Math.round((num / den) * 100) / 100 || null : null,
    };
  } catch {
    return { width: null, height: null, duration: null, fps: null };
  }
}
