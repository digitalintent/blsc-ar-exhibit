import { describe, expect, it } from "vitest";
import { createMessage, type Corners } from "@blsc/contract";
import {
  base64ToBytes,
  cornersToRect,
  DEFAULT_FRAME,
  ExplainView,
  imageToRect,
  pictureRect,
} from "../src/explain.ts";
import { CAPTIONS, captionFor, FALLBACK_CAPTION } from "../src/explainCaptions.ts";

function picture(detector = "background", frame: [number, number] = [320, 180]) {
  return createMessage("explain_frame", {
    t: 0,
    detector,
    frame,
    format: "jpeg",
    image: "AAAA",
  });
}

function detections(points: [number, number][], detector = "background") {
  return createMessage("detections", {
    t: 0,
    detector,
    frame: [640, 480],
    detections: points.map(([x, y]) => ({ kind: "person", x, y, confidence: null })),
  });
}

describe("ExplainView", () => {
  it("is off until switched on, and ignores pictures while off", () => {
    const view = new ExplainView();
    expect(view.state(0)).toBe("off");
    view.takePicture(picture(), 0);
    expect(view.picture).toBeNull();
  });

  it("waits for a picture, then shows it", () => {
    const view = new ExplainView();
    view.setEnabled(true);
    expect(view.state(0)).toBe("waiting");
    view.takePicture(picture(), 1);
    expect(view.state(1.2)).toBe("showing");
    expect(view.picture).toMatchObject({ detector: "background", size: [320, 180] });
  });

  it("counts a new version for every picture", () => {
    const view = new ExplainView();
    view.setEnabled(true);
    view.takePicture(picture(), 0);
    const first = view.picture!.version;
    view.takePicture(picture(), 0.2);
    expect(view.picture!.version).toBeGreaterThan(first);
  });

  it("says the picture has stopped when pictures stop arriving", () => {
    const view = new ExplainView();
    view.setEnabled(true);
    view.takePicture(picture(), 10);
    expect(view.state(11.9)).toBe("showing");
    expect(view.state(12.1)).toBe("stale");
    view.takePicture(picture(), 12.2);
    expect(view.state(12.3)).toBe("showing");
  });

  it("waits longer before calling a picture stale when the explain rate is low", () => {
    const view = new ExplainView();
    view.setExplainRate(0.5); // one picture every 2 s
    expect(view.staleAfter()).toBe(6);
    view.setExplainRate(-1); // nonsense is ignored
    expect(view.staleAfter()).toBe(6);
  });

  it("forgets the picture when switched off, and doesn't bring it back when switched on", () => {
    const view = new ExplainView();
    view.setEnabled(true);
    view.takePicture(picture(), 0);
    view.setEnabled(false);
    expect(view.picture).toBeNull();
    expect(view.state(0)).toBe("off");
    view.setEnabled(true);
    expect(view.state(0)).toBe("waiting");
  });

  it("copes with fast toggling", () => {
    const view = new ExplainView();
    for (let i = 0; i < 50; i += 1) {
      view.setEnabled(i % 2 === 0);
      view.takePicture(picture(), i);
    }
    expect(view.enabled).toBe(false);
    expect(view.picture).toBeNull();
  });

  it("takes the picture's shape, 16:9 or 4:3, falling back to the detections' frame", () => {
    const view = new ExplainView();
    view.setEnabled(true);
    expect(view.frameSize()).toEqual(DEFAULT_FRAME);
    view.takeDetections(detections([]), 0);
    expect(view.frameSize()).toEqual([640, 480]);
    view.takePicture(picture("background", [320, 240]), 0);
    expect(view.frameSize()).toEqual([320, 240]);
    view.takePicture(picture("background", [320, 180]), 0);
    expect(view.frameSize()).toEqual([320, 180]);
  });

  it("gives recent people as fractions of the image, and nobody once vision stops", () => {
    const view = new ExplainView();
    view.takeDetections(detections([[0.25, 0.5]]), 5);
    expect(view.people(5.5)).toEqual([{ x: 0.25, y: 0.5 }]);
    expect(view.people(7)).toEqual([]);
  });

  it("captions the detector in the picture, else the one in detections", () => {
    const view = new ExplainView();
    expect(view.caption()).toBe(FALLBACK_CAPTION);
    view.takeDetections(detections([], "mouse"), 0);
    expect(view.caption()).toBe(CAPTIONS.mouse);
    view.setEnabled(true);
    view.takePicture(picture("dark_blobs"), 0);
    expect(view.caption()).toBe(CAPTIONS.dark_blobs);
  });
});

describe("captionFor", () => {
  it("has a caption for each detector we know", () => {
    for (const name of ["background", "dark_blobs", "simulated", "mouse"]) {
      expect(captionFor(name)).toBe(CAPTIONS[name]);
      expect(captionFor(name)).not.toBe(FALLBACK_CAPTION);
    }
  });

  it("falls back for an unknown or missing detector", () => {
    expect(captionFor("yolo")).toBe(FALLBACK_CAPTION);
    expect(captionFor(null)).toBe(FALLBACK_CAPTION);
    expect(captionFor("toString")).toBe(FALLBACK_CAPTION);
  });
});

describe("pictureRect", () => {
  const screen = { width: 1920, height: 1080 };

  it("puts a 16:9 picture in the bottom right corner, keeping its shape", () => {
    const rect = pictureRect(screen, [320, 180]);
    expect(rect.width).toBeCloseTo(576); // 30% of the width
    expect(rect.width / rect.height).toBeCloseTo(16 / 9);
    expect(rect.x + rect.width).toBeLessThan(screen.width);
    expect(rect.y + rect.height).toBeLessThan(screen.height);
    expect(rect.x).toBeGreaterThan(screen.width / 2);
  });

  it("keeps a 4:3 picture's shape and no taller than 40% of the screen", () => {
    const rect = pictureRect(screen, [320, 240]);
    expect(rect.width / rect.height).toBeCloseTo(4 / 3);
    expect(rect.height).toBeLessThanOrEqual(screen.height * 0.4 + 1e-9);
  });

  it("is empty, not broken, for nonsense sizes", () => {
    expect(pictureRect({ width: 0, height: 0 }, [320, 180])).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });
});

describe("mapping into the picture", () => {
  const rect = { x: 100, y: 50, width: 320, height: 240 };

  it("puts image fractions at the same place in the picture on screen", () => {
    expect(imageToRect({ x: 0, y: 0 }, rect)).toEqual({ x: 100, y: 50 });
    expect(imageToRect({ x: 1, y: 1 }, rect)).toEqual({ x: 420, y: 290 });
    expect(imageToRect({ x: 0.5, y: 0.25 }, rect)).toEqual({ x: 260, y: 110 });
  });

  it("maps the tape corners the same way", () => {
    const corners: Corners = [
      [0.1, 0.1],
      [0.9, 0.1],
      [0.9, 0.9],
      [0.1, 0.9],
    ];
    const points = cornersToRect(corners, rect);
    expect(points[0]).toEqual({ x: 132, y: 74 });
    expect(points[2]).toEqual({ x: 388, y: 266 });
  });
});

describe("base64ToBytes", () => {
  it("decodes base64 to bytes", () => {
    expect([...base64ToBytes("/9j/")]).toEqual([0xff, 0xd8, 0xff]); // a JPEG's first bytes
  });
});
