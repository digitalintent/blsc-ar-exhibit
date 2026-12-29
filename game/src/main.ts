/**
 * The game page (SPEC.md 7.3). Connects to the server, keeps track of people
 * on the floor, and runs Phaser scenes in three layers, bottom to top:
 *
 *   1. the mode, while a game is being played,
 *   2. the shell: everything around the games (shell/ShellScene.ts),
 *   3. the camera view, when staff switch it on (ExplainScene.ts).
 */
import * as Phaser from "phaser";
import { browserServerUrl, connect } from "@blsc/client";
import { GameController, RELOAD_AFTER_SECONDS, type SceneControl } from "./controller.ts";
import { ExplainScene } from "./ExplainScene.ts";
import { Floor } from "./floor.ts";
import type { ModeSceneData } from "./modes/ModeScene.ts";
import { discoverModes } from "./modes/registry.ts";
import { discoverModePictures, discoverModeScenes } from "./modes/scenes.ts";
import { browserStore, TodaysBest } from "./shell/best.ts";
import { ShellScene } from "./shell/ShellScene.ts";
import { ShellSounds } from "./shell/sounds.ts";
import { SOUNDS } from "./sounds/picks.ts";
import { WebAudioPlayer } from "./sounds/player.ts";
import { showSoundButton } from "./sounds/soundButton.ts";
import { loadFonts } from "./theme.ts";

/** Scenes drawn above every mode, bottom to top. */
const OVERLAYS = ["shell", "explain"];

const floor = new Floor();
const sounds = new WebAudioPlayer(SOUNDS);
if (import.meta.env.DEV) showSoundButton(sounds);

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
    const data: ModeSceneData = {
      floor,
      stage: controller.stage,
      explain: controller.explain,
      sounds,
      onReport: (report) => (controller.report = report),
    };
    game.scene.start(id, data); // restarts it if it's already running
    for (const overlay of OVERLAYS) game.scene.bringToTop(overlay);
  },
  pause(id) {
    game?.scene.pause(id);
  },
  resume(id) {
    game?.scene.resume(id);
  },
  stop(id) {
    game?.scene.stop(id);
  },
};
const best = new TodaysBest(browserStore());
const controller = new GameController(floor, modes, sceneControl, best);
const shellSounds = new ShellSounds(controller, sounds);

// Text drawn before the font arrives would stay in the fallback font.
await loadFonts();

game = new Phaser.Game({
  type: Phaser.AUTO,
  audio: { noAudio: true }, // sounds/player.ts plays them instead
  backgroundColor: "#000000",
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [new ShellScene(controller, discoverModePictures()), new ExplainScene(controller)],
});

// Phaser can only add scenes once it has started up. Connect after that,
// so messages such as set_mode never arrive before the scenes exist.
game.events.once(Phaser.Core.Events.READY, () => {
  for (const mode of modes) game?.scene.add(mode.id, scenes.get(mode.id)!);
  const client = connect({
    url: browserServerUrl(window.location),
    component: "game",
    onMessage: (message) => {
      controller.handle(message, Date.now() / 1000);
      if (message.type === "settings") sounds.applySettings(message.settings);
      // Everything but the steady streams from vision is a command or a new
      // setting: report back at once, so staff see it took effect.
      if (message.type !== "detections" && message.type !== "explain_frame") client.sendStatus();
    },
    getStatus: () => controller.status(Date.now() / 1000),
  });
});

/** How often the watchdog below checks, in milliseconds. */
const WATCHDOG_EVERY_MS = 500;

// Watchdog: if frames stop being drawn, reload the page so the wall never
// stays frozen with nobody watching (SPEC.md R-3). See RELOAD_AFTER_SECONDS.
// Timers keep running when the drawing loop has died, so this still fires.
setInterval(() => {
  const now = Date.now() / 1000;
  if (document.visibilityState !== "visible") {
    controller.pageHidden(now);
  } else if (controller.stoppedDrawing(now, RELOAD_AFTER_SECONDS)) {
    console.error(`No frame drawn for ${RELOAD_AFTER_SECONDS} s, reloading the game page.`);
    window.location.reload();
  }
}, WATCHDOG_EVERY_MS);

// Every frame, before the scenes update: move people's markers smoothly,
// then decide what the shell shows, where the floor goes and what to play.
game.events.on(Phaser.Core.Events.STEP, (_time: number, deltaMs: number) => {
  floor.advance(deltaMs / 1000);
  const { width, height } = game!.scale;
  const now = Date.now() / 1000;
  controller.tick(now, { width, height });
  shellSounds.update(now, deltaMs / 1000);
});
