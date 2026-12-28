/**
 * Draws the shell (SPEC.md 7.9) above the game: the yellow panel or strips,
 * the host, and between games the whole floor area. Which state to show is
 * decided in `state.ts`, where things go in `layout.ts`, and what each state
 * shows in `screens.ts`.
 *
 * Between games the floor area is covered in white. During a game the cover
 * fades away and the mode's scene shows through from below.
 */
import * as Phaser from "phaser";
import type { GameController } from "../controller.ts";
import type { ModeInfo, ModePicture } from "../modes/api.ts";
import { floorToScreen } from "../screen.ts";
import { BRAND, WEIGHT } from "../theme.ts";
import { HOST_ASPECT, type Pose } from "./host/host.ts";
import { floorUnit, mix, screenUnit, stripUnit } from "./layout.ts";
import { Painter } from "./Painter.ts";
import { loadPictures, PICTURES } from "./pictures.ts";
import { SCREENS, type ScreenView } from "./screens.ts";
import type { ShellState } from "./state.ts";
import { drawStrips } from "./strips.ts";

/** How long the cover and the words take to fade, in seconds. */
const FADE_SECONDS = 0.4;

/** For a mode with no picture of its own. */
const PLAIN_PICTURE: ModePicture = {
  background: BRAND.deepNavy,
  accent: BRAND.yellow,
  draw: () => {},
};

export class ShellScene extends Phaser.Scene {
  private readonly controller: GameController;
  private readonly pictures: ReadonlyMap<string, ModePicture>;
  /** Three layers: the cover, the screen's own content, and the yellow panels. */
  private ground!: Painter;
  private content!: Painter;
  private panels!: Painter;
  private shown: ShellState = "attract";
  /** Seconds since the state on screen last changed. */
  private shownFor = 0;
  /** The cover's colour and how much it hides the game below. */
  private coverColour: Phaser.Display.Color = colour(BRAND.white);
  private coverAlpha = 1;

  constructor(controller: GameController, pictures: ReadonlyMap<string, ModePicture>) {
    super({ key: "shell", active: true });
    this.controller = controller;
    this.pictures = pictures;
  }

