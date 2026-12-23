/**
 * Draws one layer of the shell. Screens say what to draw every frame, and
 * the painter reuses Phaser's objects behind the scenes, because making new
 * ones each frame would be slow.
 *
 * Call `begin()` at the start of a frame, draw, then `end()`, which hides
 * whatever wasn't drawn this time. Within a layer, pictures are above shapes
 * and words are above pictures. All sizes are in pixels.
 */
import type * as Phaser from "phaser";
import { css, FONT_FAMILY, WEIGHT } from "../theme.ts";

export interface TextOptions {
  size: number;
  colour: number;
  /** Default heavy. */
  weight?: (typeof WEIGHT)[keyof typeof WEIGHT];
  /** Wrap to this width. */
  wrap?: number;
  align?: "left" | "center";
  /** Which part of the text sits at y. Default its middle. */
  anchor?: "top" | "middle";
}

export class Painter {
  /** For drawing shapes directly. */
  readonly shapes: Phaser.GameObjects.Graphics;
  /** How strongly this layer shows, 0 to 1. Set it before drawing. */
  alpha = 1;
  private readonly scene: Phaser.Scene;
  private readonly depth: number;
  private readonly texts: Phaser.GameObjects.Text[] = [];
  private readonly images: Phaser.GameObjects.Image[] = [];
  private textsUsed = 0;
  private imagesUsed = 0;

  constructor(scene: Phaser.Scene, depth: number) {
    this.scene = scene;
    this.depth = depth;
    this.shapes = scene.add.graphics().setDepth(depth);
  }

  begin(): void {
    this.shapes.clear();
    this.textsUsed = 0;
    this.imagesUsed = 0;
  }

  end(): void {
    this.shapes.setAlpha(this.alpha);
    this.texts.slice(this.textsUsed).forEach((text) => text.setVisible(false));
    this.images.slice(this.imagesUsed).forEach((image) => image.setVisible(false));
  }

  /** Write some words. Returns their height, for placing things around them. */
  text(words: string, x: number, y: number, options: TextOptions): number {
    const { colour, weight = WEIGHT.heavy, wrap = 0, align = "center", anchor } = options;
    const text = (this.texts[this.textsUsed++] ??= this.scene.add
      .text(0, 0, "")
      .setDepth(this.depth + 0.2));
    // Changing a text's style redraws it, so only do it when something changed.
    const style = {
      fontFamily: FONT_FAMILY,
      fontStyle: weight,
      fontSize: `${Math.max(Math.round(options.size), 1)}px`,
      color: css(colour),
      align,
      // 0 for none. With null, Phaser keeps the width from the last words written here.
      wordWrap: { width: Math.round(wrap) },
      lineSpacing: -Math.round(options.size * 0.25),
    };
    const key = JSON.stringify(style);
    if (text.getData("style") !== key) text.setStyle(style).setData("style", key);
    text
      .setText(words)
      .setOrigin(align === "left" ? 0 : 0.5, anchor === "top" ? 0 : 0.5)
      .setPosition(x, y)
      .setAlpha(this.alpha)
      .setVisible(true);
    return text.height;
  }

  /** How tall some words would be. They're drawn when `text` is called with the same options. */
  measure(words: string, options: TextOptions): number {
    const height = this.text(words, 0, 0, options);
    this.textsUsed -= 1;
    return height;
  }

  /** Place a loaded picture by its middle. Nothing is drawn until it has loaded. */
  image(key: string, x: number, y: number, width: number, height: number): void {
    this.placeImage(key, x, y, width, height);
  }

  /** Like `image`, turned and tinted, for footprints. */
  print(
    key: string,
    at: { x: number; y: number; angle: number; mirrored: boolean },
    size: { width: number; height: number },
    colour: number,
    strength: number,
  ): void {
    this.placeImage(key, at.x, at.y, size.width, size.height)
      ?.setRotation(at.angle)
      .setFlipY(at.mirrored)
      .setTint(colour)
      .setAlpha(this.alpha * strength);
  }

  /** The width of a loaded picture divided by its height, or 1 until it has loaded. */
  aspect(key: string): number {
    if (!this.scene.textures.exists(key)) return 1;
    const { width, height } = this.scene.textures.getFrame(key);
    return width / height;
  }

  private placeImage(key: string, x: number, y: number, width: number, height: number) {
    if (!this.scene.textures.exists(key)) return undefined;
    const image = (this.images[this.imagesUsed++] ??= this.scene.add
      .image(0, 0, key)
      .setDepth(this.depth + 0.1));
    return image
      .setTexture(key)
      .setPosition(x, y)
      .setDisplaySize(width, height)
      .setRotation(0)
      .setFlipY(false)
      .clearTint()
      .setAlpha(this.alpha)
      .setVisible(true);
  }
}
