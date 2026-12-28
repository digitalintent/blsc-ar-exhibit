/**
 * Checks the draft sounds in `game/sounds/` follow the rules in its README:
 * every sound has both versions, stays in the shared scale, and uses only
 * Strudel's own synths, so nothing in the repo needs someone else's licence.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SOUNDS = path.resolve(import.meta.dirname, "../sounds");
const SCALE = ["d", "e", "f#", "a", "b"];
const BUILT_IN = ["sine", "triangle", "white", "pink"];

const moments = JSON.parse(readFileSync(path.join(SOUNDS, "moments.json"), "utf8")) as {
  id: string;
}[];
const versions = moments.flatMap(({ id }) => [`${id}/wood`, `${id}/glass`]);
versions.push("14-star-lit/glass-notes"); // the same bells one at a time, for the game

it("lists every sound folder in moments.json", () => {
  const folders = readdirSync(SOUNDS).filter((name) => /^\d\d-/.test(name));
  expect(moments.map(({ id }) => id).sort()).toEqual(folders.sort());
});

describe.each(versions)("%s", (version) => {
  const file = path.join(SOUNDS, version);
  const pattern = readFileSync(`${file}.strudel`, "utf8");

  it("has an MP3", () => {
    expect(existsSync(`${file}.mp3`)).toBe(true);
    expect(statSync(`${file}.mp3`).size).toBeGreaterThan(1000);
  });

  it("only uses notes from the shared scale", () => {
    const written = [...pattern.matchAll(/note\("([^"]*)"\)/g)].map((match) => match[1]).join(" ");
    const notes = [...written.matchAll(/([a-g][#b]?)\d/g)].map((match) => match[1]);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.filter((note) => !SCALE.includes(note ?? ""))).toEqual([]);
  });

  it("only uses built-in synths and noise", () => {
    const sources = [...pattern.matchAll(/\bs\("([a-z]+)[^"]*"\)/g)].map((match) => match[1]);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.filter((source) => !BUILT_IN.includes(source ?? ""))).toEqual([]);
    expect(pattern).not.toMatch(/\bsamples\(/);
  });
});
