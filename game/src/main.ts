/**
 * The game page (SPEC.md 7.3). Connects to the server, keeps track of people
 * on the floor, and runs the active mode's Phaser scene with the "waiting
 * for the camera" message on top.
 */
import * as Phaser from "phaser";
import { browserServerUrl, connect } from "@blsc/client";
import { GameController } from "./controller.ts";
import { Floor } from "./floor.ts";
import type { ModeSceneData } from "./modes/ModeScene.ts";
import { discoverModes } from "./modes/registry.ts";
import { discoverModeScenes } from "./modes/scenes.ts";
import { ModeSwitcher, type SceneControl } from "./modes/switcher.ts";
import { WaitingScene } from "./WaitingScene.ts";

const floor = new Floor();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: "#000000",
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [new WaitingScene(floor)],
});

// Only modes with both a mode.ts and a scene.ts can run.
const scenes = discoverModeScenes();
const modes = discoverModes().filter((mode) => {
  if (!scenes.has(mode.id)) console.warn(`Skipping mode "${mode.id}": it has no scene.ts.`);
  return scenes.has(mode.id);
});

const sceneControl: SceneControl = {
  start(id) {
    const data: ModeSceneData = { floor };
    game.scene.start(id, data); // restarts it if it's already running
    game.scene.bringToTop("waiting");
  },
  stop(id) {
    game.scene.stop(id);
  },
};
const controller = new GameController(floor, new ModeSwitcher(modes, sceneControl));

// Phaser can only add scenes once it has started up. Connect after that,
// so messages such as set_mode never arrive before the scenes exist.
game.events.once(Phaser.Core.Events.READY, () => {
  for (const mode of modes) game.scene.add(mode.id, scenes.get(mode.id)!);
  controller.modes.start();
  connect({
    url: browserServerUrl(window.location),
    component: "game",
    onMessage: (message) => controller.handle(message, Date.now() / 1000),
    getStatus: () => controller.status(),
  });
});

// Move people's markers smoothly every frame, before the scenes update.
game.events.on(Phaser.Core.Events.STEP, (_time: number, deltaMs: number) => {
  floor.advance(deltaMs / 1000);
});
