import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELDS } from "../src/settings.ts";
import { viewFromHash } from "../src/views.ts";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const [today, setup] = page.split('<main id="view-setup"') as [string, string];

describe("views", () => {
  it("shows Today unless the address says Setup", () => {
    expect(viewFromHash("")).toBe("today");
    expect(viewFromHash("#today")).toBe("today");
    expect(viewFromHash("#nonsense")).toBe("today");
    expect(viewFromHash("#setup")).toBe("setup");
  });

  it("keeps the lock and the sound on Today and the other settings in Setup", () => {
    for (const name of FIELDS) {
      const view = ["locked_mode", "sound", "volume"].includes(name) ? today : setup;
      expect(view, name).toContain(`id="${name}"`);
    }
  });

  it("keeps problems and health outside both views, so they're always seen", () => {
    const beforeViews = page.slice(0, page.indexOf('<main id="view-today"'));
    expect(beforeViews).toContain('id="problems"');
    expect(beforeViews).toContain('id="health"');
  });
});
