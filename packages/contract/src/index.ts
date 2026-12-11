/**
 * The message contract shared by every component (SPEC.md section 6).
 *
 * The JSON Schemas in `contract/` at the repo root are the source of truth
 * (SPEC.md C-2a). This package gives TypeScript code:
 *
 *   - types for every message (generated from the schemas)
 *   - `parseMessage` / `validateMessage` to check incoming messages
 *   - `createMessage` to build outgoing ones
 *   - `DEFAULT_SETTINGS`, the exhibit settings used until the server sends its own
 */
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import type { ContractMessages } from "./generated/messages.ts";
import { schemas } from "./generated/schemas.ts";

export type * from "./generated/messages.ts";
export { DEFAULT_SETTINGS } from "./generated/defaults.ts";

/** Contract version carried in every message as `"v"` (SPEC.md C-2). */
export const CONTRACT_VERSION = 0;

/** Every message type name, e.g. "detections" or "set_mode". */
export type MessageType = keyof ContractMessages;

/** The message with the given type, e.g. `MessageOf<"set_mode">`. */
export type MessageOf<T extends MessageType> = ContractMessages[T];

/** Any valid message. Check `message.type` to narrow it. */
export type Message = ContractMessages[MessageType];

export type ValidationResult = { ok: true; message: Message } | { ok: false; error: string };

// Compile one validator per message type, once, when this module loads.
const ajv = new Ajv2020({ allErrors: false, strict: true });
for (const schema of Object.values(schemas)) ajv.addSchema(schema);

const validators = new Map<string, ValidateFunction>();
for (const [name, schema] of Object.entries(schemas)) {
  if (name === "common") continue; // shared definitions, not a message
  validators.set(name, ajv.getSchema(schema.$id) as ValidateFunction);
}

/** All message types the contract defines, sorted. */
export function messageTypes(): MessageType[] {
  return [...validators.keys()].sort() as MessageType[];
}

/**
 * Check that a value is a valid contract message.
 *
 * Never throws: bad input from the network must not crash a component
 * (AGENTS.md). Callers should log and drop invalid messages.
 */
export function validateMessage(value: unknown): ValidationResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "Message must be a JSON object" };
  }
  const type = (value as { type?: unknown }).type;
  const validate = typeof type === "string" ? validators.get(type) : undefined;
  if (!validate) {
    return { ok: false, error: `Unknown message type: ${JSON.stringify(type)}` };
  }
  if (!validate(value)) {
    const first = validate.errors?.[0];
    const where = first?.instancePath || "(message)";
    return { ok: false, error: `Invalid ${type} message at ${where}: ${first?.message ?? "?"}` };
  }
  return { ok: true, message: value as Message };
}

/** Parse JSON text (e.g. a WebSocket message) and validate it. Never throws. */
export function parseMessage(text: string): ValidationResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: "Message is not valid JSON" };
  }
  return validateMessage(value);
}

/**
 * Build a message, filling in `v` and `type`.
 *
 *   createMessage("set_mode", { mode: "constellation" })
 *   // → { v: 0, type: "set_mode", mode: "constellation" }
 */
export function createMessage<T extends MessageType>(
  type: T,
  fields: Omit<MessageOf<T>, "v" | "type">,
): MessageOf<T> {
  return { v: CONTRACT_VERSION, type, ...fields } as MessageOf<T>;
}
