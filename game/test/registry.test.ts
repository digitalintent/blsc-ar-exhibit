import { afterEach, describe, expect, it, vi } from "vitest";
import { checkModes, discoverModes, folderName } from "../src/modes/registry.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

function quiet() {
  return vi.spyOn(console, "warn").mockImplementation(() => {});
}

const valid = { id: "test", name: "Test", category: "game", description: "For tests." };

describe("discoverModes", () => {
  it("finds the modes in game/src/modes, and keeps the template out of the lobby", () => {
    const modes = discoverModes();
    expect(modes.find((m) => m.id === "dots")).toMatchObject({ name: "Dots", inLobby: false });
    expect(modes.filter((m) => m.inLobby !== false).length).toBeGreaterThanOrEqual(2);
  });

  it("every mode folder has both mode.ts and scene.ts", () => {
    // Not eager, so this lists the files without loading Phaser.
    const folders = (pattern: Record<string, unknown>) =>
      Object.keys(pattern).map(folderName).sort();
    const modeFiles = folders(import.meta.glob("../src/modes/*/mode.ts"));
    const sceneFiles = folders(import.meta.glob("../src/modes/*/scene.ts"));
    expect(modeFiles.length).toBeGreaterThan(0);
    expect(sceneFiles).toEqual(modeFiles);
  });

  it("finds every mode folder, with none skipped as broken", () => {
    const warn = quiet();
    const folders = Object.keys(import.meta.glob("../src/modes/*/mode.ts")).map(folderName);
    expect(discoverModes()).toHaveLength(folders.length);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("checkModes", () => {
  it("accepts a complete mode whose id matches its folder", () => {
    expect(checkModes([{ folder: "test", info: valid }])).toEqual([valid]);
  });

  it("puts guides after the games", () => {
    const guide = { ...valid, id: "a", name: "A guide", guide: true };
    const modes = checkModes([guide, valid].map((info) => ({ folder: info.id, info })));
    expect(modes.map((m) => m.id)).toEqual(["test", "a"]);
  });

  it("sorts modes by name", () => {
    const b = { ...valid, id: "b", name: "Banana" };
    const a = { ...valid, id: "a", name: "Apple" };
    expect(checkModes([b, a].map((info) => ({ folder: info.id, info }))).map((m) => m.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it.each([
    ["no info", undefined, /must export `info`/],
    ["id not matching the folder", { ...valid, id: "other" }, /match the folder/],
    ["a bad id", { ...valid, id: "Has Spaces" }, /info.id/],
    ["no name", { ...valid, name: " " }, /info.name/],
    ["an unknown category", { ...valid, category: "party" }, /info.category/],
    ["a silly number of people", { ...valid, fewestPeople: 0 }, /info.fewestPeople/],
    ["no description", { ...valid, description: undefined }, /info.description/],
  ])("skips a mode with %s, with a warning", (_, info, message) => {
    const warn = quiet();
    expect(checkModes([{ folder: "test", info }])).toEqual([]);
    expect(warn.mock.calls[0]![0]).toMatch(message);
  });

  it("skips a second mode with the same id", () => {
    const warn = quiet();
    const modes = checkModes([
      { folder: "test", info: valid },
      { folder: "test", info: { ...valid, name: "Copy" } },
    ]);
    expect(modes).toEqual([valid]);
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("folderName", () => {
  it("takes the folder from a glob path", () => {
    expect(folderName("./dots/mode.ts")).toBe("dots");
    expect(folderName("../src/modes/states-of-matter/scene.ts")).toBe("states-of-matter");
  });
});
