/**
 * Contract tests (SPEC.md D-2).
 *
 * Every example in contract/examples/ is checked here and, separately, by the
 * Python tests in vision/tests/test_contract.py. Both sides must agree.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  createMessage,
  messageTypes,
  parseMessage,
  validateMessage,
  type MessageOf,
} from "../src/index.ts";

const EXAMPLES_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../contract/examples");

function examples(prefix: "valid" | "invalid"): { name: string; message: unknown }[] {
  return readdirSync(EXAMPLES_DIR).flatMap((type) =>
    readdirSync(join(EXAMPLES_DIR, type))
      .filter((file) => file.startsWith(prefix) && file.endsWith(".json"))
      .map((file) => ({
        name: `${type}/${file}`,
        message: JSON.parse(readFileSync(join(EXAMPLES_DIR, type, file), "utf8")) as unknown,
      })),
  );
}

describe("shared examples", () => {
  it.each(examples("valid"))("$name passes", ({ message }) => {
    expect(validateMessage(message)).toMatchObject({ ok: true });
  });

  it.each(examples("invalid"))("$name fails", ({ message }) => {
    expect(validateMessage(message)).toMatchObject({ ok: false });
  });

  it("covers every message type, and only those", () => {
    expect(readdirSync(EXAMPLES_DIR).sort()).toEqual(messageTypes());
  });
});

describe("validateMessage", () => {
  it.each([null, "detections", [], {}, { v: 0 }, { v: 0, type: "not_a_real_type" }])(
    "rejects malformed input %j without throwing",
    (value) => {
      expect(validateMessage(value).ok).toBe(false);
    },
  );

  it("says where the problem is", () => {
    const result = validateMessage({
      v: 0,
      type: "detections",
      t: 1,
      detector: "background",
      frame: [1280, 720],
      detections: [{ kind: "person", x: 2, y: 0.5, confidence: null }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("/detections/0/x");
  });
});

describe("parseMessage", () => {
  it("rejects text that is not JSON", () => {
    expect(parseMessage("{not json")).toEqual({ ok: false, error: "Message is not valid JSON" });
  });

  it("parses and validates a message", () => {
    const result = parseMessage('{"v":0,"type":"set_mode","mode":"constellation"}');
    expect(result).toEqual({
      ok: true,
      message: { v: 0, type: "set_mode", mode: "constellation" },
    });
  });
});

describe("createMessage", () => {
  it("fills in v and type, and the result is valid", () => {
    const message: MessageOf<"set_mode"> = createMessage("set_mode", { mode: "constellation" });
    expect(message).toEqual({ v: 0, type: "set_mode", mode: "constellation" });
    expect(validateMessage(message).ok).toBe(true);
  });
});

describe("DEFAULT_SETTINGS", () => {
  it("is a complete, valid set of settings", () => {
    expect(validateMessage(createMessage("settings", { settings: DEFAULT_SETTINGS })).ok).toBe(
      true,
    );
  });
});
