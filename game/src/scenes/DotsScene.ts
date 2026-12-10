/**
 * WALKING SKELETON scene: one dot per person. It proves the pipeline works
 * end to end and is replaced by real modes (SPEC.md G-2).
 */
import * as Phaser from "phaser";
import type { Floor } from "../floor.ts";

const DOT_RADIUS = 24;
const DOT_COLOUR = 0x4fc3f7;

export class DotsScene extends Phaser.Scene {
  private readonly floor: Floor;
  private dots!: Phaser.GameObjects.Graphics;
  private waiting!: Phaser.GameObjects.Text;

  constructor(floor: Floor) {
    super("dots");
    this.floor = floor;
  }

  create(): void {
    this.dots = this.add.graphics();
    this.waiting = this.add
      .text(0, 0, "Waiting for the camera…", { fontFamily: "sans-serif", fontSize: "32px" })
      .setOrigin(0.5);
  }

  override update(): void {
    const { width, height } = this.scale;
    const now = Date.now() / 1000;

    this.waiting.setPosition(width / 2, height / 2).setVisible(!this.floor.isLive(now));

    this.dots.clear();
    this.dots.fillStyle(DOT_COLOUR, 1);
    for (const person of this.floor.peopleOnScreen(width, height, now)) {
      this.dots.fillCircle(person.x, person.y, DOT_RADIUS);
    }
  }
}
