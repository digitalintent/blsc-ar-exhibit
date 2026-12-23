/**
 * Draws the Constellation mode as a night sky. All the rules live in
 * `mode.ts`; this file only turns them into light and words. Every colour,
 * size and timing is a constant below, so the look is easy to change after
 * feedback (SPEC.md section 3).
 *
 * The feeling to aim for is the vastness of space: the players are a few
 * small stars in a huge sky. So the sky is deep and quiet, full of faint
 * stars drifting slowly as the sky turns, and everything on it is small and
 * delicate rather than cartoonish.
 *
 * Playing:
 * - Each star to stand on is a small glowing point with a soft glint, inside
 *   a faint ring showing where to stand. While people are on the floor,
 *   stars nobody is on twinkle more, to draw them over.
 * - Someone on a star lights it up warm gold; lines of the real
 *   constellation join lit stars that are joined in the sky.
 * - While everyone holds, a thin ring fills up around every star.
 * - Everyone has a blue ring, always, so they can see where they are and who
 *   still needs to move. On a star, the star shows through the middle.
 * - Stars and their rings get smaller as more constellations are completed.
 *
 * Completing it: the stars' rings fade and the players' dim, then the view zooms out
 * to show the whole real constellation among its neighbouring stars, with
 * the stars the players lit still gold, and its name. Then it fades, and
 * the next one appears.
 */
import * as Phaser from "phaser";
import { ModeScene } from "../ModeScene.ts";
import type { FloorPoint } from "../api.ts";
import { ConstellationLogic, LARGEST_STAR_RADIUS, type Star } from "./mode.ts";
import { chartCentre, chartOf, chartToFloor, toChart, wholeView } from "./sky.ts";
import { BRAND, css, textStyle, WEIGHT } from "../../theme.ts";

// Sizes in metres, so they look the same on any floor.
/** A star to stand on, at its largest. It shrinks along with its ring. */
const STAR_SIZE_METRES = 0.09;
/** A star in the zoomed-out view, which stays the same size every time. */
const REVEAL_STAR_SIZE_METRES = 0.13;
/** Lit stars are drawn this much larger. */
const LIT_STAR_SCALE = 1.25;
const PERSON_RING_METRES = 0.1;
const PERSON_RING_WIDTH_METRES = 0.03;
const TEXT_HEIGHT_METRES = 0.16;
const NAME_HEIGHT_METRES = 0.26;
const LINE_WIDTH_METRES = 0.025;
const RING_WIDTH_METRES = 0.015;

const SKY_TOP_COLOUR = BRAND.deepNavy;
const SKY_BOTTOM_COLOUR = 0x150b3d;
const FIELD_STAR_COLOUR = 0xdfe6ff;
const STAR_WAITING_COLOUR = 0xe8eeff;
const STAR_LIT_COLOUR = 0xffd34d;
const LINE_COLOUR = 0xfff1c9;
const OTHER_LINE_COLOUR = 0x9fb0e8;
const HOLD_RING_COLOUR = BRAND.white;
const PERSON_COLOUR = 0x7fe0ff;
/** Dark edge round a person's ring, so it stands out on a gold star. */
const PERSON_EDGE_COLOUR = SKY_TOP_COLOUR;
/** How strongly people show during the reveal: visible, but behind the constellation. */
const PERSON_REVEAL_ALPHA = 0.5;
const TEXT_COLOUR = 0xdfe6ff;
const NAME_COLOUR = BRAND.white;
const MEANING_COLOUR = STAR_LIT_COLOUR;

/** Faint background stars per square metre, their size range in metres, and drift in floor widths per second. */
const FIELD_STARS_PER_M2 = 14;
const FIELD_STAR_MIN_METRES = 0.006;
const FIELD_STAR_MAX_METRES = 0.02;
const SKY_DRIFT_PER_SECOND = 0.003;

/** Seconds for new stars to fade in. */
const FADE_IN_SECONDS = 1.2;
/** Seconds for one slow twinkle of a waiting star. */
const TWINKLE_SECONDS = 2.4;

/**
 * The reveal after a win, as fractions of the celebration (see mode.ts
 * CELEBRATION_SECONDS): first the stars' rings fade, then the view zooms
 * out, the name appears, and at the end everything fades for the next one.
 */
