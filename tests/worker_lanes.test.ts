import { expect, test } from "bun:test";
import { MEDIA_LANE_TYPES, workerLanes } from "../apps/worker/src/lanes";

test("transcription gets its own lane; the main lane takes everything else and owns the bootstrap", () => {
  expect(MEDIA_LANE_TYPES).toContain("media.transcribe");
  const [main, media] = workerLanes(true);
  expect(main).toMatchObject({ name: "main", exclude: MEDIA_LANE_TYPES, bootstrap: true });
  expect(media).toMatchObject({ name: "media", include: MEDIA_LANE_TYPES });
  expect(media.bootstrap).toBeUndefined();
  // Renders, lyrics and imports stay in the main lane.
  for (const type of ["video.render", "lyrics.resolve", "content.process", "source-monitor.poll"]) {
    expect(main.exclude).not.toContain(type);
    expect(media.include).not.toContain(type);
  }
});

test("WORKER_MEDIA_LANE=0 keeps the old single lane", () => {
  expect(workerLanes(false)).toEqual([{ name: "main", bootstrap: true }]);
});
