// Runs the whole exhibit (without a browser, with simulated vision) and closes
// it the two ways staff can: from the panel, and with close.ts. Unlike
// signals, both work on every OS.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PORT_TAKEN_EXIT_CODE } from "../src/port.ts";

const script = (name: string) => fileURLToPath(new URL(`../src/${name}`, import.meta.url));

function run(name: string, args: string[], env: NodeJS.ProcessEnv): Promise<number | null> {
  const child = spawn(process.execPath, [script(name), ...args], { env, stdio: "ignore" });
  return new Promise((resolve) => child.on("exit", resolve));
}

async function startExhibit() {
  const dataDir = mkdtempSync(join(tmpdir(), "ops-close-"));
  const port = String(20_000 + Math.floor(Math.random() * 20_000));
  const env = {
    ...process.env,
    DATA_DIR: dataDir,
    PORT: port,
    VISION_ARGS: "--source simulated",
    PANEL_PASSWORD: "test",
  };
  const exited = run("main.ts", ["--no-browser"], env);
  const log = (name: string) => {
    const path = join(dataDir, "logs", `${name}.log`);
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  };
  const deadline = Date.now() + 30_000;
  while (!log("server").includes("vision connected")) {
    if (Date.now() > deadline) throw new Error("the exhibit didn't start");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { env, port, exited, log };
}

describe("closing the exhibit", () => {
  it("closes everything when the panel asks", async () => {
    const { port, exited, log } = await startExhibit();
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise((resolve) => socket.addEventListener("open", resolve));
    socket.send(JSON.stringify({ v: 0, type: "hello", component: "panel" }));
    socket.send(JSON.stringify({ v: 0, type: "auth", password: "test" }));
    socket.send(JSON.stringify({ v: 0, type: "close_exhibit" }));
    // Code 0 tells ops/windows/start-exhibit.cmd not to start it again.
    expect(await exited).toBe(0);
    expect(log("supervisor")).toContain("Closed from the panel, shutting down");
    expect(log("supervisor")).toContain("Everything stopped");
    await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
  }, 45_000);

  it("refuses to start beside another copy on the same port", async () => {
    const other = createServer().listen(0, "127.0.0.1");
    await new Promise((resolve) => other.on("listening", resolve));
    const { port } = other.address() as AddressInfo;
    const dataDir = mkdtempSync(join(tmpdir(), "ops-taken-"));
    const env = { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST: "127.0.0.1" };
    // Not 0: start.cmd has to know it didn't start.
    expect(await run("main.ts", ["--no-browser"], env)).toBe(PORT_TAKEN_EXIT_CODE);
    other.close();
    const log = readFileSync(join(dataDir, "logs", "supervisor.log"), "utf8");
    expect(log).toContain("Another program is already using");
    expect(log).not.toContain("Started (pid");
  }, 45_000);

  it("ignores a second start, and closes with close.ts", async () => {
    const { env, exited, log } = await startExhibit();
    expect(await run("main.ts", ["--no-browser"], env)).toBe(0);
    expect(log("supervisor").match(/Exhibit starting/g)).toHaveLength(1);
    expect(await run("close.ts", [], env)).toBe(0);
    expect(await exited).toBe(0);
    expect(log("supervisor")).toContain("Asked to close, shutting down");
  }, 45_000);
});
