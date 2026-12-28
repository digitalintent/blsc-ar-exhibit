/**
 * Finding the modes (SPEC.md G-2).
 *
 * Every folder in `game/src/modes/` with a `mode.ts` is a mode. Vite's
 * `import.meta.glob` lists those files when the game is built (and when
 * tests run), so adding a mode folder is all it takes. Nothing here needs
 * Phaser, so it works in tests.
 */
import { MODE_CATEGORIES, type ModeInfo } from "./api.ts";

/** Same rule as the contract's `id` (contract/schemas/common.schema.json). */
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

/** A mode module as found on disk: its folder name and what it exports. */
export interface FoundMode {
  folder: string;
  info: unknown;
}

/** All modes in `game/src/modes/<id>/mode.ts`, checked, sorted by name with guides last. */
export function discoverModes(): ModeInfo[] {
  const modules = import.meta.glob<{ info?: unknown }>("./*/mode.ts", { eager: true });
  const found = Object.entries(modules).map(([path, module]) => ({
    folder: folderName(path),
    info: module.info,
  }));
  return checkModes(found);
}

/**
 * Keep the modes whose `info` is complete and matches their folder. A broken
 * mode is skipped with a warning rather than stopping the exhibit.
 */
export function checkModes(found: FoundMode[]): ModeInfo[] {
  const modes: ModeInfo[] = [];
  for (const { folder, info } of found) {
    const problem = problemWith(info, folder);
    if (problem) {
      console.warn(`Skipping mode in folder "${folder}": ${problem}`);
      continue;
    }
    const mode = info as ModeInfo;
    if (modes.some((m) => m.id === mode.id)) {
      console.warn(`Skipping mode in folder "${folder}": id "${mode.id}" is already used.`);
      continue;
    }
    modes.push(mode);
  }
  // Guides, such as how it works, come after the games.
  const order = (mode: ModeInfo) => (mode.guide ? 1 : 0);
  return modes.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

/** The folder a glob path is in: "./dots/mode.ts" → "dots". */
export function folderName(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 2] ?? "";
}

function problemWith(info: unknown, folder: string): string | null {
  if (typeof info !== "object" || info === null) return "mode.ts must export `info`.";
  const { id, name, category, description, fewestPeople } = info as Record<string, unknown>;
  if (typeof id !== "string" || !ID_PATTERN.test(id) || id.length > 64) {
    return "info.id must be lowercase letters, digits, - or _.";
  }
  if (id !== folder) return `info.id is "${id}" but must match the folder name.`;
  if (typeof name !== "string" || name.trim() === "") return "info.name is missing.";
  if (!MODE_CATEGORIES.includes(category as never)) {
    return `info.category must be one of: ${MODE_CATEGORIES.join(", ")}.`;
  }
  if (typeof description !== "string") return "info.description is missing.";
  if (fewestPeople !== undefined && !(Number.isInteger(fewestPeople) && Number(fewestPeople) > 0)) {
    return "info.fewestPeople must be a whole number, 1 or more.";
  }
  return null;
}
