import { describe, expect, test } from "bun:test";
import path from "node:path";
import os from "node:os";
import { appDataDir, exeName, isWindows, killTree, spawnTool, toolPath } from "../packages/shared/src/platform";
import { assFilter } from "../packages/template-engine/src/timed-text";
import { ytDlpJsRuntime } from "../packages/media-processing/src/index";

describe("platform layer (docs/windows-desktop.md)", () => {
  test("data dir: env override, else the per-OS default", () => {
    expect(appDataDir({ MOKUSOCIAL_DATA_DIR: "/x/y" })).toBe("/x/y");
    if (!isWindows) expect(appDataDir({})).toBe(path.join(os.homedir(), ".local", "share", "mokusocial"));
  });

  test("tools: env override first, else the bare name when nothing is bundled", () => {
    expect(toolPath("ffmpeg", { FFMPEG_PATH: "/opt/ff/ffmpeg" })).toBe("/opt/ff/ffmpeg");
    expect(toolPath("ffprobe", { MOKUSOCIAL_DATA_DIR: "/nonexistent" })).toBe("ffprobe");
    expect(toolPath("yt-dlp", { YT_DLP_PATH: "C:\\tools\\yt-dlp.exe" })).toBe("C:\\tools\\yt-dlp.exe");
    expect(exeName("ffmpeg")).toBe(isWindows ? "ffmpeg.exe" : "ffmpeg");
  });

  test("spawnTool lowers priority and killTree stops a process group", async () => {
    const child = spawnTool("sleep", ["30"], { group: true, niceness: 10, stdio: "ignore" });
    // Relative, like `nice -n 10`: from this process's own priority, capped at 19.
    expect(os.getPriority(child.pid!)).toBe(Math.min(19, os.getPriority() + 10));
    const closed = new Promise((resolve) => child.on("close", resolve));
    killTree(child);
    await closed;
    expect(child.signalCode).toBe("SIGKILL");
  });

  test("ass filter: POSIX paths escaped as before, Windows paths get forward slashes", () => {
    expect(assFilter("/tmp/a:b/x.ass", "/fonts")).toBe("ass='/tmp/a\\:b/x.ass':fontsdir='/fonts'");
    expect(assFilter("C:\\Users\\Bagas\\AppData\\Local\\Temp\\r1\\subtitles.ass", "C:\\Mokusocial\\fonts"))
      .toBe("ass='C\\:/Users/Bagas/AppData/Local/Temp/r1/subtitles.ass':fontsdir='C\\:/Mokusocial/fonts'");
  });

  test("yt-dlp JS runtime: env override, else the server's node", () => {
    expect(ytDlpJsRuntime({ YT_DLP_JS_RUNTIME: "deno" })).toBe("deno");
    if (!isWindows) expect(ytDlpJsRuntime({})).toMatch(/^(node:\/usr\/bin\/node|bun:|node$)/);
  });
});
