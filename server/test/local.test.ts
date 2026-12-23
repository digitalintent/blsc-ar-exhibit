import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { isOnThisComputer } from "../src/local.ts";

function request(from: string, to: string, origin?: string): IncomingMessage {
  return {
    socket: { remoteAddress: from, localAddress: to },
    headers: origin === undefined ? {} : { origin },
  } as unknown as IncomingMessage;
}

const local = (from: string, to: string, origin?: string, host = "0.0.0.0") =>
  isOnThisComputer(request(from, to, origin), host);

// 192.0.2.x and *.example are reserved for documentation.
const LAN = "192.0.2.10";
const OTHER = "192.0.2.77";

describe("isOnThisComputer (SPEC.md P-6)", () => {
  it("accepts the kiosk browser and the Vite dev server", () => {
    for (const origin of [
      "http://127.0.0.1:8080",
      "http://localhost:8080",
      "http://localhost:5173",
    ]) {
      expect(local("127.0.0.1", "127.0.0.1", origin)).toBe(true);
    }
    expect(local("::1", "::1", "http://[::1]:8080")).toBe(true);
    expect(local("::ffff:127.0.0.1", "::ffff:127.0.0.1", "http://127.0.0.1:8080")).toBe(true);
  });

  it("accepts a program on this computer, which sends no Origin", () => {
    expect(local("127.0.0.1", "127.0.0.1")).toBe(true);
  });

  it("accepts the kiosk browser when HOST is a network address or name", () => {
    expect(local(LAN, LAN, `http://${LAN}:8080`, LAN)).toBe(true);
    expect(local(LAN, LAN, "http://exhibit.example:8080", "Exhibit.example")).toBe(true);
    expect(local("127.0.1.1", "127.0.1.1", "http://exhibit.example:8080", "exhibit.example")).toBe(
      true,
    );
  });

  it("refuses other devices, whatever they claim", () => {
    for (const origin of [undefined, "http://localhost:8080", `http://${LAN}:8080`]) {
      expect(local(OTHER, LAN, origin)).toBe(false);
      expect(local(`::ffff:${OTHER}`, `::ffff:${LAN}`, origin)).toBe(false);
    }
  });

  it("refuses other websites open in a browser here", () => {
    for (const origin of ["http://other.example", "https://localhost.other.example", "null", ""]) {
      expect(local("127.0.0.1", "127.0.0.1", origin)).toBe(false);
      expect(local(LAN, LAN, origin)).toBe(false);
    }
  });

  it("refuses a connection with no addresses", () => {
    expect(isOnThisComputer(request("", ""), "0.0.0.0")).toBe(false);
  });
});
