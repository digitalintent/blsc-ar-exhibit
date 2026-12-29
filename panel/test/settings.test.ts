import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, validateMessage } from "@blsc/contract";
import { updateSettings } from "../src/messages.ts";
import {
  cameraChoices,
  cameraValue,
  changedSettings,
  changeField,
  lockChoices,
  readForm,
  toForm,
  type SettingsForm,
} from "../src/settings.ts";

const form = (changes: Partial<SettingsForm> = {}): SettingsForm => ({
  ...toForm(DEFAULT_SETTINGS),
  ...changes,
});

describe("settings form", () => {
  it("round-trips the server's settings", () => {
    for (const settings of [
      DEFAULT_SETTINGS,
      { ...DEFAULT_SETTINGS, locked_mode: "dots" },
      { ...DEFAULT_SETTINGS, camera: { index: 1, name: 'Cam "HD"' } },
    ]) {
      expect(readForm(toForm(settings))).toEqual({ ok: true, settings });
    }
  });

  it("reports every invalid field with a clear message", () => {
    const result = readForm(
      form({
        live_image: "everything",
        floor_width: "0",
        floor_height: "101",
        floor_rotation: "45",
        tape_color: "blue",
        explain_rate: "abc",
        track_point: "head",
        threshold: "30.5",
        min_area: "0.6",
      }),
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        live_image: "Choose how the camera image may appear.",
        floor_width: "Enter a number above 0 and up to 100.",
        floor_height: "Enter a number above 0 and up to 100.",
        floor_rotation: "Choose how to turn the floor picture.",
        tape_color: "Use a colour like #0050ff.",
        explain_rate: "Enter a number.",
        track_point: "Choose which part of a person to track.",
        threshold: "Enter a whole number.",
        min_area: "Enter a number from 0 to 0.5.",
      },
    });
  });

  it("accepts values at the limits", () => {
    const result = readForm(form({ threshold: "255", min_area: "0", explain_rate: "15" }));
    expect(result.ok).toBe(true);
  });

  it("reads every floor rotation choice as a number", () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const result = readForm(form({ floor_rotation: String(rotation) }));
      expect(result).toMatchObject({ ok: true, settings: { floor_rotation: rotation } });
    }
  });
});

describe("track point", () => {
  it("reads both choices", () => {
    for (const point of ["middle", "feet"] as const) {
      const result = readForm(form({ track_point: point }));
      expect(result).toMatchObject({ ok: true, settings: { track_point: point } });
    }
  });
});

describe("changedSettings", () => {
  it("is empty when nothing changed", () => {
    expect(changedSettings(DEFAULT_SETTINGS, structuredClone(DEFAULT_SETTINGS))).toEqual({});
  });

  it("sends only changed top-level settings, each whole", () => {
    const edited = {
      ...DEFAULT_SETTINGS,
      live_image: "hidden" as const,
      background: { ...DEFAULT_SETTINGS.background, threshold: 40 },
    };
    const change = changedSettings(DEFAULT_SETTINGS, edited);
    expect(change).toEqual({
      live_image: "hidden",
      background: { threshold: 40, min_area: DEFAULT_SETTINGS.background.min_area },
    });
    expect(validateMessage(updateSettings(change)).ok).toBe(true);
  });

  it("ignores the case of the tape colour", () => {
    const edited = { ...DEFAULT_SETTINGS, tape_color: DEFAULT_SETTINGS.tape_color.toUpperCase() };
    expect(changedSettings(DEFAULT_SETTINGS, edited)).toEqual({});
  });
});

