import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { isAnswering, waitUntilFree } from "../src/port.ts";

let server: Server | undefined;
afterEach(() => server?.close());

async function listen(): Promise<string> {
  server = createServer((socket) => socket.on("error", () => {}));
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server!.address() as { port: number }).port}`;
}

describe("noticing another copy on our port", () => {
  it("tells a taken port from a free one", async () => {
    const url = await listen();
    expect(await isAnswering(url)).toBe(true);
    expect(await waitUntilFree(url, 100)).toBe(false);
    server!.close();
    expect(await isAnswering(url)).toBe(false);
  });

  it("waits for a copy that is just closing", async () => {
    const url = await listen();
    setTimeout(() => server!.close(), 300);
    expect(await waitUntilFree(url, 5_000)).toBe(true);
  });
});