const REVEAL = {
  clearEnd: 0.12,
  zoomStart: 0.12,
  zoomEnd: 0.55,
  nameStart: 0.4,
  nameFull: 0.55,
  fadeStart: 0.88,
} as const;

const HINT = "Stand on every star together";
const COMPLETE = "Constellation complete!";
const FULLY_COMPLETE = "Constellation fully complete";

/** A background star, placed as a fraction of the floor so it survives resizing. */
interface FieldStar {
  u: number;
  v: number;
  metres: number;
  phase: number;
  /** Twinkles per second. */
  speed: number;
}

export default class ConstellationScene extends ModeScene {
  private logic!: ConstellationLogic;
  private graphics!: Phaser.GameObjects.Graphics;
  private countText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private nameText!: Phaser.GameObjects.Text;
  private meaningText!: Phaser.GameObjects.Text;
  private fullText!: Phaser.GameObjects.Text;
  private fieldStars: FieldStar[] = [];
  private fieldStarsFor = "";
  private fontPixels = 0;
  /** Whether anyone has lit a star in the current constellation yet. */
  private litOnce = false;

  create(): void {
    this.logic = new ConstellationLogic();
    this.graphics = this.add.graphics();
    this.countText = this.add.text(0, 0, "", textStyle(TEXT_COLOUR, WEIGHT.bold)).setOrigin(0, 0.5);
    this.messageText = this.add.text(0, 0, "", textStyle(TEXT_COLOUR, WEIGHT.regular));
    this.messageText.setOrigin(0.5, 1);
    this.nameText = this.add.text(0, 0, "", textStyle(NAME_COLOUR, WEIGHT.heavy)).setOrigin(0.5, 1);
    this.meaningText = this.add.text(0, 0, "", textStyle(MEANING_COLOUR, WEIGHT.bold));
    this.meaningText.setOrigin(0.5, 0);
    this.fullText = this.add
      .text(0, 0, "", textStyle(TEXT_COLOUR, WEIGHT.regular))
      .setOrigin(0.5, 0);
    this.litOnce = false;
  }

  updateMode(dt: number): void {
    const starsBefore = this.logic.stars;
    this.logic.update(this.people, dt, this.floorSize);
    if (this.logic.stars !== starsBefore) this.litOnce = false;
    if (this.logic.coveredCount > 0) this.litOnce = true;

    const celebrating = this.logic.phase === "celebrating";
    const p = celebrating ? this.logic.celebrationProgress : 0;
    const zoom = celebrating ? ease(between(p, REVEAL.zoomStart, REVEAL.zoomEnd)) : 0;
    // Rings and words fade at the start of a win; everything at the end.
    const play = celebrating ? 1 - between(p, 0, REVEAL.clearEnd) : 1;
    const whole = celebrating ? 1 - between(p, REVEAL.fadeStart, 1) : 1;

    this.graphics.clear();
    this.drawSky(zoom);
    if (celebrating && this.logic.sky) {
      this.drawReveal(zoom, whole);
    } else {
      this.drawLines(whole);
      this.logic.stars.forEach((star) => this.drawStar(star, play, whole));
    }
    this.drawPeople(play);
    this.drawText(p, play, whole);
  }

  private drawSky(zoom: number): void {
    const floor = this.floorOnScreen();
    const g = this.graphics;
    g.fillGradientStyle(SKY_TOP_COLOUR, SKY_TOP_COLOUR, SKY_BOTTOM_COLOUR, SKY_BOTTOM_COLOUR, 1);
    g.fillRect(floor.x, floor.y, floor.width, floor.height);

    const key = `${this.floorSize.width}x${this.floorSize.height}`;
    if (key !== this.fieldStarsFor) {
      this.fieldStars = makeFieldStars(this.floorSize.width * this.floorSize.height);
      this.fieldStarsFor = key;
    }
    // While zooming out the faint stars rush towards the middle and fade,
    // as the real stars around the constellation take their place.
    const centreX = floor.x + floor.width / 2;
    const centreY = floor.y + floor.height / 2;
    const pull = 1 - 0.6 * zoom;
    const drift = this.modeTime * SKY_DRIFT_PER_SECOND;
    for (const star of this.fieldStars) {
      const twinkle = 0.5 + 0.5 * Math.sin(this.modeTime * star.speed * 2 * Math.PI + star.phase);
      const u = (star.u + drift) % 1;
      const x = centreX + (floor.x + u * floor.width - centreX) * pull;
      const y = centreY + (floor.y + star.v * floor.height - centreY) * pull;
      g.fillStyle(FIELD_STAR_COLOUR, (0.12 + 0.4 * twinkle) * (1 - 0.7 * zoom));
      g.fillCircle(x, y, Math.max(this.metresToPixels(star.metres) * pull, 0.8));
    }
  }

