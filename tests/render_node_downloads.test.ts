import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { connectCommand, isDownloadName, listRenderNodeDownloads, parseDownloadName } from "../apps/web/src/lib/server/render-node-downloads";

/** The node program offered on the Mesin render page: files from the server's downloads folder, nothing else. */
describe("render node downloads", () => {
  it("knows the build names and refuses anything else", () => {
    expect(parseDownloadName("mokusocial-render-node-1.0.0-windows-x64.exe")).toMatchObject({ version: "1.0.0", os: "windows", arch: "x64", label: "Windows (x64)" });
    expect(parseDownloadName("mokusocial-render-node-1.0.0-macos-arm64")).toMatchObject({ os: "macos", label: "macOS (Apple Silicon)" });
    expect(parseDownloadName("mokusocial-render-node-1.2.3-linux-x64")).toMatchObject({ version: "1.2.3", label: "Linux (x64)" });
    // Windows needs .exe, the others must not have it; no paths, no other files.
    expect(parseDownloadName("mokusocial-render-node-1.0.0-windows-x64")).toBeNull();
    expect(parseDownloadName("mokusocial-render-node-1.0.0-linux-x64.exe")).toBeNull();
    expect(parseDownloadName("../.env")).toBeNull();
    expect(parseDownloadName("mokusocial-render-node-1.0.0-linux-x64/../../.env")).toBeNull();
    expect(isDownloadName("SHA256SUMS.txt")).toBe(true);
    expect(isDownloadName("sha256sums.txt")).toBe(false);
  });

  it("lists the folder newest version first, Windows → macOS → Linux, with sizes", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mk-downloads-"));
    for (const name of ["mokusocial-render-node-1.0.0-linux-x64", "mokusocial-render-node-1.0.0-windows-x64.exe", "mokusocial-render-node-1.1.0-macos-arm64", "SHA256SUMS.txt", "notes.md"]) writeFileSync(path.join(dir, name), name);
    const list = await listRenderNodeDownloads(dir);
    expect(list.map((item) => item.file)).toEqual(["mokusocial-render-node-1.1.0-macos-arm64", "mokusocial-render-node-1.0.0-windows-x64.exe", "mokusocial-render-node-1.0.0-linux-x64"]);
    expect(list[1].size).toBe("mokusocial-render-node-1.0.0-windows-x64.exe".length);
    expect(await listRenderNodeDownloads(path.join(dir, "missing"))).toEqual([]);
  });

  it("writes the connect command for the shell of each system", () => {
    expect(connectCommand("mokusocial-render-node-1.0.0-windows-x64.exe", "https://s.test", "mrn_x")).toBe(".\\mokusocial-render-node-1.0.0-windows-x64.exe --connect https://s.test mrn_x");
    expect(connectCommand("mokusocial-render-node-1.0.0-linux-x64", "https://s.test", "mrn_x")).toBe("./mokusocial-render-node-1.0.0-linux-x64 --connect https://s.test mrn_x");
  });
});
