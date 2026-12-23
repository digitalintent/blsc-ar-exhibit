import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { gamePresence } from "../src/children.ts";
import { Watch, type Presence, type WatchSpec } from "../src/watch.ts";

const spec: WatchSpec = {
  what: "the game page",
  check: async () => "unknown",
  everyMs: 5_000,
  missingMs: 30_000,
  startupMs: 120_000,
};

/** Feed the same answer every 5 s. Returns when (seconds) it asked for a restart, or null. */
function during(watch: Watch, presence: Presence, from: number, to: number): number | null {
  for (let s = from; s <= to; s += 5) {
    if (watch.observe(presence, s * 1000)) return s;
  }
  return null;
}

function startedWatch(): Watch {
  const watch = new Watch(spec);
  watch.started(0);
  return watch;
}

describe("Watch", () => {
  it("never asks for a restart if it has never been there", () => {
    expect(during(startedWatch(), "missing", 5, 3600)).toBeNull();
  });

  it("asks once it has been missing for half a minute after being there", () => {
    const watch = startedWatch();
    watch.observe("present", 100_000);
    expect(during(watch, "missing", 105, 300)).toBe(135);
    expect(watch.workedForMs()).toBe(100_000);
  });

  it("ignores short gaps, such as the page reloading itself", () => {
    const watch = startedWatch();
    for (let s = 0; s < 600; s += 30) {
      watch.observe("present", s * 1000);
      expect(during(watch, "missing", s + 5, s + 25)).toBeNull();
    }
  });

  it("starts counting afresh when it can't tell, such as when the server is down", () => {
    const watch = startedWatch();
    watch.observe("present", 0);
    expect(during(watch, "missing", 5, 25)).toBeNull();
    expect(during(watch, "unknown", 30, 600)).toBeNull();
    expect(during(watch, "missing", 605, 700)).toBe(635);
  });

  it("gives a fresh start longer, and counts it as not having worked", () => {
    const watch = startedWatch();
    watch.observe("present", 0);
    watch.started(200_000);
    expect(during(watch, "missing", 205, 900)).toBe(325);
    expect(watch.workedForMs()).toBe(0);
  });
});

describe("gamePresence", () => {
  async function answering(status: number, body: string) {
    const server = createServer((_request, response) => {
      response.writeHead(status);
      response.end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    const found = await gamePresence(`http://127.0.0.1:${port}`, new AbortController().signal);
    await new Promise((done) => server.close(done));
    return found;
  }

  it("reads the server's answer", async () => {
    expect(await answering(200, '{"game":true}')).toBe("present");
    expect(await answering(200, '{"game":false}')).toBe("missing");
  });

  it("can't tell from a server that is down or answers something else", async () => {
    expect(await answering(500, '{"game":false}')).toBe("unknown");
    expect(await answering(200, "<!doctype html>")).toBe("unknown");
    expect(await answering(200, "{}")).toBe("unknown");
    expect(await gamePresence("http://127.0.0.1:1", new AbortController().signal)).toBe("unknown");
  });
});
