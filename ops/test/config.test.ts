import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { browserCandidates, findBrowser, kioskArgs } from "../src/browser.ts";
import { browserChild, serverChild, visionChild, waitForServer } from "../src/children.ts";
import { localHost, readExhibitConfig } from "../src/config.ts";

function dataDirWith(envFile?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "ops-config-"));
  if (envFile !== undefined) writeFileSync(join(dir, "exhibit.env"), envFile);
  return dir;
}

describe("readExhibitConfig", () => {
  it("has sensible defaults with no settings file", () => {
    const dataDir = dataDirWith();
    const config = readExhibitConfig([], { DATA_DIR: dataDir }, "/repo");
    expect(config.envFileFound).toBe(false);
    expect(config.port).toBe(8080);
    expect(config.localUrl).toBe("http://127.0.0.1:8080");
    expect(config.logDir).toBe(join(dataDir, "logs"));
    expect(config.visionArgs).toEqual(["--source", "camera"]);
    expect(config.openBrowser).toBe(true);
    expect(config.env.DATA_DIR).toBe(dataDir);
    expect(config.env.PYTHONUNBUFFERED).toBe("1");
  });

  it("reads DATA_DIR/exhibit.env, and environment variables win over it", () => {
    const dataDir = dataDirWith(
      [
        "# exhibit settings",
        "HOST=0.0.0.0",
        "PORT=9000",
        "PANEL_PASSWORD=from-file",
        'VISION_ARGS="--source camera --camera 1"',
        "KIOSK_BROWSER_ARGS=--window-position=1920,0",
      ].join("\n"),
    );
    const config = readExhibitConfig([], { DATA_DIR: dataDir, PORT: "9100" }, "/repo");
    expect(config.envFileFound).toBe(true);
    expect(config.env.HOST).toBe("0.0.0.0");
    expect(config.env.PANEL_PASSWORD).toBe("from-file");
    expect(config.port).toBe(9100);
    expect(config.env.PORT).toBe("9100");
    expect(config.localUrl).toBe("http://127.0.0.1:9100");
    expect(config.visionArgs).toEqual(["--source", "camera", "--camera", "1"]);
    expect(config.browserArgs).toEqual(["--window-position=1920,0"]);
  });

  it("turns the browser off with --no-browser or KIOSK_BROWSER=none", () => {
    const dataDir = dataDirWith();
    expect(readExhibitConfig(["--no-browser"], { DATA_DIR: dataDir }).openBrowser).toBe(false);
    expect(readExhibitConfig([], { DATA_DIR: dataDir, KIOSK_BROWSER: "none" }).openBrowser).toBe(
      false,
    );
  });

  it("reaches a server bound to a specific address at that address", () => {
    expect(localHost(undefined)).toBe("127.0.0.1");
    expect(localHost("0.0.0.0")).toBe("127.0.0.1");
    expect(localHost("192.168.1.20")).toBe("192.168.1.20");
    expect(localHost("::1")).toBe("[::1]");
  });
});

describe("children", () => {
  const dataDir = dataDirWith();
  const config = readExhibitConfig([], { DATA_DIR: dataDir, PORT: "8123" }, "/repo");

  it("runs the server with this Node", () => {
    const server = serverChild(config, () => {});
    expect(server.command).toBe(process.execPath);
    expect(server.args).toEqual([join("/repo", "server", "src", "index.ts")]);
    expect(server.env?.PORT).toBe("8123");
  });

  it("runs vision with the venv Python, pointed at our server, with VISION_ARGS", () => {
    const vision = visionChild(config, () => true);
    expect(vision.command).toContain(join("/repo", "vision", ".venv"));
    expect(vision.args).toEqual([
      "-m",
      "vision",
      "--server",
      "ws://127.0.0.1:8123/ws",
      "--source",
      "camera",
    ]);
  });

  it("falls back to uv when vision's venv is missing", () => {
    const vision = visionChild(config, () => false);
    expect(vision.command).toBe("uv");
    expect(vision.args.slice(0, 5)).toEqual([
      "run",
      "--directory",
      join("/repo", "vision"),
      "python",
      "-m",
    ]);
  });

  it("opens the game in a kiosk with a profile under DATA_DIR", () => {
    const browser = browserChild(config, "/usr/bin/chromium");
    expect(browser.args).toContain("--kiosk");
    expect(browser.args).toContain(`--user-data-dir=${join(dataDir, "kiosk-profile")}`);
    expect(browser.args.at(-1)).toBe("http://127.0.0.1:8123/starting");
    expect(browser.beforeStart).toBeTypeOf("function");
    // A crashed page leaves the browser running, so it's watched (SPEC.md R-2).
    expect(browser.watch).toMatchObject({ missingMs: 30_000, startupMs: 120_000 });
  });
});

