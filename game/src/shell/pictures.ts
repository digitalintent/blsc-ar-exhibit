/** The picture files the shell uses, and loading them. */
import type * as Phaser from "phaser";
import shoe from "../assets/shoe-print.svg";
import { POSES } from "./host/host.ts";

/** `width` is how big to draw vector pictures, in pixels, so they stay sharp. */
export const PICTURES = {
  blscLogo: { key: "blsc-logo", url: "assets/logos/blsc-logo.png" },
  microscope: { key: "blsc-microscope", url: "assets/logos/blsc-microscope.png" },
  digitalIntent: {
    key: "digital-intent",
    url: "assets/logos/digital-intent-full-name.svg",
    width: 900,
  },
  shoe: { key: "shoe-print", url: shoe, width: 256 },
  talking: { key: "host-talking", url: POSES.talking, width: 720 },
  happy: { key: "host-happy", url: POSES.happy, width: 720 },
  asleep: { key: "host-asleep", url: POSES.asleep, width: 720 },
} as const;

/**
 * Load every picture. Each appears when it's ready, and the exhibit runs
 * without any that fail.
 */
export function loadPictures(scene: Phaser.Scene): void {
  for (const picture of Object.values(PICTURES)) {
    const image = new Image();
    image.onload = () => {
      if (scene.textures.exists(picture.key)) return;
      if (!("width" in picture)) {
        scene.textures.addImage(picture.key, image);
        return;
      }
      const height = Math.round((picture.width * image.naturalHeight) / image.naturalWidth);
      const canvas = scene.textures.createCanvas(picture.key, picture.width, height);
      canvas?.getContext().drawImage(image, 0, 0, picture.width, height);
      canvas?.refresh();
    };
    image.onerror = () => console.warn(`Could not load the picture "${picture.key}".`);
    image.src = picture.url;
  }
}
