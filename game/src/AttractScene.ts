/**
 * The attract screen (SPEC.md G-5, G-7), drawn on top of every mode. When to
 * show it is decided by `Attract` in `attract.ts`; this only draws it.
 *
 * The mode keeps running underneath, dimmed, so modes don't need to know
 * about attract and visitors can see what they'd be playing. Over it, small
 * footprints wander about leaving fading trails, like footsteps on an old
 * magical map (`footprints.ts`): a hint that this is played by walking
 * around. Then "Step onto the floor to play!" and the mode's name. While the camera is lost, a small "Waiting
 * for the camera…" line is added: calm, not an error page.
 *
 * Kept calm on purpose: it shares the room with other exhibits, so it
 * should invite curiosity, not shout. The look is easy to change (SPEC.md
 * section 3).
 */
import * as Phaser from "phaser";
import type { GameController } from "./controller.ts";
import shoePrintUrl from "./assets/shoe-print.svg";
import { footprintsAt } from "./footprints.ts";
import { BRAND, textStyle, WEIGHT } from "./theme.ts";

const INVITATION = "Step onto the floor to play!";
const WAITING_FOR_CAMERA = "Waiting for the camera…";
/** How much the backdrop hides the mode underneath: 0 not at all, 1 hidden. */
const DIM = 0.55;
const BACKDROP_COLOUR = BRAND.deepNavy;
/** Warm, like ink on old paper. */
const FOOTPRINT_COLOUR = 0xf3e6c4;
/** The shoe print picture (a Font Awesome icon, see assets/ASSETS-LICENSE.md): a left shoe, toe to the right. */
const SHOE_TEXTURE = "shoe-print";
const SHOE_ASPECT = 224 / 512;
/** A print's length, as a fraction of the screen's shorter side. */
const FOOTPRINT_LENGTH = 0.034;
const MODE_NAME_COLOUR = BRAND.yellow;
const NOTE_COLOUR = 0xc5cae9;

/** Seconds to fade the whole screen in or out. */
const FADE_SECONDS = 0.4;

export class AttractScene extends Phaser.Scene {
  private readonly controller: GameController;
  private backdrop!: Phaser.GameObjects.Rectangle;
  /** Reused shoe-print images, one per visible print. */
  private prints: Phaser.GameObjects.Image[] = [];
  private invitation!: Phaser.GameObjects.Text;
  private modeName!: Phaser.GameObjects.Text;
  private cameraNote!: Phaser.GameObjects.Text;
  private elapsed = 0;
  /** 0 hidden, 1 fully shown. Eases towards the target so it doesn't pop. */
  private opacity = 1;

  constructor(controller: GameController) {
    super({ key: "attract", active: true });
    this.controller = controller;
  }

  create(): void {
    this.backdrop = this.add.rectangle(0, 0, 1, 1, BACKDROP_COLOUR).setOrigin(0).setDepth(-2);
    this.loadShoePrint();
    this.invitation = this.add.text(0, 0, INVITATION, textStyle(BRAND.white, WEIGHT.heavy));
    this.modeName = this.add.text(0, 0, "", textStyle(MODE_NAME_COLOUR, WEIGHT.bold));
    this.cameraNote = this.add.text(
      0,
      0,
      WAITING_FOR_CAMERA,
      textStyle(NOTE_COLOUR, WEIGHT.regular),
    );
    for (const text of [this.invitation, this.modeName, this.cameraNote]) text.setOrigin(0.5);
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs / 1000, 0), 0.1);
    const { attract } = this.controller;
    const target = attract.showing ? 1 : 0;
    const step = dt / FADE_SECONDS;
    this.opacity = Phaser.Math.Clamp(this.opacity + Math.sign(target - this.opacity) * step, 0, 1);
    this.elapsed += dt;

    // Fading the scene's camera fades everything in it at once.
    const camera = this.cameras.main;
    camera.setAlpha(this.opacity).setVisible(this.opacity > 0);
    if (this.opacity === 0) return;

    const { width, height } = this.scale;
    const unit = Math.min(width, height);
    this.backdrop.setSize(width, height).setAlpha(DIM);
    this.drawFootprints(width, height, unit);

    this.invitation.setFontSize(Math.round(unit / 11)).setPosition(width / 2, height * 0.3);
    // Re-wrapping redraws the text, so only do it when the screen size changes.
    const wrap = Math.round(width * 0.9);
    if (this.invitation.style.wordWrapWidth !== wrap) this.invitation.setWordWrapWidth(wrap);
    this.modeName
      .setText(this.currentModeName())
      .setFontSize(Math.round(unit / 20))
      .setPosition(width / 2, height * 0.45);
    this.cameraNote
      .setFontSize(Math.round(unit / 36))
      .setPosition(width / 2, height * 0.95)
      .setVisible(attract.waitingForCamera);
  }

  /** The shoe-print picture, drawn from its SVG once; prints appear when it's ready. */
  private loadShoePrint(): void {
    if (this.textures.exists(SHOE_TEXTURE)) return;
    const image = new Image();
    image.onload = () => {
      if (!this.textures.exists(SHOE_TEXTURE)) this.textures.addImage(SHOE_TEXTURE, image);
    };
    image.src = shoePrintUrl;
  }

  /** The wandering trails of footprints. */
  private drawFootprints(width: number, height: number, unit: number): void {
    if (!this.textures.exists(SHOE_TEXTURE)) return;
    const length = unit * FOOTPRINT_LENGTH;
    const visible = footprintsAt(this.elapsed, width / height);
    while (this.prints.length < visible.length) {
      // Behind the words, added in order so the newest print is on top.
      const print = this.add.image(0, 0, SHOE_TEXTURE).setTint(FOOTPRINT_COLOUR);
      print.setDepth(-1);
      this.prints.push(print);
    }
    this.prints.forEach((image, i) => {
      const print = visible[i];
      image.setVisible(print !== undefined);
      if (!print) return;
      image
        .setPosition(print.x * width, print.y * height)
        .setRotation(print.angle)
        .setDisplaySize(length, length * SHOE_ASPECT)
        // The icon is a left shoe (straight outer edge on the walker's
        // left), so mirror it for the right foot.
        .setFlipY(!print.left)
        .setAlpha(0.8 * print.strength);
    });
  }

  private currentModeName(): string {
    const { current, modes } = this.controller.modes;
    const mode = modes.find((m) => m.id === current);
    return mode ? `Now playing: ${mode.name}` : "";
  }
}
