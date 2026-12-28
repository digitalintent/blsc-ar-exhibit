/**
 * Draws the camera view (SPEC.md G-9) on top of everything, including
 * attract: a picture-in-picture panel in the bottom right corner showing
 * what the computer sees, the people it found as yellow circles, the tape
 * outline, and a caption. What to show is decided by `ExplainView` in
 * `explain.ts`; this only draws it.
 *
 * DECODING PICTURES
 *
 * Pictures arrive as base64 JPEGs about 5 times a second. We decode one at a
 * time with `createImageBitmap` and paint it onto a single canvas texture
 * that is reused for every picture, then close the bitmap. If pictures
 * arrive faster than we can decode, the ones in between are skipped. So
 * memory stays flat however long the view is on.
 *
 * Pictures are only drawn on screen. Nothing here stores, logs or sends them
 * (SPEC.md PR-2).
 */
import * as Phaser from "phaser";
import type { GameController } from "./controller.ts";
import { base64ToBytes, cornersToRect, imageToRect, pictureRect } from "./explain.ts";
import { LEGEND, PICTURE_STOPPED, WAITING_FOR_PICTURE } from "./explainCaptions.ts";
import { FONT_FAMILY } from "./theme.ts";

const TEXTURE_KEY = "explain-picture";
const PERSON_COLOUR = 0xffeb3b;
const TAPE_COLOUR = 0x4fc3f7;
const PANEL_COLOUR = 0x111111;

export class ExplainScene extends Phaser.Scene {
  private readonly controller: GameController;
  private texture: Phaser.Textures.CanvasTexture | null = null;
  private picture!: Phaser.GameObjects.Image;
  private panel!: Phaser.GameObjects.Rectangle;
  private overlay!: Phaser.GameObjects.Graphics;
  private caption!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  /** Version of the picture on the texture, or 0 for none. */
  private drawnVersion = 0;
  /** Version of the last picture we tried to decode, so a broken one isn't retried. */
  private triedVersion = 0;
  private decoding = false;
  private warnedDecode = false;

  constructor(controller: GameController) {
    super({ key: "explain", active: true });
    this.controller = controller;
  }

  create(): void {
    if (!this.textures.exists(TEXTURE_KEY)) this.textures.createCanvas(TEXTURE_KEY, 320, 180);
    this.texture = this.textures.get(TEXTURE_KEY) as Phaser.Textures.CanvasTexture;
    this.panel = this.add.rectangle(0, 0, 1, 1, PANEL_COLOUR).setOrigin(0);
    this.panel.setStrokeStyle(2, 0xffffff, 0.6);
    this.picture = this.add.image(0, 0, TEXTURE_KEY).setOrigin(0);
    this.overlay = this.add.graphics();
    const font = { fontFamily: FONT_FAMILY, color: "#ffffff" };
    // A dark band behind the caption keeps it readable over any mode.
    const band = { backgroundColor: "#000000cc", padding: { x: 6, y: 4 } };
    this.caption = this.add.text(0, 0, "", { ...font, ...band }).setOrigin(0, 1);
    this.note = this.add.text(0, 0, "", { ...font, color: "#bdbdbd", align: "center" });
    this.note.setOrigin(0.5);
  }

  override update(): void {
    const now = Date.now() / 1000;
    const view = this.controller.explain;
    // A guide fills the whole screen and shows what the computer sees itself.
    const state = this.controller.guiding ? "off" : view.state(now);

    if (state === "off") {
      this.cameras.main.setVisible(false);
      if (this.drawnVersion !== 0) {
        // Wipe the last picture, so it's gone, not just hidden.
        this.texture?.clear();
        this.drawnVersion = 0;
      }
      return;
    }
    this.cameras.main.setVisible(true);

    const latest = view.picture;
    if (latest && latest.version !== this.triedVersion && !this.decoding) {
      void this.decode(latest.version, latest.image);
    }

    const rect = pictureRect(this.scale, view.frameSize());
    this.panel.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);

    const showPicture = state === "showing" && this.drawnVersion > 0;
    this.picture.setVisible(showPicture);
    if (showPicture)
      this.picture.setPosition(rect.x, rect.y).setDisplaySize(rect.width, rect.height);

    const unit = Math.min(this.scale.width, this.scale.height);
    this.note
      .setText(state === "stale" ? PICTURE_STOPPED : WAITING_FOR_PICTURE)
      .setFontSize(Math.round(Math.min(unit / 45, rect.width / 24)))
      .setPosition(rect.x + rect.width / 2, rect.y + rect.height / 2)
      .setVisible(!showPicture);

    this.caption
      .setText(`${view.caption()}\n${LEGEND}`)
      .setFontSize(Math.round(unit / 50))
      .setPosition(rect.x, rect.y - unit / 100);
    const wrap = Math.round(rect.width - 12); // minus the band's padding
    if (this.caption.style.wordWrapWidth !== wrap) this.caption.setWordWrapWidth(wrap);

    this.drawOverlay(rect, now);
  }

  /** The tape outline and a circle on each person, in the picture's coordinates. */
  private drawOverlay(rect: { x: number; y: number; width: number; height: number }, now: number) {
    const view = this.controller.explain;
    const g = this.overlay;
    g.clear();

    g.lineStyle(2, TAPE_COLOUR, 0.8);
    const [first, ...rest] = cornersToRect(this.controller.floor.corners, rect);
    g.beginPath();
    g.moveTo(first!.x, first!.y);
    for (const corner of rest) g.lineTo(corner.x, corner.y);
    g.closePath();
    g.strokePath();

    const radius = Math.max(4, rect.width / 30);
    g.lineStyle(3, PERSON_COLOUR, 1);
    for (const person of view.people(now)) {
      const { x, y } = imageToRect(person, rect);
      g.strokeCircle(x, y, radius);
    }
  }

  /** Decode one JPEG and paint it onto the reused canvas texture. */
  private async decode(version: number, base64: string): Promise<void> {
    this.decoding = true;
    this.triedVersion = version;
    let bitmap: ImageBitmap | null = null;
    try {
      const blob = new Blob([base64ToBytes(base64)], { type: "image/jpeg" });
      bitmap = await createImageBitmap(blob);
      // The view may have been switched off, or the scene stopped, meanwhile.
      if (!this.texture || !this.controller.explain.enabled || !this.sys.isActive()) return;
      if (this.texture.width !== bitmap.width || this.texture.height !== bitmap.height) {
        this.texture.setSize(bitmap.width, bitmap.height);
        this.picture.setTexture(TEXTURE_KEY); // pick up the new size
      }
      this.texture.getContext().drawImage(bitmap, 0, 0);
      this.texture.refresh();
      this.drawnVersion = version;
    } catch (error) {
      // A broken picture is skipped. Say so once, without the picture itself.
      if (!this.warnedDecode) console.warn("Could not decode a camera view picture:", error);
      this.warnedDecode = true;
    } finally {
      bitmap?.close();
      this.decoding = false;
    }
  }
}
