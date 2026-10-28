import { expect, test } from "bun:test";
import { CAPTION_LANE_TYPES, MEDIA_LANE_TYPES, SOCIAL_LANE_TYPES, workerLanes } from "../apps/worker/src/lanes";

test("transcription gets its own lane; the main lane takes everything else and owns the bootstrap", () => {
  expect(MEDIA_LANE_TYPES).toContain("media.transcribe");
  const [main, media] = workerLanes(true);
  expect(main).toMatchObject({ name: "main", bootstrap: true });
  for (const type of MEDIA_LANE_TYPES) expect(main.exclude).toContain(type);
  expect(media).toMatchObject({ name: "media", include: MEDIA_LANE_TYPES });
  expect(media.bootstrap).toBeUndefined();
  // Renders, lyrics and imports stay in the main lane.
  for (const type of ["video.render", "lyrics.resolve", "content.process", "source-monitor.poll"]) {
    expect(main.exclude).not.toContain(type);
    expect(media.include).not.toContain(type);
  }
});

test("captions and publishing have lanes of their own, with or without the media lane", () => {
  expect(CAPTION_LANE_TYPES).toEqual(["caption.generate"]);
  for (const separate of [true, false]) {
    const lanes = workerLanes(separate);
    const main = lanes.find((lane) => lane.name === "main")!;
    expect(main.bootstrap).toBe(true);
    expect(lanes.find((lane) => lane.name === "caption")).toEqual({ name: "caption", include: CAPTION_LANE_TYPES });
    expect(lanes.find((lane) => lane.name === "social")).toEqual({ name: "social", include: SOCIAL_LANE_TYPES });
    for (const type of [...CAPTION_LANE_TYPES, ...SOCIAL_LANE_TYPES]) expect(main.exclude).toContain(type);
    // Every job type is claimed by exactly one lane.
    for (const type of ["caption.generate", "video.render", "publication.instagram", "content.process"]) {
      const claimed = lanes.filter((lane) => lane.include ? lane.include.includes(type) : !(lane.exclude ?? []).includes(type));
      expect(claimed).toHaveLength(1);
    }
  }
  expect(workerLanes(false).map((lane) => lane.name)).toEqual(["main", "social", "caption"]);
});
