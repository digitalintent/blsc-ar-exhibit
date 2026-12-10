/**
 * The game page (SPEC.md 7.3). Connects to the server, keeps track of people
 * on the floor, and runs the Phaser scene that draws them.
 */
import * as Phaser from "phaser";
import { browserServerUrl, connect } from "@blsc/client";
import { Floor } from "./floor.ts";
import { DotsScene } from "./scenes/DotsScene.ts";

const floor = new Floor();

connect({
  url: browserServerUrl(window.location),
  component: "game",
  onMessage: (message) => {
    if (message.type === "detections") floor.update(message, Date.now() / 1000);
  },
});

new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: "#000000",
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [new DotsScene(floor)],
});