  /** Lines of the constellation between lit stars. */
  private drawLines(whole: number): void {
    const { stars, lines } = this.logic;
    const width = Math.max(this.metresToPixels(LINE_WIDTH_METRES), 1.5);
    for (const [i, j] of lines) {
      const a = stars[i]!;
      const b = stars[j]!;
      if (!(a.covered && b.covered)) continue;
      this.line(
        this.toScreen(a),
        this.toScreen(b),
        width,
        LINE_COLOUR,
        0.85 * this.fadeIn() * whole,
      );
    }
  }

  private drawStar(star: Star, play: number, whole: number): void {
    const g = this.graphics;
    const centre = this.toScreen(star);
    const alpha = this.fadeIn() * whole;
    const ringRadius = this.metresToPixels(this.logic.starRadius);
    const ringWidth = Math.max(this.metresToPixels(RING_WIDTH_METRES), 1.5);
    const lit = star.covered || this.logic.phase === "celebrating";

    // Where to stand: one faint ring.
    g.lineStyle(
      ringWidth,
      lit ? STAR_LIT_COLOUR : STAR_WAITING_COLOUR,
      (lit ? 0.55 : 0.22) * alpha * play,
    );
    g.strokeCircle(centre.x, centre.y, ringRadius);

    // Everyone is on: the ring fills up as the hold goes on.
    if (this.logic.holdProgress > 0 && this.logic.phase === "playing") {
      const start = -Math.PI / 2;
      g.lineStyle(ringWidth * 2.5, HOLD_RING_COLOUR, 0.9 * alpha);
      g.beginPath();
      g.arc(centre.x, centre.y, ringRadius, start, start + this.logic.holdProgress * 2 * Math.PI);
      g.strokePath();
    }

    // Stars nobody is on twinkle more while people are playing, to draw them over.
    const calling = !lit && this.people.length > 0;
    const wave = Math.sin((this.modeTime / TWINKLE_SECONDS) * 2 * Math.PI);
    const twinkle = calling ? 1 + 0.25 * wave : 1 + 0.06 * wave;
    const size = this.starPixels() * (lit ? LIT_STAR_SCALE : 1) * twinkle;
    drawStarPoint(g, centre.x, centre.y, size, lit ? STAR_LIT_COLOUR : STAR_WAITING_COLOUR, alpha);
  }

  /**
   * After a win: zoom out from the stars on the floor to the whole real
   * constellation, with its other stars, all its lines and the bright
   * stars around it fading in. The stars the players lit stay gold.
   */
  private drawReveal(zoom: number, whole: number): void {
    const sky = this.logic.sky!;
    const { constellation, part, view } = sky;
    const end = wholeView(constellation, this.floorSize);
    const chart = chartOf(constellation);
    const centre = chartCentre(constellation);
    const lerp = (from: FloorPoint, to: FloorPoint): FloorPoint => ({
      x: from.x + (to.x - from.x) * zoom,
      y: from.y + (to.y - from.y) * zoom,
    });
    const along = (point: { x: number; y: number }): FloorPoint =>
      lerp(chartToFloor(point, view), chartToFloor(point, end));

    // Each sky star's floor position now. Lit stars start where they really
    // were on the floor (they may have been nudged a little).
    const positions = chart.map((point, index) => {
      const onFloor = part.indexOf(index);
      if (onFloor < 0) return along(point);
      return lerp(this.logic.stars[onFloor]!, chartToFloor(point, end));
    });
    const starPixels = (magnitude: number): number =>
      this.metresToPixels(REVEAL_STAR_SIZE_METRES) *
      Math.min(Math.max(1.3 - 0.18 * magnitude, 0.35), 1.3);

    // The bright stars around the constellation.
    const floor = this.floorOnScreen();
    for (const star of constellation.field) {
      const at = this.toScreen(along(toChart(star, centre)));
      if (!inside(at, floor)) continue;
      const size = starPixels(star[2]) * 0.6;
      this.graphics.fillStyle(FIELD_STAR_COLOUR, 0.7 * zoom * whole);
      this.graphics.fillCircle(at.x, at.y, Math.max(size * 0.35, 1));
    }

    // All the constellation's lines: gold where the players were, faint elsewhere.
    const width = Math.max(this.metresToPixels(LINE_WIDTH_METRES), 1.5);
    for (const [a, b] of constellation.lines) {
      const theirs = part.includes(a) && part.includes(b);
      const clipped = clipToRect(this.toScreen(positions[a]!), this.toScreen(positions[b]!), floor);
      if (!clipped) continue;
      const alpha = (theirs ? 0.9 : 0.5 * zoom) * whole;
      this.line(clipped[0], clipped[1], width, theirs ? LINE_COLOUR : OTHER_LINE_COLOUR, alpha);
    }

    // The stars: theirs in gold, the rest appearing as we zoom out.
    const litStart = this.starPixels() * LIT_STAR_SCALE;
    const litEnd = this.metresToPixels(REVEAL_STAR_SIZE_METRES) * 0.75;
    constellation.stars.forEach((star, index) => {
      const theirs = part.includes(index);
      const at = this.toScreen(positions[index]!);
      if (!inside(at, floor)) return;
      // Lit stars go from their size on the floor to their size in the whole sky.
      const size = theirs ? litStart + (litEnd - litStart) * zoom : starPixels(star[2]) * 0.8;
      const colour = theirs ? STAR_LIT_COLOUR : STAR_WAITING_COLOUR;
      drawStarPoint(this.graphics, at.x, at.y, size, colour, (theirs ? 1 : zoom) * whole);
    });
  }

