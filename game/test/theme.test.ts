import { afterEach, describe, expect, it, vi } from "vitest";
import { BRAND, css, FONT_FAMILY, loadFonts, textStyle, WEIGHT } from "../src/theme.ts";

describe("theme", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("writes colour numbers as CSS, keeping leading zeros", () => {
    expect(css(BRAND.yellow)).toBe("#f7db02");
    expect(css(0x0000ff)).toBe("#0000ff");
    expect(css(0)).toBe("#000000");
  });

  it("makes text styles in the house font", () => {
    expect(textStyle(BRAND.red)).toEqual({
      fontFamily: FONT_FAMILY,
      fontStyle: WEIGHT.bold,
      color: "#ec321e",
      align: "center",
    });
    expect(textStyle(BRAND.white, WEIGHT.heavy).fontStyle).toBe("800");
  });

  it("waits for every bundled weight of the font", async () => {
    const load = vi.fn((_font: string) => Promise.resolve([] as FontFace[]));
    await loadFonts({ load } as unknown as FontFaceSet);
    expect(load.mock.calls.map(([font]) => font)).toEqual([
      "500 32px Poppins",
      "700 32px Poppins",
      "800 32px Poppins",
    ]);
  });

  it("carries on when the font fails to load", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    await expect(loadFonts({ load } as unknown as FontFaceSet)).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it("stops waiting for a font that never arrives", async () => {
    vi.useFakeTimers();
    const load = vi.fn(() => new Promise<FontFace[]>(() => {}));
    const done = vi.fn();
    void loadFonts({ load } as unknown as FontFaceSet).then(done);
    await vi.advanceTimersByTimeAsync(2900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalledOnce();
  });
});
