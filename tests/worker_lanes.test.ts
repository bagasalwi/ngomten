import { expect, test } from "bun:test";
import { MEDIA_LANE_TYPES, RENDER_LANE_TYPES, SOCIAL_LANE_TYPES, workerLanes } from "../apps/worker/src/lanes";

test("transcription, video renders and publishing get their own lanes; main takes the rest and owns the bootstrap", () => {
  expect(MEDIA_LANE_TYPES).toContain("media.transcribe");
  expect(RENDER_LANE_TYPES).toEqual(["video.render"]);
  const lanes = workerLanes(true);
  expect(lanes.map((lane) => lane.name)).toEqual(["main", "media", "render", "social"]);
  const [main, media, render, social] = lanes;
  expect(main).toMatchObject({ name: "main", bootstrap: true });
  expect(main.exclude).toEqual(expect.arrayContaining([...MEDIA_LANE_TYPES, ...RENDER_LANE_TYPES, ...SOCIAL_LANE_TYPES]));
  expect(media).toMatchObject({ include: MEDIA_LANE_TYPES });
  expect(render).toMatchObject({ include: RENDER_LANE_TYPES });
  expect(social).toMatchObject({ include: SOCIAL_LANE_TYPES });
  for (const lane of [media, render, social]) expect(lane.bootstrap).toBeUndefined();
  // Imports, carousel renders, Bedah and lyrics stay in the main lane: a video render never holds them up.
  for (const type of ["content.process", "carousel.render", "content.bedah", "lyrics.resolve", "source-monitor.poll"]) {
    expect(main.exclude).not.toContain(type);
    for (const lane of [media, render, social]) expect(lane.include).not.toContain(type);
  }
});

test("WORKER_MEDIA_LANE=0 / WORKER_RENDER_LANE=0 fold those lanes back into main", () => {
  expect(workerLanes(false, false)).toEqual([{ name: "main", exclude: SOCIAL_LANE_TYPES, bootstrap: true }, { name: "social", include: SOCIAL_LANE_TYPES }]);
  expect(workerLanes(false).map((lane) => lane.name)).toEqual(["main", "render", "social"]);
});