  /**
   * A ring on each person, on a star or not, drawn above the stars. It's
   * hollow, so someone exactly on a star sees the star inside their ring.
   */
  private drawPeople(play: number): void {
    const g = this.graphics;
    const alpha = PERSON_REVEAL_ALPHA + (1 - PERSON_REVEAL_ALPHA) * play;
    const radius = Math.max(this.metresToPixels(PERSON_RING_METRES), 5);
    const width = Math.max(this.metresToPixels(PERSON_RING_WIDTH_METRES), 2);
    for (const person of this.people) {
      const { x, y } = this.toScreen(person);
      g.lineStyle(width * 2, PERSON_EDGE_COLOUR, 0.7 * alpha);
      g.strokeCircle(x, y, radius);
      g.lineStyle(width, PERSON_COLOUR, alpha);
      g.strokeCircle(x, y, radius);
    }
  }

  private drawText(p: number, play: number, whole: number): void {
    const floor = this.floorOnScreen();
    const fontPixels = Math.max(Math.round(this.metresToPixels(TEXT_HEIGHT_METRES)), 12);
    const namePixels = Math.max(Math.round(this.metresToPixels(NAME_HEIGHT_METRES)), 16);
    if (fontPixels !== this.fontPixels) {
      this.fontPixels = fontPixels;
      this.countText.setFontSize(fontPixels);
      this.messageText.setFontSize(fontPixels);
      this.nameText.setFontSize(namePixels);
      this.meaningText.setFontSize(Math.round(namePixels * 0.55));
      this.fullText.setFontSize(Math.round(namePixels * 0.4));
    }
    const margin = fontPixels;

    // Constellations completed: a small gold star and a number.
    const countY = floor.y + margin;
    drawStarPoint(this.graphics, floor.x + margin, countY, fontPixels * 0.45, STAR_LIT_COLOUR, 1);
    this.countText
      .setPosition(floor.x + margin * 1.8, countY)
      .setText(String(this.logic.completed));

    const celebrating = this.logic.phase === "celebrating";
    const showHint = !celebrating && !this.litOnce && this.people.length > 0;
    this.messageText
      .setText(showHint ? HINT : "")
      .setAlpha(play)
      .setPosition(floor.x + floor.width / 2, floor.y + floor.height - margin);

    // The name of the constellation, once we've zoomed out.
    const sky = this.logic.sky;
    const named = celebrating ? between(p, REVEAL.nameStart, REVEAL.nameFull) * whole : 0;
    // Every star of the figure was on the floor: say so, quietly, underneath.
    const fullFigure = sky !== null && sky.part.length === sky.constellation.stars.length;
    const nameY = floor.y + floor.height * 0.92 - namePixels * (fullFigure ? 1 : 0.6);
    this.nameText
      .setText(sky ? sky.constellation.name : COMPLETE)
      .setAlpha(named)
      .setPosition(floor.x + floor.width / 2, nameY);
    this.meaningText
      .setText(sky ? sky.constellation.meaning : "")
      .setColor(css(MEANING_COLOUR))
      .setAlpha(named)
      .setPosition(floor.x + floor.width / 2, nameY + namePixels * 0.1);
    this.fullText
      .setText(fullFigure ? FULLY_COMPLETE : "")
      .setAlpha(0.8 * named)
      .setPosition(floor.x + floor.width / 2, nameY + namePixels * 1.0);
  }

