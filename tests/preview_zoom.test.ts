import { describe, expect, test } from "bun:test";
import { PREVIEW_ZOOM_STEPS, panAfterZoom, stepPreviewZoom, zoomLabel } from "../apps/web/src/lib/preview-zoom";

describe("zooming the editor's canvas", () => {
  test("the steps start at the whole design and go up", () => {
    expect(PREVIEW_ZOOM_STEPS[0]).toBe(1);
    expect([...PREVIEW_ZOOM_STEPS]).toEqual([...PREVIEW_ZOOM_STEPS].sort((a, b) => a - b));
  });

  test("plus and minus move one step and stop at the ends", () => {
    expect(stepPreviewZoom(1, 1)).toBe(1.5);
    expect(stepPreviewZoom(1.5, 1)).toBe(2);
    expect(stepPreviewZoom(3, 1)).toBe(3);
    expect(stepPreviewZoom(2, -1)).toBe(1.5);
    expect(stepPreviewZoom(1, -1)).toBe(1);
  });

  test("a zoom between two steps moves to the next step in that direction", () => {
    expect(stepPreviewZoom(1.7, 1)).toBe(2);
    expect(stepPreviewZoom(1.7, -1)).toBe(1.5);
  });

  test("the whole design reads as Pas, anything larger as a percentage", () => {
    expect(zoomLabel(1)).toBe("Pas");
    expect(zoomLabel(1.5)).toBe("150%");
    expect(zoomLabel(3)).toBe("300%");
  });

  test("zooming keeps the middle of what was in view in the middle", () => {
    // A 360 × 640 view of a canvas shown at 1×, zoomed to 2×: the middle (180, 320) is now at (360, 640).
    expect(panAfterZoom({ left: 0, top: 0, width: 360, height: 640 }, 1, 2)).toEqual({ left: 180, top: 320 });
    // From 2× looking at the bottom right corner back to 1×: nothing to pan.
    expect(panAfterZoom({ left: 360, top: 640, width: 360, height: 640 }, 2, 1)).toEqual({ left: 0, top: 0 });
    // From 2× to 3× the centre stays: (360 + 180) × 1.5 − 180.
    expect(panAfterZoom({ left: 360, top: 0, width: 360, height: 640 }, 2, 3)).toEqual({ left: 630, top: 160 });
  });
});
