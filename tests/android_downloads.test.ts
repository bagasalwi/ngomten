import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { listAndroidDownloads, parseAndroidName } from "../apps/web/src/lib/server/android-downloads";

/** The Aplikasi Android page: APKs from the server's downloads folder, nothing else. */
describe("android downloads", () => {
  it("knows the APK names and refuses anything else", () => {
    expect(parseAndroidName("ngomten-android-0.2.0-debug.apk")).toEqual({ file: "ngomten-android-0.2.0-debug.apk", version: "0.2.0", debug: true });
    expect(parseAndroidName("ngomten-android-1.0.0.apk")).toMatchObject({ version: "1.0.0", debug: false });
    expect(parseAndroidName("ngomten-render-node-1.1.0-linux-x64")).toBeNull();
    expect(parseAndroidName("../.env")).toBeNull();
    expect(parseAndroidName("ngomten-android-1.0.0.apk/../../.env")).toBeNull();
    expect(parseAndroidName("ngomten-android-1.0.apk")).toBeNull();
  });

  it("lists the newest version first, a release before its debug build", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "android-dl-"));
    for (const name of ["ngomten-android-0.2.0-debug.apk", "ngomten-android-0.10.0-debug.apk", "ngomten-android-0.10.0.apk", "notes.txt", "ngomten-render-node-1.1.0-linux-x64"]) {
      writeFileSync(path.join(dir, name), "x");
    }
    const list = await listAndroidDownloads(dir);
    expect(list.map((item) => item.file)).toEqual(["ngomten-android-0.10.0.apk", "ngomten-android-0.10.0-debug.apk", "ngomten-android-0.2.0-debug.apk"]);
    expect(list[0]).toMatchObject({ size: 1, debug: false });
    expect(await listAndroidDownloads(path.join(dir, "missing"))).toEqual([]);
  });
});
