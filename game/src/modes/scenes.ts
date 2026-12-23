/**
 * Finding each mode's Phaser scene (the default export of
 * `game/src/modes/<id>/scene.ts`) and its picture for the lobby (`picture`
 * in `picture.ts`, if it has one). Kept apart from `registry.ts` because
 * loading Phaser needs a browser, and the registry is used in tests.
 */
import type { ModePicture } from "./api.ts";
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

/** Mode id → its picture. Modes without one get a plain circle. */
export function discoverModePictures(): Map<string, ModePicture> {
  const modules = import.meta.glob<{ picture?: ModePicture }>("./*/picture.ts", { eager: true });
  const pictures = new Map<string, ModePicture>();
  for (const [path, { picture }] of Object.entries(modules)) {
    if (picture) pictures.set(folderName(path), picture);
    else console.warn(`Skipping ${path}: it must export \`picture\`.`);
  }
  return pictures;
}