describe("changing one field", () => {
  it("sends only the setting that changed, whole", () => {
    expect(changeField(DEFAULT_SETTINGS, "floor_width", "2.2")).toEqual({
      ok: true,
      change: { floor: { width: 2.2, height: DEFAULT_SETTINGS.floor.height } },
    });
    expect(changeField(DEFAULT_SETTINGS, "floor_choices", "off")).toEqual({
      ok: true,
      change: { floor_choices: false },
    });
    expect(changeField(DEFAULT_SETTINGS, "track_point", "feet")).toEqual({
      ok: true,
      change: { track_point: "feet" },
    });
  });

  it("mutes without losing the volume", () => {
    const quiet = { ...DEFAULT_SETTINGS, volume: 40 };
    expect(changeField(quiet, "sound", "off")).toEqual({ ok: true, change: { sound: false } });
    expect(changeField(quiet, "volume", "65")).toEqual({ ok: true, change: { volume: 65 } });
  });

  it("sends nothing if the value is the same", () => {
    const same = toForm(DEFAULT_SETTINGS).threshold;
    expect(changeField(DEFAULT_SETTINGS, "threshold", ` ${same} `)).toEqual({
      ok: true,
      change: {},
    });
  });

  it("explains a value that isn't allowed", () => {
    expect(changeField(DEFAULT_SETTINGS, "threshold", "900")).toEqual({
      ok: false,
      error: "Enter a number from 1 to 255.",
    });
  });
});

describe("the mode lock", () => {
  const modes = [
    { id: "dots", name: "Dots" },
    { id: "chase", name: "Chase" },
  ];

  it("offers every game, but not the marker check, and letting visitors choose", () => {
    expect(lockChoices(modes, null).map((choice) => choice.value)).toEqual(["", "chase"]);
    expect(lockChoices(modes, "chase")).toHaveLength(2);
  });

  it("still shows a lock set to the marker check", () => {
    expect(lockChoices(modes, "dots")).toContainEqual({ value: "dots", label: "Only Dots" });
  });

  it("still shows a lock on a mode the game doesn't have", () => {
    expect(lockChoices(modes, "gone").at(-1)).toMatchObject({ value: "gone" });
  });

  it("locks and unlocks", () => {
    const locked = { ...DEFAULT_SETTINGS, locked_mode: "dots" };
    expect(changeField(DEFAULT_SETTINGS, "locked_mode", "dots")).toEqual({
      ok: true,
      change: { locked_mode: "dots" },
    });
    expect(changeField(locked, "locked_mode", "")).toEqual({
      ok: true,
      change: { locked_mode: null },
    });
  });
});

describe("choosing a camera (SPEC.md P-13)", () => {
  const webcam = { index: 0, name: "Webcam" };
  const ceiling = { index: 1, name: "Ceiling" };

  it("sends the camera picked, and refuses anything else", () => {
    expect(changeField(DEFAULT_SETTINGS, "camera", cameraValue(ceiling))).toEqual({
      ok: true,
      change: { camera: ceiling },
    });
    expect(changeField(DEFAULT_SETTINGS, "camera", "1").ok).toBe(false);
  });

  it("lists what's plugged in, and says when nothing is chosen", () => {
    const labels = cameraChoices([webcam, ceiling], null).map(({ label }) => label);
    expect(labels).toEqual(["Not chosen yet", "Webcam", "Ceiling"]);
  });

  it("shows the chosen camera as chosen when its number has changed", () => {
    const choices = cameraChoices([{ index: 0, name: "Ceiling" }], ceiling);
    expect(choices).toEqual([{ value: cameraValue(ceiling), label: "Ceiling" }]);
  });

  it("keeps a chosen camera that isn't plugged in", () => {
    const labels = cameraChoices([webcam], ceiling).map(({ label }) => label);
    expect(labels).toEqual(["Ceiling (not plugged in)", "Webcam"]);
  });

  it("tells two cameras with the same name apart by number", () => {
    const twin = { index: 2, name: "Ceiling" };
    const choices = cameraChoices([ceiling, twin], twin);
    expect(choices.map(({ label }) => label)).toEqual(["Ceiling (camera 1)", "Ceiling (camera 2)"]);
    expect(choices[1]!.value).toBe(cameraValue(twin));
  });
});
