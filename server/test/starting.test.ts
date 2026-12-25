import { describe, expect, it } from "vitest";
import { panelAddresses, startingPage } from "../src/starting.ts";

const address = (ip: string, internal = false, family: "IPv4" | "IPv6" = "IPv4") =>
  ({ address: ip, family, internal }) as never;
const INTERFACES = {
  "Wi-Fi": [address("fe80::1", false, "IPv6"), address("192.168.1.20")],
  Unplugged: [address("169.254.3.4")],
  Loopback: [address("127.0.0.1", true)],
};

describe("the panel's address", () => {
  it("is every network address of this computer that a phone could use", () => {
    expect(panelAddresses("0.0.0.0", 8080, INTERFACES)).toEqual([
      "http://192.168.1.20:8080/panel/",
    ]);
  });

  it("is the one address the server listens on, if set", () => {
    expect(panelAddresses("10.0.0.5", 81, INTERFACES)).toEqual(["http://10.0.0.5:81/panel/"]);
  });

  it("is nothing when only this computer can connect", () => {
    expect(panelAddresses("127.0.0.1", 8080, INTERFACES)).toEqual([]);
    expect(panelAddresses("localhost", 8080, INTERFACES)).toEqual([]);
  });
});

describe("the starting page", () => {
  it("shows the address and version, then opens the game", () => {
    const page = startingPage(["http://192.168.1.20:8080/panel/"], "1.2.3");
    expect(page).toContain("http://192.168.1.20:8080/panel/");
    expect(page).toContain("Version 1.2.3");
    expect(page).toContain('location.replace("/")');
  });

  it("says so when phones can't connect", () => {
    expect(startingPage([], "dev")).toContain("isn't on a network");
  });
});
