/**
 * Saves the camera picked in the Windows installer as the `camera` setting, the
 * same one the panel changes (SPEC.md P-13). Run it while the server is stopped:
 *
 *   node choose-camera.mjs <data folder> <camera list> <line, from 0>
 *
 * The camera list is the file `python -m vision --save-camera-list` writes. The
 * name is read from there, not passed as an argument, so odd characters survive.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createMessage, validateMessage, type CameraChoice } from "@blsc/contract";
import { ConfigStore } from "./store.ts";

/** One line of the list: a number, a tab and a name. */
export function readCamera(list: string, line: number): CameraChoice {
  const text = list.replace(/^\uFEFF/, "").split(/\r?\n/)[line] ?? "";
  const [index = "", name = ""] = text.split("\t");
  const camera = { index: index === "" ? NaN : Number(index), name };
  const change = createMessage("update_settings", { settings: { camera } });
  if (!validateMessage(change).ok) throw new Error(`No camera on line ${line} of the list`);
  return camera;
}

if (import.meta.main) {
  const [dataDir, listFile, line] = process.argv.slice(2);
  if (!dataDir || !listFile || !line) {
    throw new Error("Usage: choose-camera <data folder> <camera list> <line>");
  }
  const camera = readCamera(readFileSync(listFile, "utf8"), Number(line));
  new ConfigStore(join(dataDir, "config.json")).updateSettings({ camera });
  console.log(`The arcade will use ${camera.name} (camera ${camera.index})`);
}
