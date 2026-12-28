/**
 * The things drawn on the slides: the camera, computer, projector, people from
 * the side and from above, and stars. Simple shapes, so they're easy to change.
 */
import type * as Phaser from "phaser";
import { BRAND } from "../../theme.ts";

export const COLOURS = {
  /** Behind the pictures of the equipment. */
  light: 0xe9eff9,
  /** Behind what the computer sees. */
  dark: 0x101a2e,
  floor: 0x1c2c4c,
  grid: 0x4fc3f7,
  cable: 0x0a7fc2,
  star: 0xffd34d,
  faint: 0xc3cde0,
} as const;

/**
 * Draws in slide units: a slide is 1280 across and its picture 440 down, on
 * any screen. `left`, `top` and `scale` say where that is, in pixels.
 */
export class Pen {
  readonly g: Phaser.GameObjects.Graphics;
  readonly left: number;
  readonly top: number;
  readonly scale: number;

  constructor(g: Phaser.GameObjects.Graphics, left: number, top: number, scale: number) {
    this.g = g;
    this.left = left;
    this.top = top;
    this.scale = scale;
  }

  x(x: number): number {
    return this.left + x * this.scale;
  }

  y(y: number): number {
    return this.top + y * this.scale;
  }

  /** The same pen with a new origin and size, for drawing a thing at a place. */
  at(x: number, y: number, size = 1): Pen {
    return new Pen(this.g, this.x(x), this.y(y), this.scale * size);
  }

  rect(x: number, y: number, width: number, height: number, colour: number, alpha = 1): void {
    this.g.fillStyle(colour, alpha);
    this.g.fillRect(this.x(x), this.y(y), width * this.scale, height * this.scale);
  }

  round(x: number, y: number, width: number, height: number, radius: number, colour: number): void {
    const s = this.scale;
    this.g.fillStyle(colour, 1);
    this.g.fillRoundedRect(this.x(x), this.y(y), width * s, height * s, radius * s);
  }

  outline(x: number, y: number, width: number, height: number, thick: number, colour: number) {
    this.g.lineStyle(thick * this.scale, colour, 1);
    this.g.strokeRect(this.x(x), this.y(y), width * this.scale, height * this.scale);
  }

  disc(x: number, y: number, radius: number, colour: number, alpha = 1): void {
    this.g.fillStyle(colour, alpha);
    this.g.fillCircle(this.x(x), this.y(y), radius * this.scale);
  }

  ring(x: number, y: number, radius: number, thick: number, colour: number): void {
    this.g.lineStyle(thick * this.scale, colour, 1);
    this.g.strokeCircle(this.x(x), this.y(y), radius * this.scale);
  }

  shape(points: readonly Point[], colour: number, alpha = 1): void {
    this.g.fillStyle(colour, alpha);
    this.g.fillPoints(
      points.map(([x, y]) => ({ x: this.x(x), y: this.y(y) })) as Phaser.Math.Vector2[],
      true,
    );
  }

  /** A line with round ends and corners. */
  line(points: readonly Point[], thick: number, colour: number, alpha = 1): void {
    this.g.lineStyle(thick * this.scale, colour, alpha);
    points.slice(1).forEach(([x, y], i) => {
      const [fromX, fromY] = points[i]!;
      this.g.lineBetween(this.x(fromX), this.y(fromY), this.x(x), this.y(y));
    });
    if (thick >= 4) for (const [x, y] of points) this.disc(x, y, thick / 2, colour, alpha);
  }
}

export type Point = readonly [x: number, y: number];

/** The first part of a path with corners, up to this share of its length. */
export function partOf(path: readonly Point[], share: number): Point[] {
  const lengths = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i]![0], y - path[i]![1]));
  let left = lengths.reduce((sum, length) => sum + length, 0) * Math.min(Math.max(share, 0), 1);
  const part: Point[] = [path[0]!];
  for (let i = 0; i < lengths.length && left > 0; i += 1) {
    const [from, to] = [path[i]!, path[i + 1]!];
    const along = Math.min(left / lengths[i]!, 1);
    part.push([from[0] + (to[0] - from[0]) * along, from[1] + (to[1] - from[1]) * along]);
    left -= lengths[i]!;
  }
  return part;
}

/** The place this share of the way along a path. */
export function pointAlong(path: readonly Point[], share: number): Point {
  return partOf(path, share).at(-1)!;
}

/** Hanging from the ceiling. Its lens is about 20 below its middle. */
export function drawCamera(pen: Pen, colour: number = BRAND.navy): void {
  pen.round(-42, -30, 84, 46, 10, colour);
  pen.disc(0, 20, 19, colour);
  pen.disc(0, 22, 8, BRAND.white);
}

/** A laptop. Its screen is 126 × 76, with its middle 10 above the pen. */
export function drawComputer(pen: Pen, screen: number, colour: number = BRAND.navy): void {
  pen.round(-75, -60, 150, 102, 9, colour);
  pen.rect(-63, -48, 126, 76, screen);
  pen.shape(
    [
      [-97, 42],
      [97, 42],
      [87, 60],
      [-87, 60],
    ],
    colour,
  );
}

export function drawProjector(pen: Pen, colour: number = BRAND.navy): void {
  pen.round(-62, -35, 124, 70, 11, colour);
  pen.disc(32, 2, 20, BRAND.white);
}

/** Someone from the side, feet at the pen's origin. `wave` is 0 to 1, how high the arms are. */
export function drawPerson(pen: Pen, wave: number, colour: number = BRAND.navy): void {
  const handY = -36 - 52 * wave;
  pen.disc(0, -92, 19, colour);
  pen.line(
    [
      [-24, handY],
      [0, -56],
      [24, handY],
    ],
    14,
    colour,
  );
  pen.line(
    [
      [0, -62],
      [0, -32],
      [-15, 0],
    ],
    15,
    colour,
  );
  pen.line(
    [
      [0, -32],
      [15, 0],
    ],
    15,
    colour,
  );
}

/** Someone from above, about 116 across: shoulders, head and arms. */
export function drawPersonFromAbove(pen: Pen, colour: number = BRAND.white): void {
  pen.g.fillStyle(colour, 1);
  pen.g.fillEllipse(pen.x(0), pen.y(0), 108 * pen.scale, 48 * pen.scale);
  pen.disc(0, -12, 29, colour);
  for (const side of [-1, 1]) {
    pen.line(
      [
        [side * 46, 4],
        [side * 54, 22],
        [side * 44, 42],
      ],
      17,
      colour,
    );
  }
}

/** A five-pointed star, 50 from middle to tip. */
export function drawStar(pen: Pen, colour: number = COLOURS.star): void {
  const points = Array.from({ length: 10 }, (_, i): Point => {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 === 0 ? 50 : 22;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  pen.shape(points, colour);
}

/** What travels along the camera's cable: a picture with people in it. */
export function drawPhoto(pen: Pen): void {
  pen.round(-36, -28, 72, 56, 9, BRAND.navy);
  pen.round(-30, -22, 60, 44, 5, BRAND.yellow);
  pen.disc(-9, 2, 7, BRAND.navy);
  pen.disc(12, -5, 7, BRAND.navy);
}

/** What travels to the projector: a picture of the game. */
export function drawGamePicture(pen: Pen): void {
  pen.round(-42, -32, 84, 64, 9, BRAND.yellow);
  pen.round(-35, -25, 70, 50, 5, BRAND.deepNavy);
  drawStar(pen.at(0, 1, 0.42));
}
