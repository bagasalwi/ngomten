import { describe, expect, test } from "bun:test";
import { defaultEditorMode, editorModeCookieString, parseEditorModeCookie, resolveEditorMode, EDITOR_MODE_COOKIE } from "../apps/web/src/lib/editor-mode";
import { easySourceFormat, easyTemplateChoices, pickEasyTemplate } from "../apps/web/src/lib/easy-create";
import { easyProgress } from "../apps/web/src/lib/easy-progress";

describe("editor mode preference", () => {
  test("creators start easy, admins (and the App Admin) full", () => {
    expect(defaultEditorMode("creator")).toBe("easy");
    expect(defaultEditorMode("admin")).toBe("full");
    expect(defaultEditorMode(null)).toBe("full");
  });
  test("the cookie only counts for the user who set it", () => {
    const cookie = editorModeCookieString("usr_a", "full");
    expect(cookie.startsWith(`${EDITOR_MODE_COOKIE}=`)).toBe(true);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("SameSite=Lax");
    const value = cookie.split(";")[0].split("=")[1];
    expect(parseEditorModeCookie(value, "usr_a")).toBe("full");
    expect(parseEditorModeCookie(value, "usr_b")).toBeNull();
    expect(parseEditorModeCookie("usr_a:weird", "usr_a")).toBeNull();
    expect(parseEditorModeCookie(undefined, "usr_a")).toBeNull();
    expect(resolveEditorMode(value, "usr_a", "creator")).toBe("full");
    expect(resolveEditorMode(value, "usr_b", "creator")).toBe("easy");
    expect(resolveEditorMode(encodeURIComponent("usr_c:easy"), "usr_c", "admin")).toBe("easy");
  });
});

describe("easy creation", () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });
  test("the source decides the format", () => {
    expect(easySourceFormat("", [])).toEqual({});
    expect(easySourceFormat("https://www.tiktok.com/@a/video/1", []).format).toBe("video");
    expect(easySourceFormat("tiktok.com/@a", []).error).toContain("https://");
    expect(easySourceFormat("", [file("a.mp4", "video/mp4")]).format).toBe("video");
    expect(easySourceFormat("", [file("a.png", "image/png")]).format).toBe("single");
    expect(easySourceFormat("", [file("a.png", "image/png"), file("b.jpg", "image/jpeg")]).format).toBe("carousel");
    expect(easySourceFormat("", [file("a.mp4", "video/mp4"), file("b.png", "image/png")]).error).toContain("satu video");
    // Videos up to 95 MB are accepted; larger ones and images over 20 MB are not.
    expect(easySourceFormat("", [file("a.mp4", "video/mp4", 30 * 1024 * 1024)])).toEqual({ format: "video" });
    expect(easySourceFormat("", [file("a.mp4", "video/mp4", 96 * 1024 * 1024)]).error).toContain("95 MB");
    expect(easySourceFormat("", [file("a.jpg", "image/jpeg", 21 * 1024 * 1024)]).error).toContain("20 MB");
    expect(easySourceFormat("", Array.from({ length: 11 }, (_, i) => file(`${i}.png`, "image/png"))).error).toContain("10 file");
  });
  test("choices are the workspace's enabled templates for the format; most used, then default, is pre-selected", () => {
    const workspace = [
      { id: "tmpl_mokultur_highlight", name: "Highlight", isActive: true },
      { id: "tmpl_mokultur_white_reels", name: "Classic White", isActive: true },
      { id: "tmpl_mokultur_reels_card", name: "Reels Card", isActive: false },
      { id: "tmpl_mokultur_single_image", name: "Single", isActive: true },
    ];
    const video = easyTemplateChoices("video", workspace);
    expect(video.map((t) => t.id)).toEqual(["tmpl_mokultur_highlight", "tmpl_mokultur_white_reels"]);
    expect(easyTemplateChoices("single", workspace).map((t) => t.id)).toEqual(["tmpl_mokultur_single_image"]);
    expect(easyTemplateChoices(undefined, workspace)).toEqual([]);
    expect(pickEasyTemplate(video, "video")).toBe("tmpl_mokultur_white_reels");
    expect(pickEasyTemplate(video, "video", { tmpl_mokultur_highlight: 3, tmpl_mokultur_white_reels: 1 })).toBe("tmpl_mokultur_highlight");
    expect(pickEasyTemplate(video, "video", { tmpl_mokultur_reels_card: 9 })).toBe("tmpl_mokultur_white_reels");
    expect(pickEasyTemplate([], "video")).toBeUndefined();
  });
});

describe("easy progress", () => {
  test("steps and plain status text follow what the worker has done", () => {
    const queued = easyProgress({ sourceType: "tiktok", contentStatus: "draft" });
    expect(queued.message).toBe("Menunggu giliran di antrean…");
    expect(queued.steps.map((s) => s.state)).toEqual(["active", "waiting", "waiting"]);
    expect(easyProgress({ sourceType: "tiktok", contentStatus: "preparing" }).message).toBe("Mengunduh video dari TikTok…");
    const writing = easyProgress({ sourceType: "youtube", contentStatus: "ingested" }, [{ role: "source" }]);
    expect(writing.message).toBe("AI sedang menulis caption…");
    expect(writing.steps.map((s) => s.state)).toEqual(["done", "active", "waiting"]);
    const design = easyProgress({ sourceType: "upload", contentStatus: "preparing" }, [{ role: "source" }], [{}]);
    expect(design.steps.map((s) => s.state)).toEqual(["done", "done", "active"]);
    expect(design.steps[0].label).toBe("Menyimpan file");
  });
  test("failures say what happened in plain language", () => {
    const link = easyProgress({ sourceType: "tiktok", contentStatus: "ingest_failed" });
    expect(link).toMatchObject({ failed: true, title: "Video belum bisa diambil" });
    expect(link.message).toContain("video publik");
    expect(link.steps[0].state).toBe("failed");
    const processing = easyProgress({ sourceType: "upload", contentStatus: "processing_failed" }, [{ role: "source" }]);
    expect(processing).toMatchObject({ failed: true, title: "Video belum bisa diproses" });
    expect(processing.steps.map((s) => s.state)).toEqual(["done", "failed", "waiting"]);
  });
});
