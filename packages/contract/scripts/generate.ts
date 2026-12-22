/**
 * Generates TypeScript from the JSON Schemas in /contract/schemas.
 *
 *   src/generated/messages.ts  TypeScript types for every message.
 *   src/generated/schemas.ts   The schemas themselves, inlined, so browser
 *                              pages can validate without loading files.
 *   src/generated/defaults.ts  Default exhibit settings, from
 *                              contract/defaults/settings.json.
 *
 * Run with: pnpm --filter @blsc/contract generate
 * A test fails if the committed files are out of date.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTRACT_DIR = join(PACKAGE_DIR, "..", "..", "contract");
const SCHEMA_DIR = join(CONTRACT_DIR, "schemas");
const DEFAULT_SETTINGS_FILE = join(CONTRACT_DIR, "defaults", "settings.json");
const OUT_DIR = join(PACKAGE_DIR, "src", "generated");

const BANNER =
  "// GENERATED FILE. Do not edit by hand.\n" +
  "// Source: contract/schemas/*.schema.json. Regenerate: pnpm --filter @blsc/contract generate\n";

type Schema = Record<string, unknown>;

/** Load every schema, keyed by name: "common", "detections", ... */
export function loadSchemas(): Record<string, Schema> {
  const schemas: Record<string, Schema> = {};
  for (const file of readdirSync(SCHEMA_DIR).sort()) {
    if (!file.endsWith(".schema.json")) continue;
    const name = file.replace(".schema.json", "");
    schemas[name] = JSON.parse(readFileSync(join(SCHEMA_DIR, file), "utf8")) as Schema;
  }
  return schemas;
}

/**
 * Bundle all schemas into one document so the type generator sees each shared
 * definition once. References between files ("common.schema.json#/$defs/id")
 * and inside a file ("#/$defs/detection") become paths in the bundle.
 */
function bundle(schemas: Record<string, Schema>): Schema {
  const rewriteRefs = (value: unknown, owner: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => rewriteRefs(item, owner));
    if (value === null || typeof value !== "object") return value;
    // A $ref with sibling keywords (usually a description) makes the generator
    // emit a duplicate type, so keep only the $ref. Descriptions stay in the schemas.
    const entries: [string, unknown][] =
      "$ref" in value ? [["$ref", value.$ref]] : Object.entries(value);
    const out: Schema = {};
    for (const [key, child] of entries) {
      if (key === "$id" || key === "$schema") continue;
      if (key === "prefixItems") {
        // The generator understands tuples in the older `items: [...]` form only.
        out.items = rewriteRefs(child, owner);
      } else if (key === "$ref" && typeof child === "string") {
        const [file, pointer = ""] = child.split("#");
        const target = file ? file.replace(".schema.json", "") : owner;
        out.$ref = `#/$defs/${target}${pointer}`;
      } else {
        out[key] = rewriteRefs(child, owner);
      }
    }
    return out;
  };

  const defs: Schema = {};
  for (const [name, schema] of Object.entries(schemas)) defs[name] = rewriteRefs(schema, name);

  const messageNames = Object.keys(schemas).filter((name) => name !== "common");
  return {
    title: "ContractMessages",
    description: "Every message type in the contract, keyed by its `type`.",
    type: "object",
    properties: Object.fromEntries(messageNames.map((n) => [n, { $ref: `#/$defs/${n}` }])),
    required: messageNames,
    additionalProperties: false,
    $defs: defs,
  };
}

export async function generateMessages(): Promise<string> {
  const types = await compile(bundle(loadSchemas()) as never, "ContractMessages", {
    bannerComment: "",
    // Messages may carry extra fields at runtime (SPEC.md C-2), but our own
    // code should only use the fields the contract defines.
    additionalProperties: false,
    format: true,
    unreachableDefinitions: false,
    // Arrays that hold up to this many items become exact tuples (points, the four
    // corners). Longer limits would list every possible length, so they become plain arrays.
    maxItems: 4,
  });
  return BANNER + "\n" + types;
}

export function generateSchemas(): string {
  const schemas = loadSchemas();
  return (
    BANNER +
    "\n/** The contract JSON Schemas, keyed by name. */\n" +
    `export const schemas = ${JSON.stringify(schemas, null, 2)} as const;\n`
  );
}

export function generateDefaults(): string {
  const defaults: unknown = JSON.parse(readFileSync(DEFAULT_SETTINGS_FILE, "utf8"));
  return (
    BANNER +
    '\nimport type { ExhibitSettings } from "./messages.ts";\n\n' +
    "/** Settings used until the server sends `settings`, and stored by the server on first run. */\n" +
    `export const DEFAULT_SETTINGS: ExhibitSettings = ${JSON.stringify(defaults, null, 2)};\n`
  );
}

// When run directly (not imported by a test), write the files.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(join(OUT_DIR, "messages.ts"), await generateMessages());
  writeFileSync(join(OUT_DIR, "schemas.ts"), generateSchemas());
  writeFileSync(join(OUT_DIR, "defaults.ts"), generateDefaults());
  console.log(`Wrote ${OUT_DIR}/messages.ts, schemas.ts and defaults.ts`);
}
