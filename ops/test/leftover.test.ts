import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { closeLeftoverBrowser, usingProfile } from "../src/leftover.ts";

const started: ChildProcess[] = [];
afterEach(() => {
  for (const child of started.splice(0)) child.kill("SIGKILL");
});

/** Stands in for a browser: a program that keeps running with this profile flag. */
async function openOn(profileDir: string): Promise<ChildProcess> {
  const script = "console.log('up'); setInterval(() => {}, 1000)";
  const child = spawn(process.execPath, ["-e", script, "--", `--user-data-dir=${profileDir}`]);
  started.push(child);
  await new Promise((resolve) => child.stdout.once("data", resolve));
  return child;
}

const isOpen = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;

describe("usingProfile", () => {
  const profile = "C:\\ProgramData\\BIG Little AR Arcade\\kiosk-profile";
  const found = (commandLine: string) =>
    usingProfile([{ pid: 1, commandLine }], profile, "win32").length === 1;

  it("finds the profile however the path is written", () => {
    expect(found(`msedge.exe --kiosk "--user-data-dir=${profile}" --no-first-run`)).toBe(true);
    expect(found(`msedge.exe --type=gpu --user-data-dir="${profile}"`)).toBe(true);
    expect(found(`msedge.exe "--user-data-dir=${profile.toUpperCase()}" x`)).toBe(true);
    expect(found(`msedge.exe "--user-data-dir=${profile.replaceAll("\\", "/")}"`)).toBe(true);
  });

  it("leaves other browsers and programs alone", () => {
    expect(found("msedge.exe --profile-directory=Default")).toBe(false);
    expect(found(`msedge.exe "--user-data-dir=${profile}-other"`)).toBe(false);
    expect(found(`explorer.exe "${profile}"`)).toBe(false);
  });
});

describe("closeLeftoverBrowser", () => {
  it("closes what is open on the profile, and nothing else", async () => {
    const profile = join(mkdtempSync(join(tmpdir(), "ops left over-")), "kiosk-profile");
    const [leftover, other] = await Promise.all([openOn(profile), openOn(`${profile}-other`)]);
    const notes: string[] = [];

    await closeLeftoverBrowser(profile, (text) => notes.push(text));
    await expect.poll(() => isOpen(leftover)).toBe(false);
    expect(isOpen(other)).toBe(true);
    expect(notes).toEqual(["Closing a browser left open on the arcade's profile"]);

    await closeLeftoverBrowser(profile, (text) => notes.push(text));
    expect(notes).toHaveLength(1); // nothing left to close, so nothing to say
  }, 30_000);
});
