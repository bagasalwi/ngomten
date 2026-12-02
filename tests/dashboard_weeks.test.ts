import { describe, expect, test } from "bun:test";
// Pure helpers only: no connection is opened by importing the module's functions used here.
import { weekStart, weeklyBuckets } from "../apps/web/src/lib/server/dashboard";
import { formatBytes, fromContentAsset, fromLibraryAsset, isRenderFile, roleLabel } from "../apps/web/src/lib/asset-files";

describe("dashboard: render per minggu", () => {
  // Wednesday 2 Dec 2026, 10:00 WIB.
  const now = new Date("2026-12-02T03:00:00Z");

  test("a week starts on Monday, WIB", () => {
    expect(weekStart(now).toISOString()).toBe("2026-11-29T17:00:00.000Z"); // Monday 30 Nov 00:00 WIB
    // Sunday 23:30 WIB still belongs to the week before.
    expect(weekStart(new Date("2026-11-29T16:30:00Z")).toISOString()).toBe("2026-11-22T17:00:00.000Z");
    // Monday 00:10 WIB is already the new week (still Sunday in UTC).
    expect(weekStart(new Date("2026-11-29T17:10:00Z")).toISOString()).toBe("2026-11-29T17:00:00.000Z");
  });

  test("eight buckets, oldest first, this week last; older renders are left out", () => {
    const day = 86_400_000;
    const finished = [0, 1, 8, 8, 15, 56, 70].map((daysAgo) => new Date(now.getTime() - daysAgo * day));
    const weeks = weeklyBuckets(finished, now);
    expect(weeks).toHaveLength(8);
    expect(weeks.map((week) => week.count)).toEqual([0, 0, 0, 0, 0, 1, 2, 2]);
    expect(weeks.at(-1)!.start.toISOString()).toBe("2026-11-29T17:00:00.000Z");
    expect(weeks[0].start.toISOString()).toBe("2026-10-11T17:00:00.000Z");
  });
});

describe("aset: one shape for content files and Pustaka files", () => {
  test("a content file keeps its role and content; a missing file has no thumbnail", () => {
    const stored = fromContentAsset({ id: "a1", contentId: "c1", contentTitle: "Judul", role: "render", type: "video", storageKey: "content/c1/x.mp4", originalFilename: "x.mp4", sizeBytes: 2048, isStored: true, createdAt: "2026-12-01" });
    expect(stored.key).toBe("c:a1");
    expect(stored.thumbnailUrl).toBe("/api/assets/a1/thumbnail");
    expect(isRenderFile(stored)).toBe(true);
    const missing = fromContentAsset({ id: "a2", contentId: "c1", role: "source", type: "image", storageKey: "k", isStored: false, createdAt: "2026-12-01" });
    expect(missing.thumbnailUrl).toBeNull();
    expect(missing.name).toBe("a2");
    expect(isRenderFile(missing)).toBe(false);
  });

  test("a Pustaka file has no content and its own key space", () => {
    const file = fromLibraryAsset({ id: "a1", name: "logo.png", type: "image", folder: "Logo partner", sizeBytes: 10, url: "/api/storage/library/ws/x.png", thumbnailUrl: "/api/library/a1/thumbnail", createdAt: "2026-12-01" });
    expect(file.key).toBe("l:a1");
    expect(file.contentId).toBeNull();
    expect(roleLabel(file.role)).toBe("Pustaka");
  });

  test("sizes read like a file manager's", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(900)).toBe("900 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(7.6 * 1024 * 1024)).toBe("7.6 MB");
    expect(formatBytes(120 * 1024 * 1024)).toBe("120 MB");
  });
});
