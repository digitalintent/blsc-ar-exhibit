/**
 * The generated files must match the schemas. If this fails, run:
 *   pnpm --filter @blsc/contract generate
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { generateDefaults, generateMessages, generateSchemas } from "../scripts/generate.ts";

const GENERATED_DIR = join(dirname(fileURLToPath(import.meta.url)), "../src/generated");
const read = (file: string) =>
  readFileSync(join(GENERATED_DIR, file), "utf8").replace(/\r\n/g, "\n");

describe("generated files are up to date", () => {
  it("messages.ts", async () => {
    expect(read("messages.ts")).toBe(await generateMessages());
  });

  it("schemas.ts", () => {
    expect(read("schemas.ts")).toBe(generateSchemas());
  });

  it("defaults.ts", () => {
    expect(read("defaults.ts")).toBe(generateDefaults());
  });
});