  create(): void {
    loadPictures(this);
    this.ground = new Painter(this, 0);
    this.content = new Painter(this, 1);
    this.panels = new Painter(this, 2);
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs / 1000, 0), 0.1);
    const { shell } = this.controller;
    this.shownFor += dt;
    if (shell.state !== this.shown) {
      // The game's scene has just gone, so cover the gap at once, in its colour.
      if (this.shown === "playing" && shell.state !== "camera_lost") {
        this.coverColour = colour(this.picture(shell.mode).background);
        this.coverAlpha = 1;
      }
      this.shown = shell.state;
      this.shownFor = 0;
    }

    const view = this.view(dt);
    this.ground.begin();
    this.drawCover(dt);
    this.drawCornerMarks(view);
    this.ground.end();

    // The screen's own things fade in over the cover.
    this.content.begin();
    this.content.alpha = Math.min(this.shownFor / FADE_SECONDS, 1);
    SCREENS[this.shown].drawFloor(view);
    this.content.end();

    this.panels.begin();
    this.drawPanels(view);
    this.panels.end();
  }

  private view(dt: number): ScreenView {
    const { floor, stage } = this.controller;
    const fit = stage.layout.floor;
    const size = floor.size;
    const onScreen = {
      x: fit.left,
      y: fit.top,
      width: size.width * fit.scale,
      height: size.height * fit.scale,
    };
    return {
      controller: this.controller,
      paint: this.content,
      people: floor.people(Date.now() / 1000),
      floor: onScreen,
      screen: { width: this.scale.width, height: this.scale.height },
      unit: floorUnit(onScreen, this.scale),
      time: this.shownFor,
      dt,
      toScreen: (point) => floorToScreen(point, fit),
      pixels: (metres) => metres * fit.scale,
      mode: (id) => this.mode(id),
      picture: (id) => this.picture(id),
    };
  }

  private mode(id: string | null): ModeInfo | undefined {
    return this.controller.modes.find((mode) => mode.id === id);
  }

  private picture(id: string | null): ModePicture {
    return (id !== null && this.pictures.get(id)) || PLAIN_PICTURE;
  }

  /** House lights: white between games, the game's colour for its intro, gone while playing. */
  private drawCover(dt: number): void {
    const { shell } = this.controller;
    const share = 1 - Math.exp((-3 * dt) / FADE_SECONDS);
    const target = shell.state === "intro" ? this.picture(shell.mode).background : BRAND.white;
    if (shell.state === "playing") {
      this.coverAlpha = Math.max(this.coverAlpha - dt / FADE_SECONDS, 0);
    } else {
      this.coverAlpha = Math.min(this.coverAlpha + dt / FADE_SECONDS, 1);
      const goal = colour(target);
      const { redGL, greenGL, blueGL } = this.coverColour;
      this.coverColour.setGLTo(
        mix(redGL, goal.redGL, share),
        mix(greenGL, goal.greenGL, share),
        mix(blueGL, goal.blueGL, share),
      );
    }
    this.ground.shapes.fillStyle(this.coverColour.color, this.coverAlpha);
    this.ground.shapes.fillRect(0, 0, this.scale.width, this.scale.height);
  }

  /** Navy corners like the tape on the floor. They fade as the strips come in. */
  private drawCornerMarks({ floor, pixels }: ScreenView): void {
    const alpha = 1 - this.controller.stage.strips;
    if (alpha <= 0) return;
    const long = pixels(0.28);
    const thick = pixels(0.04);
    const g = this.ground.shapes;
    g.fillStyle(BRAND.navy, alpha);
    for (const right of [false, true]) {
      for (const bottom of [false, true]) {
        const x = floor.x + (right ? floor.width : 0);
        const y = floor.y + (bottom ? floor.height : 0);
        g.fillRect(right ? x - long : x, bottom ? y - thick : y, long, thick);
        g.fillRect(right ? x - thick : x, bottom ? y - long : y, thick, long);
      }
    }
  }

  private drawPanels(view: ScreenView): void {
    const { stage } = this.controller;
    const { width, height } = this.scale;
    const { left, right } = stage.layout;
    const g = this.panels.shapes;
    g.fillStyle(BRAND.yellow, 1);
    g.fillRect(0, 0, left, height);
    g.fillRect(width - right, 0, right, height);

    // The panels are sliding away for a guide, or back. Nothing fits in them.
    if (stage.whole > 0) return;

    // While the panel is changing shape, show only the host.
    const screen = SCREENS[this.shown];
    if (stage.strips === 0) {
      const margin = left * 0.09;
      const unit = screenUnit(this.scale);
      this.panels.text(screen.heading(view), margin, unit * 0.055, {
        size: unit * 0.092,
        colour: BRAND.navy,
        wrap: left - 1.5 * margin,
        align: "left",
        anchor: "top",
      });
    } else if (stage.strips === 1) {
      drawStrips(this.panels, this.controller, stage.layout, { width, height }, this.shownFor);
    }
    this.drawHost(screen.says(view), screen.pose, left, stage.strips);
  }

  /** The host at the bottom of the left panel, with its speech bubble above. */
  private drawHost(says: string, pose: Pose, panelWidth: number, strips: number): void {
    const { height } = this.scale;
    const unit = mix(screenUnit(this.scale), stripUnit(panelWidth, this.scale), strips);
    const hostWidth = panelWidth * mix(0.6, 0.9, strips);
    const hostHeight = hostWidth * HOST_ASPECT;
    const x = panelWidth / 2;
    this.panels.image(PICTURES[pose].key, x, height - hostHeight / 2, hostWidth, hostHeight);

    const width = panelWidth * mix(0.82, 0.92, strips);
    const padding = unit * 0.022;
    const tail = unit * 0.033;
    const bottom = height - hostHeight - tail - unit * 0.01;
    // The words' height is only known once they're laid out, so write them
    // first, then move them into place.
    const words = {
      size: unit * mix(0.043, 0.04, strips),
      colour: BRAND.navy,
      weight: WEIGHT.bold,
      wrap: width - padding * mix(2, 1, strips),
    };
    const bubbleHeight = this.panels.measure(says, words) + 2 * padding;
    const top = bottom - bubbleHeight;
    const g = this.panels.shapes;
    const line = unit * 0.008;
    g.fillStyle(BRAND.white, 1);
    g.lineStyle(line, BRAND.navy, 1);
    g.fillRoundedRect(x - width / 2, top, width, bubbleHeight, unit * 0.035);
    g.strokeRoundedRect(x - width / 2, top, width, bubbleHeight, unit * 0.035);
    // The tail covers the bubble's edge, then gets its own two sides.
    g.fillTriangle(x - tail * 0.8, bottom - line, x + tail * 0.8, bottom - line, x, bottom + tail);
    g.lineBetween(x - tail * 0.8, bottom, x, bottom + tail);
    g.lineBetween(x + tail * 0.8, bottom, x, bottom + tail);
    this.panels.text(says, x, top + bubbleHeight / 2, words);
  }
}

function colour(value: number): Phaser.Display.Color {
  return Phaser.Display.Color.IntegerToColor(value);
}
