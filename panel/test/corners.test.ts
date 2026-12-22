import { describe, expect, it } from "vitest";
import type { Corners, ExplainFrame } from "@blsc/contract";
import {
  cornerPreview,
  describeCorners,
  describeMarks,
  explainImageUrl,
  markFlags,
  type TapeMark,
} from "../src/corners.ts";

const corners: Corners = [
  [0.1, 0.2],
  [0.9, 0.2],
  [1, 1],
  [0, 0.75],
];

const frame = (image: string): ExplainFrame => ({
  v: 0,
  type: "explain_frame",
  t: 0,
  detector: "background",
  frame: [320, 240],
  format: "jpeg",
  image,
});

describe("cornerPreview", () => {
  it("scales corners to a 16:9 box by default", () => {
    const preview = cornerPreview(corners);
    expect(preview.width).toBe(320);
    expect(preview.height).toBe(180);
    expect(preview.points).toEqual([
      { name: "Top left", x: 32, y: 36 },
      { name: "Top right", x: 288, y: 36 },
      { name: "Bottom right", x: 320, y: 180 },
      { name: "Bottom left", x: 0, y: 135 },
    ]);
    expect(preview.polygon).toBe("32,36 288,36 320,180 0,135");
  });

  it("follows the explain frame's shape", () => {
    expect(cornerPreview(corners, [640, 480]).height).toBe(240);
  });
});

describe("describeCorners", () => {
  it("gives each corner as percentages", () => {
    expect(describeCorners(corners)).toEqual([
      "Top left: 10%, 20%",
      "Top right: 90%, 20%",
      "Bottom right: 100%, 100%",
      "Bottom left: 0%, 75%",
    ]);
  });
});

describe("tape marks, when corners are missing", () => {
  const marks: TapeMark[] = [
    { x: 0.1, y: 0.2, kind: "corner" },
    { x: 0.9, y: 0.9, kind: "small" },
    { x: 0.5, y: 0.5, kind: "unclear" },
    { x: 0.5, y: 0.1, kind: "corner" },
    { x: 0.38, y: 0.3, kind: "corner" },
  ];

  it("places a numbered flag on each patch, in the picture's shape", () => {
    expect(markFlags(marks.slice(0, 2), [640, 480])).toEqual([
      { label: "1", kind: "corner", x: 32, y: 48 },
      { label: "2", kind: "small", x: 288, y: 216 },
    ]);
  });

  it("says where each one is and what is wrong with it", () => {
    expect(describeMarks(marks)).toEqual([
      "1. Top left of the picture: corner found",
      "2. Bottom right of the picture: too small: use wider or longer tape",
      "3. Middle of the picture: not a clear L: make both arms longer (about 30 cm), or it may be covered or not tape",
      "4. Top of the picture: corner found",
      "5. Top left of the picture: corner found",
    ]);
  });
});

describe("explainImageUrl", () => {
  it("makes a JPEG data URL", () => {
    expect(explainImageUrl(frame("/9j/4AAQ+w=="))).toBe("data:image/jpeg;base64,/9j/4AAQ+w==");
  });

  it("refuses anything that isn't plain base64", () => {
    expect(explainImageUrl(frame('abc"><script>'))).toBeUndefined();
    expect(explainImageUrl(frame("abc def"))).toBeUndefined();
  });
});
