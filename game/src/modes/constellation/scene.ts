/**
 * Draws the Constellation mode. All the rules live in `mode.ts`; this file
 * only turns them into shapes and words. The look is a first version, meant
 * to be easy to change after feedback (SPEC.md section 3): every colour and
 * size is a constant below.
 *
 * - Each star has a faint ring showing where to stand.
 * - A covered star lights up gold, and lines join neighbouring lit stars.
 * - While everyone holds, a ring fills up around every star.
 * - On completion the stars pulse and a message appears.
 */
import * as Phaser from "phaser";
import { ModeScene } from "../ModeScene.ts";
import { ConstellationLogic, STAR_CAPTURE_RADIUS, type Star } from "./mode.ts";

// Sizes in metres, so they look the same on any floor.
const STAR_SIZE_METRES = 0.22;
const PERSON_DOT_METRES = 0.1;
const TEXT_HEIGHT_METRES = 0.22;
const LINE_WIDTH_METRES = 0.04;

const FLOOR_OUTLINE_COLOUR = 0x333333;
const STAR_DIM_COLOUR = 0x7986cb;
const STAR_LIT_COLOUR = 0xffd54f;
const LINE_COLOUR = 0xfff3c4;
const HOLD_RING_COLOUR = 0xffffff;
const PERSON_COLOUR = 0x4fc3f7;
const TEXT_COLOUR = "#ffffff";

/** Seconds for new stars to fade in. */
const FADE_IN_SECONDS = 0.6;

export default class ConstellationScene extends ModeScene {
  private logic!: ConstellationLogic;
  private graphics!: Phaser.GameObjects.Graphics;
  private countText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private fontPixels = 0;

  create(): void {
    this.logic = new ConstellationLogic();
    this.graphics = this.add.graphics();
    const style = { fontFamily: "sans-serif", color: TEXT_COLOUR, align: "center" };
    this.countText = this.add.text(0, 0, "", style).setOrigin(0, 0);
    this.messageText = this.add.text(0, 0, "", style).setOrigin(0.5, 1);
  }

  updateMode(dt: number): void {
    this.logic.update(this.people, dt, this.floorSize);

    this.graphics.clear();
    this.drawFloorOutline();
    this.drawLines();
    for (const star of this.logic.stars) this.drawStar(star);
    this.drawPeople();
    this.drawText();
  }

  private drawFloorOutline(): void {
    const floor = this.floorOnScreen();
    this.graphics.lineStyle(2, FLOOR_OUTLINE_COLOUR, 1);
    this.graphics.strokeRect(floor.x, floor.y, floor.width, floor.height);
  }

  /** Join each star to the next one, like a constellation, once both are lit. */
  private drawLines(): void {
    const { stars } = this.logic;
    const celebrating = this.logic.phase === "celebrating";
    this.graphics.lineStyle(
      Math.max(this.metresToPixels(LINE_WIDTH_METRES), 1),
      LINE_COLOUR,
      0.8 * this.fadeIn(),
    );
    for (let i = 0; i + 1 < stars.length; i++) {
      const a = stars[i]!;
      const b = stars[i + 1]!;
      if (!celebrating && !(a.covered && b.covered)) continue;
      const from = this.toScreen(a);
      const to = this.toScreen(b);
      this.graphics.lineBetween(from.x, from.y, to.x, to.y);
    }
  }

  private drawStar(star: Star): void {
    const centre = this.toScreen(star);
    const alpha = this.fadeIn();
    const ringRadius = this.metresToPixels(STAR_CAPTURE_RADIUS);
    const celebrating = this.logic.phase === "celebrating";
    const lit = star.covered || celebrating;

    // Where to stand.
    this.graphics.lineStyle(2, lit ? STAR_LIT_COLOUR : STAR_DIM_COLOUR, 0.5 * alpha);
    this.graphics.strokeCircle(centre.x, centre.y, ringRadius);

    // Everyone is on: a ring fills up around each star as the hold goes on.
    if (this.logic.holdProgress > 0 && !celebrating) {
      const start = -Math.PI / 2;
      this.graphics.lineStyle(Math.max(ringRadius * 0.12, 2), HOLD_RING_COLOUR, alpha);
      this.graphics.beginPath();
      this.graphics.arc(
        centre.x,
        centre.y,
        ringRadius,
        start,
        start + this.logic.holdProgress * 2 * Math.PI,
      );
      this.graphics.strokePath();
    }

    // Celebrating: the stars pulse and send out a ripple.
    let size = this.metresToPixels(STAR_SIZE_METRES);
    if (celebrating) {
      const progress = this.logic.celebrationProgress;
      size *= 1 + 0.3 * Math.abs(Math.sin(progress * Math.PI * 4));
      this.graphics.lineStyle(3, STAR_LIT_COLOUR, 1 - progress);
      this.graphics.strokeCircle(centre.x, centre.y, ringRadius * (1 + 2 * progress));
    }

    this.graphics.fillStyle(lit ? STAR_LIT_COLOUR : STAR_DIM_COLOUR, alpha);
    this.graphics.fillPoints(starShape(centre.x, centre.y, size), true);
  }

  /** A small dot under each person, so they can see they've been spotted. */
  private drawPeople(): void {
    this.graphics.fillStyle(PERSON_COLOUR, 0.6);
    const radius = Math.max(this.metresToPixels(PERSON_DOT_METRES), 2);
    for (const person of this.people) {
      const { x, y } = this.toScreen(person);
      this.graphics.fillCircle(x, y, radius);
    }
  }

  private drawText(): void {
    const floor = this.floorOnScreen();
    const fontPixels = Math.max(Math.round(this.metresToPixels(TEXT_HEIGHT_METRES)), 12);
    if (fontPixels !== this.fontPixels) {
      this.fontPixels = fontPixels;
      this.countText.setFontSize(fontPixels);
      this.messageText.setFontSize(fontPixels);
    }

    const margin = fontPixels / 2;
    this.countText.setPosition(floor.x + margin, floor.y + margin);
    this.countText.setText(`Constellations: ${this.logic.completed}`);

    this.messageText.setPosition(floor.x + floor.width / 2, floor.y + floor.height - margin);
    this.messageText.setText(
      this.logic.phase === "celebrating"
        ? "Constellation complete!"
        : `Stand on every star together  ${this.logic.coveredCount} / ${this.logic.stars.length}`,
    );
  }

  /** 0 when new stars have just appeared, rising to 1. */
  private fadeIn(): number {
    return Math.min(this.logic.starsAge / FADE_IN_SECONDS, 1);
  }
}

/** The corners of a five-pointed star around (x, y), pointing up. */
function starShape(x: number, y: number, outerRadius: number): Phaser.Math.Vector2[] {
  const innerRadius = outerRadius * 0.45;
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(
      new Phaser.Math.Vector2(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius),
    );
  }
  return points;
}
