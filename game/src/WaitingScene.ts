/**
 * Drawn on top of every mode: "Waiting for the camera…" while no detections
 * are arriving (SPEC.md G-7). The mode keeps running underneath with an
 * empty floor, and carries on by itself when detections come back.
 */
import * as Phaser from "phaser";
import type { Floor } from "./floor.ts";

export class WaitingScene extends Phaser.Scene {
  private readonly floor: Floor;
  private message!: Phaser.GameObjects.Text;

  constructor(floor: Floor) {
    super("waiting");
    this.floor = floor;
  }

  create(): void {
    this.message = this.add
      .text(0, 0, "Waiting for the camera…", { fontFamily: "sans-serif", fontSize: "32px" })
      .setOrigin(0.5);
  }

  override update(): void {
    const { width, height } = this.scale;
    const live = this.floor.isLive(Date.now() / 1000);
    this.message.setPosition(width / 2, height / 2).setVisible(!live);
  }
}
