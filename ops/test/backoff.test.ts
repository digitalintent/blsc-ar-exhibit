import { describe, expect, it } from "vitest";
import { Backoff } from "../src/backoff.ts";

describe("Backoff", () => {
  it("waits 1 s, then doubles up to 30 s for a child that keeps crashing", () => {
    const backoff = new Backoff();
    const delays = Array.from({ length: 8 }, () => backoff.delayAfter(100));
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  it("goes back to 1 s once a child has run for a minute", () => {
    const backoff = new Backoff();
    backoff.delayAfter(100);
    backoff.delayAfter(100);
    expect(backoff.delayAfter(100)).toBe(4000);
    expect(backoff.delayAfter(60_000)).toBe(1000);
    expect(backoff.delayAfter(100)).toBe(2000);
  });

  it("doesn't reset for a child that ran just under the stable time", () => {
    const backoff = new Backoff({ initialMs: 10, maxMs: 100, stableMs: 1000 });
    backoff.delayAfter(0);
    expect(backoff.delayAfter(999)).toBe(20);
  });
});
