/**
 * The game page (SPEC.md 7.3). Connects to the server, keeps track of people
 * on the floor, and runs Phaser scenes in three layers, bottom to top:
 *
 *   1. the active mode,
 *   2. the attract screen, when nobody is playing or the camera is lost
 *      (AttractScene.ts),
 *   3. the how-it-works view, when staff switch it on (ExplainScene.ts).
 */
import * as Phaser from "phaser";
import { browserServerUrl, connect } from "@blsc/client";
import { AttractScene } from "./AttractScene.ts";
import { GameController } from "./controller.ts";
import { ExplainScene } from "./ExplainScene.ts";
import { Floor } from "./floor.ts";
import type { ModeSceneData } from "./modes/ModeScene.ts";
import { discoverModes } from "./modes/registry.ts";
import { discoverModeScenes } from "./modes/scenes.ts";
import { ModeSwitcher, type SceneControl } from "./modes/switcher.ts";
import { loadFonts } from "./theme.ts";

/** Scenes drawn above every mode, bottom to top. */
const OVERLAYS = ["attract", "explain"];

const floor = new Floor();

// Only modes with both a mode.ts and a scene.ts can run.
const scenes = discoverModeScenes();
const modes = discoverModes().filter((mode) => {
  if (!scenes.has(mode.id)) console.warn(`Skipping mode "${mode.id}": it has no scene.ts.`);
  return scenes.has(mode.id);
});

// Filled in below, once the Phaser game exists. Modes only start after that.
let game: Phaser.Game | null = null;

const sceneControl: SceneControl = {
  start(id) {
    if (!game) return;
    const data: ModeSceneData = { floor };
    game.scene.start(id, data); // restarts it if it's already running
    for (const overlay of OVERLAYS) game.scene.bringToTop(overlay);
  },
  stop(id) {
    game?.scene.stop(id);
  },
};
const controller = new GameController(floor, new ModeSwitcher(modes, sceneControl));

// Text drawn before the font arrives would stay in the fallback font.
await loadFonts();

game = new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: "#000000",
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [new AttractScene(controller), new ExplainScene(controller)],
});

// Phaser can only add scenes once it has started up. Connect after that,
// so messages such as set_mode never arrive before the scenes exist.
game.events.once(Phaser.Core.Events.READY, () => {
  for (const mode of modes) game?.scene.add(mode.id, scenes.get(mode.id)!);
  controller.modes.start();
  connect({
    url: browserServerUrl(window.location),
    component: "game",
    onMessage: (message) => controller.handle(message, Date.now() / 1000),
    getStatus: () => controller.status(),
  });
});

// Every frame, before the scenes update: move people's markers smoothly,
// then decide whether attract should show.
game.events.on(Phaser.Core.Events.STEP, (_time: number, deltaMs: number) => {
  floor.advance(deltaMs / 1000);
  controller.tick(Date.now() / 1000);
});