  /** A line with a faint wide glow under it. */
  private line(
    from: { x: number; y: number },
    to: { x: number; y: number },
    width: number,
    colour: number,
    alpha: number,
  ): void {
    if (alpha <= 0) return;
    this.graphics.lineStyle(width * 3, colour, 0.12 * alpha);
    this.graphics.lineBetween(from.x, from.y, to.x, to.y);
    this.graphics.lineStyle(width, colour, alpha);
    this.graphics.lineBetween(from.x, from.y, to.x, to.y);
  }

  /** The size of a star to stand on now, in pixels: it shrinks along with its ring. */
  private starPixels(): number {
    const shrink = this.logic.starRadius / LARGEST_STAR_RADIUS;
    return this.metresToPixels(STAR_SIZE_METRES) * shrink;
  }

  /** 0 when new stars have just appeared, rising to 1. */
  private fadeIn(): number {
    return Math.min(this.logic.starsAge / FADE_IN_SECONDS, 1);
  }
}

/**
 * A star as it looks in the sky: a soft glow and a bright point with a thin
 * four-pointed glint. `size` is the glint's half-length in pixels.
 */
function drawStarPoint(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  colour: number,
  alpha: number,
): void {
  if (alpha <= 0 || size <= 0) return;
  g.fillStyle(colour, 0.08 * alpha);
  g.fillCircle(x, y, size * 1.1);
  g.fillStyle(colour, 0.18 * alpha);
  g.fillCircle(x, y, size * 0.55);
  g.fillStyle(colour, alpha);
  g.fillPoints(glint(x, y, size, size * 0.14), true);
}

/** A four-pointed glint: long thin points up, down, left and right. */
function glint(x: number, y: number, long: number, waist: number): Phaser.Math.Vector2[] {
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 4;
    const radius = i % 2 === 0 ? long : waist;
    points.push(
      new Phaser.Math.Vector2(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius),
    );
  }
  return points;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function inside(point: { x: number; y: number }, rect: Rect): boolean {
  return (
    point.x >= rect.x &&
    point.y >= rect.y &&
    point.x <= rect.x + rect.width &&
    point.y <= rect.y + rect.height
  );
}

/**
 * The part of the line from `a` to `b` inside the rectangle, or `null` if
 * none of it is (Liang-Barsky clipping).
 */
function clipToRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  rect: Rect,
): [{ x: number; y: number }, { x: number; y: number }] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let leave = 1;
  const edges: [number, number][] = [
    [-dx, a.x - rect.x],
    [dx, rect.x + rect.width - a.x],
    [-dy, a.y - rect.y],
    [dy, rect.y + rect.height - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) enter = Math.max(enter, t);
    else leave = Math.min(leave, t);
    if (enter > leave) return null;
  }
  return [
    { x: a.x + dx * enter, y: a.y + dy * enter },
    { x: a.x + dx * leave, y: a.y + dy * leave },
  ];
}

/** How far `value` is from `start` to `end`, from 0 to 1. */
function between(value: number, start: number, end: number): number {
  return Math.min(Math.max((value - start) / (end - start), 0), 1);
}

/** Slow at the start and end, like a camera move. */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Faint background stars for a floor of this many square metres: mostly tiny, a few brighter. */
function makeFieldStars(squareMetres: number): FieldStar[] {
  const count = Math.round(Math.max(squareMetres, 0) * FIELD_STARS_PER_M2);
  return Array.from({ length: count }, () => ({
    u: Math.random(),
    v: Math.random(),
    metres:
      FIELD_STAR_MIN_METRES + Math.random() ** 3 * (FIELD_STAR_MAX_METRES - FIELD_STAR_MIN_METRES),
    phase: Math.random() * 2 * Math.PI,
    speed: 0.05 + Math.random() * 0.25,
  }));
}
