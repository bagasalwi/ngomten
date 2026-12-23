import { expect, test } from "bun:test";
import { groupJobs, type JobRow } from "../apps/web/src/lib/job-groups";

/** Antrean proses shows a content once, however many processes it took. */
const at = (minute: number) => `2026-12-23T08:${String(minute).padStart(2, "0")}:00Z`;
const job = (id: string, minute: number, change: Partial<JobRow> = {}): JobRow => ({ id, type: "video.render", status: "completed", attempt: 1, maxAttempt: 3, error: null, createdAt: at(minute), completedAt: null, title: "Trailer tayang", workspace: "Uji", contentId: "c1", target: "o1", ...change });
/** The page gets them newest first. */
const newestFirst = (jobs: JobRow[]) => [...jobs].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
const seen = (jobs: JobRow[]) => groupJobs(newestFirst(jobs)).map((group) => [group.title, group.state.label, group.steps.map((step) => step.id)]);

test("everything done for one content is one row, its steps in the order they ran", () => {
  const jobs = [
    job("proses", 0, { type: "content.process", target: "" }), job("caption", 1, { type: "caption.generate", target: "" }), job("render", 2),
    job("lain", 3, { contentId: "c2", title: "Wawancara", target: "o2" }),
    job("ig", 4, { type: "publication.instagram", target: "p1" }), job("fb", 5, { type: "publication.facebook", target: "p2" }),
  ];
  // The content something happened to last stands first.
  expect(seen(jobs)).toEqual([["Trailer tayang", "Selesai", ["proses", "caption", "render", "ig", "fb"]], ["Wawancara", "Selesai", ["lain"]]]);
  expect(groupJobs(newestFirst(jobs))[0]).toMatchObject({ workspace: "Uji", latest: { id: "fb" }, failed: [] });
});

test("a failure counts until the same work has gone through", () => {
  const failed = job("gagal", 1, { status: "failed", error: "Memori habis" });
  expect(seen([failed])[0][1]).toBe("Gagal");
  expect(groupJobs([failed])[0].failed.map((step) => step.id)).toEqual(["gagal"]);
  // Rendered again and done: nothing to look at any more.
  expect(seen([failed, job("ulang", 2)])[0][1]).toBe("Selesai");
  // Another design's render does not make up for it, nor does an earlier one.
  expect(seen([failed, job("desain lain", 2, { target: "o9" })])[0][1]).toBe("Gagal");
  expect(seen([job("dulu", 0), failed])[0][1]).toBe("Gagal");
  // Under way again: it says so.
  expect(seen([failed, job("ulang", 2, { status: "running" })])[0][1]).toBe("Berjalan");
});

test("under way and waiting are said before done, a failure before both", () => {
  expect(seen([job("a", 0), job("b", 1, { type: "caption.generate", status: "pending" })])[0][1]).toBe("Menunggu");
  expect(seen([job("a", 0, { status: "locked" }), job("b", 1, { type: "caption.generate", status: "pending" })])[0][1]).toBe("Berjalan");
  expect(seen([job("a", 0, { status: "failed" }), job("b", 1, { type: "caption.generate", status: "running" })])[0][1]).toBe("Gagal");
});

test("work without a content is one row per kind; a deleted content still says what it was", () => {
  const poll = (id: string, minute: number, change: Partial<JobRow> = {}) => job(id, minute, { type: "source-monitor.poll", title: null, workspace: null, contentId: null, target: "", ...change });
  expect(seen([poll("a", 0, { status: "failed" }), job("render", 1), poll("b", 2)])).toEqual([["Cek sumber otomatis", "Selesai", ["a", "b"]], ["Trailer tayang", "Selesai", ["render"]]]);
  expect(seen([job("a", 0, { title: null })])[0][0]).toBe("Konten yang sudah dihapus");
});
