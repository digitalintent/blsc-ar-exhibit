/**
 * The attract screen (SPEC.md G-5, G-7), drawn on top of every mode. When to
 * show it is decided by `Attract` in `attract.ts`; this only draws it.
 *
 * The mode keeps running underneath, dimmed, so modes don't need to know
 * about attract. Over it: slow ripples, "Step onto the floor to play!" and
 * the mode's name. While the camera is lost, a small "Waiting for the
 * camera…" line is added: calm, not an error page.
 *
 * The look is a placeholder that's cheap to draw and easy to replace
 * (SPEC.md section 3).
 */
import * as Phaser from "phaser";
import type { GameController } from "./controller.ts";

const INVITATION = "Step onto the floor to play!";
const WAITING_FOR_CAMERA = "Waiting for the camera…";
/** How dark the mode underneath gets: 0 not at all, 1 hidden. */
const DIM = 0.6;
const RIPPLE_COLOUR = 0x4fc3f7;
/** Seconds for one ripple to grow and fade. */
const RIPPLE_SECONDS = 4;
const RIPPLES = 3;
/** Seconds to fade the whole screen in or out. */
const FADE_SECONDS = 0.4;

export class AttractScene extends Phaser.Scene {
  private readonly controller: GameController;
  private backdrop!: Phaser.GameObjects.Rectangle;
  private ripples!: Phaser.GameObjects.Graphics;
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
    const font = { fontFamily: "sans-serif", color: "#ffffff", align: "center" };
    this.backdrop = this.add.rectangle(0, 0, 1, 1, 0x000000).setOrigin(0);
    this.ripples = this.add.graphics();
    this.invitation = this.add.text(0, 0, INVITATION, { ...font, fontStyle: "bold" });
    this.modeName = this.add.text(0, 0, "", { ...font, color: "#b3e5fc" });
    this.cameraNote = this.add.text(0, 0, WAITING_FOR_CAMERA, { ...font, color: "#9e9e9e" });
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
    this.drawRipples(width / 2, height / 2, unit);

    this.invitation.setFontSize(Math.round(unit / 12)).setPosition(width / 2, height * 0.42);
    // Re-wrapping redraws the text, so only do it when the screen size changes.
    const wrap = Math.round(width * 0.9);
    if (this.invitation.style.wordWrapWidth !== wrap) this.invitation.setWordWrapWidth(wrap);
    this.modeName
      .setText(this.currentModeName())
      .setFontSize(Math.round(unit / 22))
      .setPosition(width / 2, height * 0.56);
    this.cameraNote
      .setFontSize(Math.round(unit / 36))
      .setPosition(width / 2, height * 0.9)
      .setVisible(attract.waitingForCamera);
  }

  /** Rings that grow slowly from the middle and fade, like footsteps in water. */
  private drawRipples(x: number, y: number, unit: number): void {
    this.ripples.clear();
    for (let i = 0; i < RIPPLES; i += 1) {
      const progress = (this.elapsed / RIPPLE_SECONDS + i / RIPPLES) % 1;
      const radius = unit * (0.1 + 0.45 * progress);
      const alpha = (1 - progress) * 0.5;
      this.ripples.lineStyle(Math.max(2, unit / 150), RIPPLE_COLOUR, alpha);
      this.ripples.strokeCircle(x, y, radius);
    }
  }

  private currentModeName(): string {
    const { current, modes } = this.controller.modes;
    const mode = modes.find((m) => m.id === current);
    return mode ? `Now playing: ${mode.name}` : "";
  }
}