describe("browser", () => {
  it("prefers KIOSK_BROWSER, and KIOSK_BROWSER=none means no browser", () => {
    expect(findBrowser("linux", { KIOSK_BROWSER: "/opt/my/chrome" }, () => false)).toBe(
      "/opt/my/chrome",
    );
    expect(findBrowser("win32", { KIOSK_BROWSER: "none" }, () => true)).toBeUndefined();
  });

  it("finds Chrome before Edge on Windows", () => {
    const env = {
      PROGRAMFILES: "C:\\Program Files",
      "PROGRAMFILES(X86)": "C:\\Program Files (x86)",
    };
    const installed = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"];
    expect(findBrowser("win32", env, (path) => installed.includes(path))).toBe(installed[0]);
    installed.push("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe");
    expect(findBrowser("win32", env, (path) => installed.includes(path))).toBe(installed[1]);
  });

  it("finds them whatever the case of Windows' variable names", () => {
    // Windows itself writes ProgramFiles; Git Bash writes PROGRAMFILES.
    const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
    const env = { "ProgramFiles(x86)": "C:\\Program Files (x86)" };
    expect(findBrowser("win32", env, (path) => path === edge)).toBe(edge);
  });

  it("looks in /Applications on macOS and on the PATH on Linux", () => {
    expect(browserCandidates("darwin", {})[0]).toBe(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    );
    const linux = browserCandidates("linux", { PATH: "/usr/bin:/snap/bin" });
    expect(linux).toContain("/snap/bin/chromium");
    expect(
      findBrowser("linux", { PATH: "/usr/bin:/snap/bin" }, (p) => p === "/snap/bin/chromium"),
    ).toBe("/snap/bin/chromium");
    expect(findBrowser("linux", { PATH: "/usr/bin" }, () => false)).toBeUndefined();
  });

  it("uses flags for an unattended kiosk, plus Edge's fullscreen kiosk type", () => {
    const args = kioskArgs("/usr/bin/chromium", "http://127.0.0.1:8080/", "/data/kiosk", [
      "--extra",
    ]);
    for (const flag of ["--kiosk", "--no-first-run", "--disable-session-crashed-bubble"]) {
      expect(args).toContain(flag);
    }
    expect(args).toContain("--autoplay-policy=no-user-gesture-required");
    expect(args.slice(-2)).toEqual(["--extra", "http://127.0.0.1:8080/"]);
    expect(args).not.toContain("--edge-kiosk-type=fullscreen");
    expect(kioskArgs("C:\\Edge\\msedge.exe", "u", "p")).toContain("--edge-kiosk-type=fullscreen");
  });
});

describe("waitForServer", () => {
  it("resolves once the server answers", async () => {
    const server = createServer((_, response) => response.end("ok"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      await waitForServer(`http://127.0.0.1:${port}/`, new AbortController().signal, 10);
    } finally {
      server.close();
    }
  });

  it("gives up when asked to stop", async () => {
    const controller = new AbortController();
    const waiting = waitForServer("http://127.0.0.1:1/", controller.signal, 10);
    setTimeout(() => controller.abort(), 50);
    await expect(waiting).rejects.toThrow();
  });
});
