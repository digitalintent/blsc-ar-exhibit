/**
 * Draws how it works: a heading with the host across the top, one picture that
 * builds up, a few words under it, and how far along we are at the bottom. It
 * fills the whole screen (`guide` in `mode.ts`). What each slide says is in
 * `slides.ts`, and the things in the pictures are in `art.ts`.
 *
 * PRIVACY (SPEC.md PR-2): the pictures from vision are drawn and forgotten.
 * Nothing here stores, logs or sends them.
 */
import * as Phaser from "phaser";
import { base64ToBytes } from "../../explain.ts";
import { HOST_ASPECT } from "../../shell/host/host.ts";
import { screenUnit } from "../../shell/layout.ts";
import { Painter } from "../../shell/Painter.ts";
import { PICTURES } from "../../shell/pictures.ts";
import { BRAND } from "../../theme.ts";
import type { ModeReport } from "../api.ts";
import { ModeScene } from "../ModeScene.ts";
import {
  COLOURS,
  drawCamera,
  drawComputer,
  drawGamePicture,
  drawPerson,
  drawPersonFromAbove,
  drawPhoto,
  drawProjector,
  drawStar,
  partOf,
  Pen,
  pointAlong,
  type Point,
} from "./art.ts";
import { HowItWorksLogic, step } from "./mode.ts";
import { layOverFloor } from "./silhouettes.ts";
import { LABELS, type Part, type SlideId } from "./slides.ts";

/** Slide sizes, for a screen 1280 × 720. Everything scales from these. */
const WIDTH = 1280;
const HEADING_HEIGHT = 120;
const PICTURE_HEIGHT = 440;
const WORDS_HEIGHT = 160;

const FADE_SECONDS = 0.4;
const SHAPES_KEY = "how-it-works-shapes";
/** The silhouettes' picture is this many pixels across. */
const SHAPES_WIDTH = 320;
/** Draw people ourselves if no silhouettes have come for this long (or ever, without a camera). */
const SHAPES_GONE_SECONDS = 1.5;

const DARK_SLIDES: ReadonlySet<SlideId> = new Set(["corners", "empty", "changed", "dots"]);

