import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModeInfo } from "../src/modes/api.ts";
import { ModeSwitcher, type SceneControl } from "../src/modes/switcher.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

const MODES: ModeInfo[] = [
  { id: "dots", name: "Dots", category: "cooperative", description: "Dots." },
  { id: "test", name: "Test", category: "game", description: "A test mode." },
];

/** Records what the switcher asked Phaser to do. */
function fakeScenes(): SceneControl & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    start: (id) => log.push(`start ${id}`),
    stop: (id) => log.push(`stop ${id}`),
  };
}

describe("ModeSwitcher", () => {
  it("starts in the default mode", () => {
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher(MODES, scenes);
    expect(switcher.current).toBeNull();
    switcher.start();
    expect(switcher.current).toBe("dots");
    expect(scenes.log).toEqual(["start dots"]);
  });

  it("falls back to the first mode if the default is missing", () => {
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher(MODES, scenes, "nope");
    switcher.start();
    expect(switcher.current).toBe("dots");
  });

  it("does nothing, without crashing, when there are no modes", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher([], scenes);
    switcher.start();
    switcher.reset();
    expect(switcher.current).toBeNull();
    expect(scenes.log).toEqual([]);
  });

  it("switches by stopping the old scene and starting the new one", () => {
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher(MODES, scenes);
    switcher.start();
    expect(switcher.switchTo("test")).toBe(true);
    expect(switcher.current).toBe("test");
    expect(scenes.log).toEqual(["start dots", "stop dots", "start test"]);
  });

  it("logs and ignores an unknown mode, keeping the current one", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher(MODES, scenes);
    switcher.start();
    expect(switcher.switchTo("constellation")).toBe(false);
    expect(switcher.current).toBe("dots");
    expect(scenes.log).toEqual(["start dots"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("constellation"));
  });

  it("leaves the running mode alone when asked to switch to it", () => {
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher(MODES, scenes);
    switcher.start();
    expect(switcher.switchTo("dots")).toBe(false);
    expect(scenes.log).toEqual(["start dots"]);
  });

  it("resets by starting the current scene again", () => {
    const scenes = fakeScenes();
    const switcher = new ModeSwitcher(MODES, scenes);
    switcher.reset(); // before anything is running: nothing to do
    switcher.start();
    switcher.reset();
    expect(scenes.log).toEqual(["start dots", "start dots"]);
  });
});
