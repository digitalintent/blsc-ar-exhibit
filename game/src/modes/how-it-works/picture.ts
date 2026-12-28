/** How it works's picture for the lobby and the intro: the camera looking down at someone. */
import type { ModePicture } from "../api.ts";
import { BRAND } from "../../theme.ts";
import { COLOURS, drawCamera, drawPerson, Pen } from "./art.ts";

const WALK_SECONDS = 6;

export const picture: ModePicture = {
  background: COLOURS.dark,
  accent: BRAND.yellow,
  draw(g, x, y, radius, time) {
    const pen = new Pen(g, x, y, radius / 100);
    pen.shape(
      [
        [0, -36],
        [52, 58],
        [-52, 58],
      ],
      BRAND.yellow,
      0.3,
    );
    pen.shape(
      [
        [-46, 44],
        [46, 44],
        [58, 66],
        [-58, 66],
      ],
      COLOURS.grid,
      0.45,
    );
    drawCamera(pen.at(0, -56, 0.72), BRAND.white);
    const walked = Math.sin((time / WALK_SECONDS) * 2 * Math.PI) * 26;
    drawPerson(pen.at(walked, 60, 0.55), 0.5 + 0.5 * Math.sin(time * 5), BRAND.white);
  },
};