const CABLE: readonly Point[] = [
  [842, 86],
  [370, 86],
  [370, 206],
];
const WIRE: readonly Point[] = [
  [330, 172],
  [330, 92],
  [862, 92],
];

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export default class HowItWorksScene extends ModeScene {
  private logic!: HowItWorksLogic;
  /** From the bottom up: background, picture, things over silhouettes, words. */
  private ground!: Painter;
  private content!: Painter;
  private over!: Painter;
  private words!: Painter;

  private shapes!: Phaser.Textures.CanvasTexture;
  private decoding = false;
  /** Version of the last picture we tried to decode, so a broken one isn't retried. */
  private triedVersion = 0;
  private shapesAt = -Infinity;
  private warned = false;

  create(): void {
    this.logic = new HowItWorksLogic();
    this.ground = new Painter(this, 0);
    this.content = new Painter(this, 1);
    this.over = new Painter(this, 2);
    this.words = new Painter(this, 3);
    this.triedVersion = 0;
    this.shapesAt = -Infinity;
    if (this.textures.exists(SHAPES_KEY)) this.textures.remove(SHAPES_KEY);
    this.shapes = this.textures.createCanvas(SHAPES_KEY, SHAPES_WIDTH, SHAPES_WIDTH)!;
    // Wipe the last silhouettes when the tour ends, so they're gone, not just hidden.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.shapes.clear());
  }

  protected override report(): ModeReport {
    return { finished: this.logic.finished };
  }

  updateMode(dt: number): void {
    this.logic.update(this.people, dt, this.floorSize);
    const picture = this.explain.picture;
    if (picture && picture.version !== this.triedVersion && !this.decoding) {
      void this.takePicture(picture.version, picture.image);
    }

    const { width, height } = this.scale;
    const { slide, slideTime } = this.logic;
    const scale = screenUnit(this.scale) / 720;
    const left = (width - WIDTH * scale) / 2;
    const top = HEADING_HEIGHT * scale;
    const bottom = height - WORDS_HEIGHT * scale;
    const middle = (top + bottom) / 2 - (PICTURE_HEIGHT / 2) * scale;
    const layers = [this.ground, this.content, this.over, this.words];
    for (const layer of layers) layer.begin();

    const g = this.ground.shapes;
    g.fillStyle(BRAND.white, 1);
    g.fillRect(0, 0, width, height);
    const sky = slide.id === "loop";
    g.fillStyle(sky ? BRAND.deepNavy : DARK_SLIDES.has(slide.id) ? COLOURS.dark : COLOURS.light, 1);
    g.fillRect(0, top, width, bottom - top);
    g.fillStyle(BRAND.yellow, 1);
    g.fillRect(0, 0, width, top);

    const alpha = step(slideTime, 0, FADE_SECONDS);
    this.content.alpha = alpha;
    this.over.alpha = alpha;
    const pen = new Pen(this.content.shapes, left, middle, scale);
    this.drawPicture(slide.id, pen, slideTime);
    this.drawWords(new Pen(this.words.shapes, left, 0, scale), height / scale);
    for (const layer of layers) layer.end();
  }

  // --- Heading, words and progress ----------------------------------------------

  private drawWords(pen: Pen, height: number): void {
    const { slide } = this.logic;
    const hostWidth = 132;
    this.words.image(
      PICTURES.talking.key,
      pen.x(92),
      pen.y(64),
      hostWidth * pen.scale,
      hostWidth * HOST_ASPECT * pen.scale,
    );
    // Long headings get smaller type, to stay on one line.
    const size = Math.min(52, 1070 / (slide.heading.length * 0.58));
    this.write(slide.heading, pen, 186, HEADING_HEIGHT / 2, size, BRAND.navy, "left");
    // One line at a time, for more space between them than Painter leaves.
    slide.words.split("\n").forEach((line, i) => {
      this.write(line, pen, WIDTH / 2, height - 131 + i * 42, 34, BRAND.navy);
    });
    this.drawProgress(pen, height - 34);
  }

  /** Camera, computer, projector, with a mark for each slide that fills as time passes. */
  private drawProgress(pen: Pen, y: number): void {
    const mark = { width: 40, gap: 8 };
    const icon = 78;
    const between = 34;
    const parts = this.logic.progress();
    const widthOf = (slides: number[]) => icon + slides.length * (mark.width + mark.gap);
    const total = parts.reduce((sum, { slides }) => sum + widthOf(slides) + between, -between);
    let x = (WIDTH - total) / 2;
    for (const { part, slides } of parts) {
      if (part === this.logic.slide.part) {
        pen.round(x - 12, y - 28, widthOf(slides) + 16, 56, 28, BRAND.yellow);
      }
      const started = slides[0]! > 0;
      drawPart(part, pen.at(x + icon / 2 - 4, y, 0.42), started ? BRAND.navy : COLOURS.faint);
      slides.forEach((share, i) => {
        const at = x + icon + i * (mark.width + mark.gap);
        pen.round(at, y - 7, mark.width, 14, 7, share > 0 ? BRAND.white : BRAND.paleNavy);
        if (share > 0) {
          pen.round(at, y - 7, Math.max(mark.width * share, 14), 14, 7, BRAND.navy);
        }
      });
      x += widthOf(slides) + between;
    }
  }

  private write(
    words: string,
    pen: Pen,
    x: number,
    y: number,
    size: number,
    colour: number,
    align: "left" | "center" = "center",
    layer: Painter = this.words,
  ): void {
    layer.text(words, pen.x(x), pen.y(y), { size: size * pen.scale, colour, align });
  }

  // --- The pictures ---------------------------------------------------------------

  private drawPicture(id: SlideId, pen: Pen, time: number): void {
    switch (id) {
      case "camera":
        return this.drawCameraSlide(pen, time);
      case "cable":
        return this.drawCableSlide(pen, time);
      case "corners":
        return this.drawCornersSlide(pen, time);
      case "empty":
        return this.drawEmptySlide(pen, time);
      case "changed":
        return this.drawPeople(pen, this.floorBox(WIDTH / 2, 220, 1200, 424));
      case "dots":
        return this.drawDotsSlide(pen);
      case "projector":
        return this.drawProjectorSlide(pen, time);
      case "loop":
        return this.drawLoopSlide(pen, time);
    }
  }

  /** The camera over the floor, with everyone who's really there on it. */
  private drawCameraSlide(pen: Pen, time: number): void {
    const light = step(time, 0.6, 0.8);
    pen.shape(
      [
        [640, 96],
        [830, 400],
        [450, 400],
      ],
      BRAND.yellow,
      0.45 * light,
    );
    pen.shape(
      [
        [505, 366],
        [775, 366],
        [830, 420],
        [450, 420],
      ],
      BRAND.white,
      0.7,
    );
    pen.line(
      [
        [505, 366],
        [775, 366],
        [830, 420],
        [450, 420],
        [505, 366],
      ],
      7,
      COLOURS.cable,
    );
    drawCamera(pen.at(640, 56, 1.4));
    // The ones at the back first, so those in front cover them.
    for (const { x, y } of [...this.people].sort((a, b) => a.y - b.y)) {
      const depth = y / this.floorSize.height;
      const across = (x / this.floorSize.width - 0.5) * (250 + 90 * depth);
      const wave = 0.5 + 0.5 * Math.sin(time * 6 + x * 3);
      drawPerson(pen.at(640 + across, 380 + 34 * depth, 0.85), wave);
    }
  }

  /** The cable draws itself, then the computer appears at its end. */
  private drawCableSlide(pen: Pen, time: number): void {
    const drawn = step(time, 0.8, 2.5);
    pen.line(partOf(CABLE, drawn), 18, COLOURS.cable);
    drawCamera(pen.at(900, 95, 1.4));
    if (drawn < 1) return;
    const size = 1.4 * pop(step(time, 3.3, 0.4));
    if (size > 0) drawComputer(pen.at(370, 290, size), BRAND.white);
    if (time > 3.9) drawPhoto(pen.at(...pointAlong(CABLE, ((time - 3.9) / 2.5) % 1), 1.1));
  }

  /** Corners, then the box, then the grid. A replay: the real search is when staff calibrate. */
  private drawCornersSlide(pen: Pen, time: number): void {
    const box = this.floorBox(WIDTH / 2, 220, 1100, 360);
    const { x, y, width, height } = box;
    const corners: Point[] = [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ];
    const grid = step(time, 3.8, 1.2);
    if (grid > 0) {
      pen.rect(x, y, width, height, COLOURS.floor, grid);
      for (let i = 1; i < 8; i += 1) {
        const across = x + (width * i) / 8;
        pen.line(
          [
            [across, y],
            [across, y + height * grid],
          ],
          2,
          COLOURS.grid,
          0.6,
        );
        if (i >= 6) continue;
        const down = y + (height * i) / 6;
        pen.line(
          [
            [x, down],
            [x + width * grid, down],
          ],
          2,
          COLOURS.grid,
          0.6,
        );
      }
    }
    const edge = step(time, 2.6, 1.2);
    if (edge > 0) pen.line(partOf([...corners, corners[0]!], edge), 7, COLOURS.grid);
    for (const person of this.people) this.drawDot(pen, box, person);
    corners.forEach(([cx, cy], i) => {
      const size = pop(step(time, 0.5 + i * 0.5, 0.35));
      if (size <= 0) return;
      const lit = this.logic.cornersLit[i]!;
      const radius = (lit ? 38 : 28) * size;
      const over = this.penOver(pen);
      over.disc(cx, cy, radius, lit ? BRAND.yellow : COLOURS.dark);
      over.ring(cx, cy, radius, 7, lit ? BRAND.yellow : COLOURS.grid);
      const colour = lit ? BRAND.navy : BRAND.white;
      this.write(String(i + 1), pen, cx, cy, 28 * size, colour, "center", this.over);
    });
  }

  /** The empty floor first, then what the camera sees now beside it. */
  private drawEmptySlide(pen: Pen, time: number): void {
    const empty = this.floorBox(385, 240, 480, 340);
    const now = this.floorBox(895, 240, 480, 340);
    const frame = ({ x, y, width, height }: Box, label: string) => {
      pen.rect(x, y, width, height, COLOURS.floor);
      pen.outline(x, y, width, height, 7, BRAND.white);
      this.write(label, pen, x + width / 2, y - 32, 32, BRAND.white, "center", this.content);
    };
    frame(empty, LABELS.emptyFloor);
    if (time < 3.5) return;
    frame(now, LABELS.now);
    this.drawPeople(pen, now, false);
  }

  /** Shapes with a dot on each, and how many that makes. The number can be wrong: that's the point. */
  private drawDotsSlide(pen: Pen): void {
    const box = this.floorBox(440, 220, 760, 424);
    this.drawPeople(pen, box);
    const over = this.penOver(pen);
    const radius = (0.32 * box.width) / this.floorSize.width;
    for (const person of this.people) {
      const [x, y] = this.inBox(box, person);
      over.ring(x, y, radius, 8, BRAND.yellow);
      over.disc(x, y, 14, BRAND.red);
    }
    this.write(LABELS.count, pen, 1010, 90, 40, BRAND.white, "center", this.over);
    const count = String(this.people.length);
    this.write(count, pen, 1010, 250, 230, BRAND.yellow, "center", this.over);
  }

  /** The game on the computer, then its hidden way to the projector. */
  private drawProjectorSlide(pen: Pen, time: number): void {
    const drawn = step(time, 2, 2.5);
    // Dotted, because this part is inside the walls.
    for (let share = 0; share <= drawn && drawn > 0; share += 1 / 26) {
      pen.disc(...pointAlong(WIRE, share), 7, COLOURS.cable);
    }
    const computer = pen.at(330, 288, 1.7);
    drawComputer(computer, BRAND.deepNavy);
    for (const { x, y } of this.people) {
      const at: Point = [
        (x / this.floorSize.width - 0.5) * 104,
        (y / this.floorSize.height - 0.5) * 54 - 10,
      ];
      drawStar(computer.at(...at, 0.22));
    }
    const size = 1.4 * pop(step(time, 4.5, 0.4));
    if (size > 0) drawProjector(pen.at(960, 92, size));
    if (time > 5) drawGamePicture(pen.at(...pointAlong(WIRE, ((time - 5) / 2.5) % 1), 1.1));
  }

  /** Everyone's a star, across the whole picture. */
  private drawLoopSlide(pen: Pen, time: number): void {
    for (let i = 0; i < 60; i += 1) {
      const twinkle = 0.35 + 0.25 * Math.sin(time * 1.5 + i);
      pen.disc((i * 197) % WIDTH, (i * 313) % PICTURE_HEIGHT, 1.5 + (i % 3), BRAND.white, twinkle);
    }
    for (const { x, y } of this.people) {
      const at: Point = [
        80 + (x / this.floorSize.width) * (WIDTH - 160),
        60 + (y / this.floorSize.height) * (PICTURE_HEIGHT - 120),
      ];
      pen.disc(...at, 82, COLOURS.star, 0.18);
      drawStar(pen.at(...at, 1.15 + 0.08 * Math.sin(time * 3 + x)));
    }
  }

  // --- People -----------------------------------------------------------------------

  /** Live silhouettes over the floor, or people we draw if there are none to show. */
  private drawPeople(pen: Pen, box: Box, tape = true): void {
    const { x, y, width, height } = box;
    if (tape) pen.outline(x, y, width, height, 4, COLOURS.floor);
    if (this.time.now / 1000 - this.shapesAt < SHAPES_GONE_SECONDS) {
      this.content.image(
        SHAPES_KEY,
        pen.x(x + width / 2),
        pen.y(y + height / 2),
        width * pen.scale,
        height * pen.scale,
      );
      return;
    }
    const size = (0.55 * width) / this.floorSize.width / 116;
    for (const person of this.people) {
      drawPersonFromAbove(pen.at(...this.inBox(box, person), size));
    }
  }

  private drawDot(pen: Pen, box: Box, person: { x: number; y: number }): void {
    pen.disc(...this.inBox(box, person), 16, BRAND.white);
  }

  /** The biggest floor-shaped box within these limits, with its middle here. */
  private floorBox(x: number, y: number, mostWidth: number, mostHeight: number): Box {
    const { width, height } = this.floorSize;
    const scale = Math.min(mostWidth / width, mostHeight / height);
    return {
      x: x - (width * scale) / 2,
      y: y - (height * scale) / 2,
      width: width * scale,
      height: height * scale,
    };
  }

  private inBox(box: Box, { x, y }: { x: number; y: number }): Point {
    return [
      box.x + (x / this.floorSize.width) * box.width,
      box.y + (y / this.floorSize.height) * box.height,
    ];
  }

  /** The same place on the layer above the silhouettes. */
  private penOver(pen: Pen): Pen {
    return new Pen(this.over.shapes, pen.left, pen.top, pen.scale);
  }

  /** Decode one picture from vision and lay it over the floor. */
  private async takePicture(version: number, base64: string): Promise<void> {
    this.decoding = true;
    this.triedVersion = version;
    let bitmap: ImageBitmap | null = null;
    try {
      const blob = new Blob([base64ToBytes(base64)], { type: "image/jpeg" });
      bitmap = await createImageBitmap(blob);
      const toImage = this.floorToImage();
      if (!toImage || !this.explain.wanted || !this.sys.isActive()) return;
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const picture = context.getImageData(0, 0, bitmap.width, bitmap.height);

      const { width, height } = this.floorSize;
      const rows = Math.max(1, Math.round((SHAPES_WIDTH * height) / width));
      if (this.shapes.height !== rows) this.shapes.setSize(SHAPES_WIDTH, rows);
      const out = this.shapes.getContext().createImageData(SHAPES_WIDTH, rows);
      const setting = this.explain.liveImage;
      const style = setting === "raw" || setting === "blurred" ? "camera" : "silhouette";
      if (layOverFloor(picture, out, this.floorSize, toImage, style)) {
        this.shapesAt = this.time.now / 1000;
      }
      this.shapes.getContext().putImageData(out, 0, 0);
      this.shapes.refresh();
    } catch (error) {
      // A broken picture is skipped. Say so once, without the picture itself.
      if (!this.warned) console.warn("Could not draw a how-it-works picture:", error);
      this.warned = true;
    } finally {
      bitmap?.close();
      this.decoding = false;
    }
  }
}

function drawPart(part: Part, pen: Pen, colour: number): void {
  if (part === "camera") drawCamera(pen, colour);
  else if (part === "computer") drawComputer(pen.at(0, 0, 0.85), BRAND.white, colour);
  else drawProjector(pen, colour);
}

/** From 0 to 1 with a little bounce past it, for things that appear. */
function pop(share: number): number {
  return share <= 0 ? 0 : share + Math.sin(share * Math.PI) * 0.2;
}
