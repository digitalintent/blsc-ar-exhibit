/**
 * Finding each mode's Phaser scene: the default export of
 * `game/src/modes/<id>/scene.ts`. Kept apart from `registry.ts` because
 * loading Phaser needs a browser, and the registry is used in tests.
 */
import type { ModeScene } from "./ModeScene.ts";
import { folderName } from "./registry.ts";

/** A mode scene class. Phaser creates the instance. */
export type ModeSceneClass = new () => ModeScene;

/** Mode id → its scene class. */
export function discoverModeScenes(): Map<string, ModeSceneClass> {
  const modules = import.meta.glob<{ default?: ModeSceneClass }>("./*/scene.ts", { eager: true });
  const scenes = new Map<string, ModeSceneClass>();
  for (const [path, module] of Object.entries(modules)) {
    if (typeof module.default === "function") scenes.set(folderName(path), module.default);
    else console.warn(`Skipping ${path}: it must have a default export, the mode's scene class.`);
  }
  return scenes;
}
