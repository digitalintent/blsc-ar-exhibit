/**
 * Draws the Dots mode: a faint outline of the floor and a dot per person.
 */
import type * as Phaser from "phaser";
import { ModeScene } from "../ModeScene.ts";
import { DotsLogic } from "./mode.ts";

const DOT_RADIUS_METRES = 0.2;
const DOT_COLOUR = 0x4fc3f7;
const OUTLINE_COLOUR = 0x333333;

export default class DotsScene extends ModeScene {
  private logic!: DotsLogic;
  private graphics!: Phaser.GameObjects.Graphics;

  create(): void {
    this.logic = new DotsLogic();
    this.graphics = this.add.graphics();
  }

  updateMode(dt: number): void {
    this.logic.update(this.people, dt, this.floorSize);

    const floor = this.floorOnScreen();
    this.graphics.clear();
    this.graphics.lineStyle(2, OUTLINE_COLOUR, 1);
    this.graphics.strokeRect(floor.x, floor.y, floor.width, floor.height);

    this.graphics.fillStyle(DOT_COLOUR, 1);
    const radius = this.metresToPixels(DOT_RADIUS_METRES);
    for (const dot of this.logic.dots) {
      const { x, y } = this.toScreen(dot);
      this.graphics.fillCircle(x, y, radius);
    }
  }
}
