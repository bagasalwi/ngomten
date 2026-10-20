import { expect, test } from "bun:test";
import { summarizePublications } from "../apps/web/src/lib/server/content-publications";

test("publication summary per content: live, scheduled, failed", () => {
  const at = (s: string) => new Date(s);
  const map = summarizePublications([
    { contentId: "a", platform: "instagram", status: "published", scheduledAt: null, publishedAt: at("2026-10-01T10:00:00Z") },
    { contentId: "a", platform: "facebook", status: "published", scheduledAt: null, publishedAt: at("2026-10-02T10:00:00Z") },
    { contentId: "a", platform: "instagram", status: "published", scheduledAt: null, publishedAt: at("2026-09-01T10:00:00Z") },
    { contentId: "b", platform: "instagram", status: "pending", scheduledAt: at("2026-10-05T10:00:00Z"), publishedAt: null },
    { contentId: "b", platform: "tiktok", status: "scheduled", scheduledAt: at("2026-10-04T10:00:00Z"), publishedAt: null },
    { contentId: "c", platform: "instagram", status: "failed", scheduledAt: null, publishedAt: null },
  ]);
  expect(map.get("a")).toMatchObject({ published: 3, lastPublishedAt: "2026-10-02T10:00:00.000Z", platforms: ["instagram", "facebook"] });
  expect(map.get("b")).toMatchObject({ published: 0, scheduled: 2, nextScheduledAt: "2026-10-04T10:00:00.000Z" });
  expect(map.get("c")).toMatchObject({ failed: 1, published: 0 });
  expect(map.has("d")).toBe(false);
});
